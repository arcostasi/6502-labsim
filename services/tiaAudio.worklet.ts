// ============================================================================
// AudioWorklet that turns TIA audio register writes into sound.
//
// The emulator sends batches of writes stamped with the TIA color clock at
// which they happened, plus the clock the batch ends at. The worklet keeps its
// own playback clock P (in color clocks) that advances at real-time rate,
// a fixed latency behind the newest emulated clock, and:
//   - applies each write when P reaches its timestamp (cycle-exact order),
//   - ticks the TIA sound generator every 114 color clocks of P,
//   - box-filters the generator's piecewise-constant output into each output
//     sample (anti-aliasing), then removes DC like the console's output stage.
// Drift between the emulator and the audio clock is absorbed by a tiny rate
// trim (< 0.5%); large gaps (tab in background, reset) trigger a resync.
// Writes sent with no timestamp (the on-screen keyboard) apply immediately and
// put the worklet in free-running mode, so notes sustain without an emulator.
// ============================================================================

import { TiaSoundGenerator, CLOCKS_PER_AUDIO_TICK } from './tiaSound';

// Minimal AudioWorkletGlobalScope typings (not part of TypeScript's DOM lib).
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

export type TiaAudioMessage =
  /** Emulator batch: flat [clock, reg, value, ...] and the batch end clock. */
  | { type: 'batch'; events: Float64Array; end: number }
  /** Immediate write (keyboard / register editor). */
  | { type: 'write'; reg: number; value: number }
  | { type: 'clock'; hz: number }
  | { type: 'reset' };

const TARGET_LATENCY_S = 0.06;   // playback trails the emulator by ~60 ms
const RESYNC_WINDOW_S = 0.15;    // beyond this error, jump instead of trimming
const IDLE_MUTE_S = 0.25;        // emulator stopped sending: fade out
const MAX_RATE_TRIM = 0.005;

class TiaAudioProcessor extends AudioWorkletProcessor {
  private gen = new TiaSoundGenerator();
  private clockHz = 3579545;           // NTSC color clock
  private queue: number[] = [];        // flat [t, reg, value]
  private head = 0;
  private playback = 0;                // P, in color clocks
  private latest = 0;                  // end clock of the newest batch
  private synced = false;
  private freeRun = true;
  private idleSamples = 0;
  private phase = 0;                   // color clocks into the current audio tick
  private level = 0;
  private dcIn = 0;
  private dcOut = 0;
  private gain = 0;                    // de-click envelope

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<TiaAudioMessage>) => this.onMessage(e.data);
  }

  private onMessage(msg: TiaAudioMessage) {
    switch (msg.type) {
      case 'batch': {
        const ev = msg.events;
        for (let i = 0; i < ev.length; i += 3) this.queue.push(ev[i], ev[i + 1], ev[i + 2]);
        this.latest = msg.end;
        this.freeRun = false;
        this.idleSamples = 0;
        const target = TARGET_LATENCY_S * this.clockHz;
        const lag = this.latest - this.playback;
        if (!this.synced || Math.abs(lag - target) > RESYNC_WINDOW_S * this.clockHz) {
          this.playback = this.latest - target;
          this.synced = true;
        }
        break;
      }
      case 'write':
        this.gen.write(msg.reg, msg.value);
        this.level = this.gen.level();
        this.freeRun = true;
        this.idleSamples = 0;
        break;
      case 'clock':
        this.clockHz = msg.hz;
        break;
      case 'reset':
        this.queue.length = 0;
        this.head = 0;
        this.synced = false;
        this.gen = new TiaSoundGenerator();
        this.level = 0;
        break;
    }
  }

  private applyDueWrites() {
    const q = this.queue;
    let applied = false;
    while (this.head < q.length && q[this.head] <= this.playback) {
      this.gen.write(q[this.head + 1], q[this.head + 2]);
      this.head += 3;
      applied = true;
    }
    if (applied) {
      this.level = this.gen.level();
      if (this.head > 3072) {           // compact the consumed prefix
        q.splice(0, this.head);
        this.head = 0;
      }
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    const left = out[0];
    if (!left) return true;

    // Rate trim keeps the lag near its target without audible pitch change.
    const target = TARGET_LATENCY_S * this.clockHz;
    let trim = 1;
    if (!this.freeRun && this.synced) {
      const err = (this.latest - this.playback - target) / target;
      trim = 1 + Math.max(-MAX_RATE_TRIM, Math.min(MAX_RATE_TRIM, err * 0.01));
    }
    const step = (this.clockHz / sampleRate) * trim;
    const idleLimit = IDLE_MUTE_S * sampleRate;

    for (let i = 0; i < left.length; i++) {
      // Integrate the generator output over this sample's span of color clocks.
      let remaining = step;
      let acc = 0;
      while (remaining > 0) {
        const toTick = CLOCKS_PER_AUDIO_TICK - this.phase;
        if (toTick > remaining) {
          acc += this.level * remaining;
          this.phase += remaining;
          this.playback += remaining;
          remaining = 0;
        } else {
          acc += this.level * toTick;
          remaining -= toTick;
          this.playback += toTick;
          this.phase = 0;
          this.applyDueWrites();
          this.gen.tick();
          this.level = this.gen.level();
        }
      }
      this.applyDueWrites();
      const x = acc / step / 30;                    // 0..1

      // DC blocker (the console's AC-coupled output), ~10 Hz corner.
      this.dcOut = x - this.dcIn + 0.9987 * this.dcOut;
      this.dcIn = x;

      // Fade out when the emulator stops feeding us (paused / halted).
      if (!this.freeRun) this.idleSamples++;
      const want = !this.freeRun && this.idleSamples > idleLimit ? 0 : 1;
      this.gain += (want - this.gain) * 0.002;
      if (want === 0 && this.gain < 1e-3) this.synced = false;

      left[i] = this.dcOut * this.gain * 0.6;
    }
    for (let c = 1; c < out.length; c++) out[c].set(left);
    return true;
  }
}

registerProcessor('tia-audio', TiaAudioProcessor);
