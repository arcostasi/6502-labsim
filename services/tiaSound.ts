// ============================================================================
// TIA sound generator — a model of the two TIA audio channels.
//
// Runs at the TIA audio clock: two ticks per scanline (color clock / 114,
// ~31.4 kHz NTSC). Each channel is:
//
//   audio clock -> AUDF divider (/(AUDF+1), and /3 more when AUDC = 12..15)
//               -> optional gate (every tick | div31 pattern | 5-bit poly)
//               -> waveform (toggle = pure tone | 4-bit poly | 5-bit | 9-bit)
//               -> x AUDV (4-bit volume)
//
// AUDC modes this produces (frequency = 31.4 kHz / (AUDF+1) / period):
//   0, 11  constant high — AUDV acts as a 4-bit DAC (digitised sound)
//   1      4-bit poly (period 15)          8      9-bit poly, white noise (511)
//   2      div31-gated 4-bit poly           9      5-bit poly (31)
//   3      5-bit-gated 4-bit poly           10     div31 pure tone (31)
//   4, 5   pure tone /2                     12, 13 pure tone /6
//   6      pure tone /31 (18/13 duty)       14     pure tone /93
//   7      5-bit-gated tone                 15     5-bit-gated tone /3
//
// Pure TypeScript with no DOM dependency: it runs inside the AudioWorklet and
// in unit tests alike.
// ============================================================================

/** Output bit sequence of a maximal-length Fibonacci LFSR (period 2^n - 1). */
function lfsrSequence(bits: number, tapA: number, tapB: number): Uint8Array {
  const period = (1 << bits) - 1;
  const seq = new Uint8Array(period);
  let reg = period; // any non-zero seed
  for (let i = 0; i < period; i++) {
    seq[i] = reg & 1;
    const fb = ((reg >> (bits - tapA)) ^ (reg >> (bits - tapB))) & 1;
    reg = (reg >> 1) | (fb << (bits - 1));
  }
  return seq;
}

export const POLY4 = lfsrSequence(4, 4, 3);   // x^4 + x^3 + 1
export const POLY5 = lfsrSequence(5, 5, 3);   // x^5 + x^3 + 1
export const POLY9 = lfsrSequence(9, 9, 5);   // x^9 + x^5 + 1

// Div31 gate: two clock pulses per 31 steps, 18 and 13 steps apart, so a
// toggled output has the TIA's characteristic 18/13 duty cycle.
export const DIV31 = new Uint8Array(31);
DIV31[17] = 1;
DIV31[30] = 1;

class Channel {
  audc = 0;
  audf = 0;
  audv = 0;
  private divMax = 1;
  private divCount = 1;
  private p4 = 0;
  private p5 = 0;
  private p9 = 0;
  out = 0;

  setAudc(v: number) { this.audc = v & 0x0F; this.updateDivider(); }
  setAudf(v: number) { this.audf = v & 0x1F; this.updateDivider(); }
  setAudv(v: number) { this.audv = v & 0x0F; }

  private updateDivider() {
    const max = (this.audf + 1) * ((this.audc & 0x0C) === 0x0C ? 3 : 1);
    if (max !== this.divMax) {
      this.divMax = max;
      // A running count finishes its period; only a stopped one restarts now.
      if (this.divCount <= 0) this.divCount = max;
    }
  }

  tick() {
    if (this.audc === 0x00 || this.audc === 0x0B) {
      this.out = 1;
      return;
    }
    if (this.divCount > 1) {
      this.divCount--;
      return;
    }
    this.divCount = this.divMax;

    // The 5-bit counter steps on every divider pulse: it both gates the
    // clock (AUDC & 3 = 2: div31 pattern, = 3: poly5) and feeds mode 9.
    this.p5 = (this.p5 + 1) % 31;
    const gate = (this.audc & 0x02) === 0
      || ((this.audc & 0x01) === 0 ? DIV31[this.p5] : POLY5[this.p5]) === 1;
    if (!gate) return;

    if (this.audc & 0x04) {
      this.out ^= 1;                               // pure tone
    } else if (this.audc & 0x08) {
      if (this.audc === 0x08) {
        this.p9 = (this.p9 + 1) % 511;
        this.out = POLY9[this.p9];                 // white noise
      } else {
        this.out = POLY5[this.p5];
      }
    } else {
      this.p4 = (this.p4 + 1) % 15;
      this.out = POLY4[this.p4];                   // 4-bit poly
    }
  }

  level(): number {
    return this.out * this.audv;
  }
}

/** TIA audio register offsets (write addresses $15..$1A). */
export const AUDC0 = 0x15, AUDC1 = 0x16, AUDF0 = 0x17, AUDF1 = 0x18, AUDV0 = 0x19, AUDV1 = 0x1A;

/** Color clocks per TIA audio tick (two ticks per 228-clock scanline). */
export const CLOCKS_PER_AUDIO_TICK = 114;

export class TiaSoundGenerator {
  private readonly ch = [new Channel(), new Channel()];

  /** Apply a write to one of the audio registers ($15..$1A); others are ignored. */
  write(reg: number, value: number) {
    switch (reg & 0x3F) {
      case AUDC0: this.ch[0].setAudc(value); break;
      case AUDC1: this.ch[1].setAudc(value); break;
      case AUDF0: this.ch[0].setAudf(value); break;
      case AUDF1: this.ch[1].setAudf(value); break;
      case AUDV0: this.ch[0].setAudv(value); break;
      case AUDV1: this.ch[1].setAudv(value); break;
    }
  }

  /** Advance both channels by one audio clock. */
  tick() {
    this.ch[0].tick();
    this.ch[1].tick();
  }

  /** Current mixed output, 0..30 (sum of the two 4-bit channel levels). */
  level(): number {
    return this.ch[0].level() + this.ch[1].level();
  }

  /** Output bit (before volume) of a channel — for tests and visualisation. */
  bit(channel: 0 | 1): number {
    return this.ch[channel].out;
  }
}
