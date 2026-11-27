// ============================================================================
// Main-thread side of TIA audio: owns the AudioContext and the worklet node.
//
// The TIA core records each audio register write with the color clock it
// happened at; flush() ships them to the worklet, which replays them at the
// same emulated time and synthesises the sound (see tiaAudio.worklet.ts).
// Nothing here runs in Node: the class is only constructed when audio is
// enabled in a browser.
//
// Audio is on by default, but browsers only let a page start sound after a
// user gesture. Until the page has seen one, enable() just arms one-shot
// listeners and the AudioContext is created on the first click / key press.
// ============================================================================

import workletUrl from './tiaAudio.worklet.ts?worker&url';
import type { TiaAudioMessage } from './tiaAudio.worklet';

const GESTURE_EVENTS = ['pointerdown', 'keydown', 'touchstart'] as const;

export class TiaAudioOutput {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private loading: Promise<void> | null = null;
  private backlog: Array<{ msg: TiaAudioMessage; transfer: Transferable[] }> = [];
  private clockHz = 3579545;
  private wanted = false;
  private gestureArmed = false;
  private seedRequested = false;

  /** Turn sound on. Starts now if the page may play audio, else on the first gesture. */
  enable() {
    this.wanted = true;
    if (!this.ctx && !hasUserActivation()) {
      this.armGestureStart();
      return;
    }
    this.start();
  }

  /** Suspend output (keeps the graph for a quick re-enable). */
  disable() {
    this.wanted = false;
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
    this.post({ type: 'reset' });
  }

  /**
   * True once after the output (re)starts: the synthesiser has no register
   * state yet, so the TIA should send its current AUDC/AUDF/AUDV values.
   */
  takeSeedRequest(): boolean {
    const r = this.seedRequested;
    this.seedRequested = false;
    return r;
  }

  /** Color clock rate of the active TV standard (NTSC 3579545 / PAL 3546894). */
  setClockRate(hz: number) {
    this.clockHz = hz;
    this.post({ type: 'clock', hz });
  }

  /** Emulator batch: flat [clock, reg, value, ...] ending at clock `end`. */
  sendBatch(events: number[], end: number) {
    if (!this.ctx) return;              // not started yet (waiting for a gesture)
    const buf = Float64Array.from(events);
    this.post({ type: 'batch', events: buf, end }, [buf.buffer]);
  }

  /** Apply a write right away (on-screen keyboard, register editor). */
  sendWrite(reg: number, value: number) {
    this.post({ type: 'write', reg, value });
  }

  private start() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      const ctx = this.ctx;
      this.loading = ctx.audioWorklet.addModule(workletUrl).then(() => {
        this.node = new AudioWorkletNode(ctx, 'tia-audio', { numberOfInputs: 0, outputChannelCount: [1] });
        this.node.connect(ctx.destination);
        this.node.port.postMessage({ type: 'clock', hz: this.clockHz } satisfies TiaAudioMessage);
        for (const { msg, transfer } of this.backlog) this.node.port.postMessage(msg, transfer);
        this.backlog = [];
      }).catch((err) => {
        console.error('TIA audio worklet failed to load', err);
      });
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume();
      // Still blocked by the autoplay policy: retry on the next gesture.
      if (this.ctx.state === 'suspended') this.armGestureStart();
    }
    this.seedRequested = true;
  }

  private armGestureStart() {
    if (this.gestureArmed || typeof window === 'undefined') return;
    this.gestureArmed = true;
    const onGesture = () => {
      for (const ev of GESTURE_EVENTS) window.removeEventListener(ev, onGesture, true);
      this.gestureArmed = false;
      if (this.wanted) this.start();
    };
    for (const ev of GESTURE_EVENTS) window.addEventListener(ev, onGesture, true);
  }

  private post(msg: TiaAudioMessage, transfer: Transferable[] = []) {
    if (this.node) {
      this.node.port.postMessage(msg, transfer);
    } else if (this.loading) {
      // Worklet still loading: queue (bounded) and deliver in order once ready.
      if (this.backlog.length < 256) this.backlog.push({ msg, transfer });
    }
  }
}

function hasUserActivation(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  // Browsers without the UserActivation API: assume allowed (resume() is retried anyway).
  return ua ? ua.hasBeenActive : true;
}
