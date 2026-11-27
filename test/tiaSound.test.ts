import { describe, it, expect } from 'vitest';
import { TiaSoundGenerator, POLY4, POLY5, POLY9, AUDC0, AUDF0, AUDV0, AUDV1, AUDC1 } from '../services/tiaSound';

// Run channel 0 with the given AUDC/AUDF and return its output bit per tick.
function bits(audc: number, audf: number, ticks: number): number[] {
  const g = new TiaSoundGenerator();
  g.write(AUDC0, audc);
  g.write(AUDF0, audf);
  g.write(AUDV0, 15);
  const out: number[] = [];
  for (let i = 0; i < ticks; i++) { g.tick(); out.push(g.bit(0)); }
  return out;
}

/** Smallest period p such that the (settled) sequence repeats every p ticks. */
function period(seq: number[]): number {
  const s = seq.slice(seq.length / 2);           // skip start-up
  for (let p = 1; p <= s.length / 2; p++) {
    let ok = true;
    for (let i = p; i < s.length && ok; i++) ok = s[i] === s[i - p];
    if (ok) return p;
  }
  return -1;
}

describe('polynomial counters', () => {
  it('are maximal-length sequences', () => {
    expect(POLY4.length).toBe(15);
    expect(POLY5.length).toBe(31);
    expect(POLY9.length).toBe(511);
    // A maximal LFSR of n bits emits 2^(n-1) ones per period.
    const ones = (a: Uint8Array) => a.reduce((n, b) => n + b, 0);
    expect(ones(POLY4)).toBe(8);
    expect(ones(POLY5)).toBe(16);
    expect(ones(POLY9)).toBe(256);
  });
});

describe('TIA sound modes (period in audio ticks, AUDF = 0)', () => {
  const cases: Array<[number, number, string]> = [
    [0x04, 2, 'pure tone /2'],
    [0x05, 2, 'pure tone /2'],
    [0x0C, 6, 'pure tone /6'],
    [0x0D, 6, 'pure tone /6'],
    [0x06, 31, 'div31 tone'],
    [0x0A, 31, 'div31 tone (mode 10)'],
    [0x0E, 93, 'div93 tone'],
    [0x01, 15, '4-bit poly'],
    [0x09, 31, '5-bit poly'],
    [0x08, 511, '9-bit poly (white noise)'],
  ];
  for (const [audc, p, name] of cases) {
    it(`AUDC ${audc} -> ${name} repeats every ${p} ticks`, () => {
      expect(period(bits(audc, 0, 8000))).toBe(p);
    });
  }

  it('AUDF divides the frequency by AUDF+1', () => {
    expect(period(bits(0x04, 9, 4000))).toBe(20);     // /2 * 10
    expect(period(bits(0x0C, 31, 8000))).toBe(192);   // /6 * 32
  });

  it('div31 tone has the 18/13 duty cycle', () => {
    const s = bits(0x06, 0, 620).slice(310);          // 10 settled periods
    const high = s.filter(b => b === 1).length;
    expect([180, 130]).toContain(high);
  });

  it('AUDC 0 holds the output high so AUDV works as a 4-bit DAC', () => {
    const g = new TiaSoundGenerator();
    g.write(AUDC0, 0);
    g.write(AUDV0, 7);
    g.tick();
    expect(g.level()).toBe(7);
    g.write(AUDV0, 12);
    expect(g.level()).toBe(12);
  });

  it('mixes both channels (0..30)', () => {
    const g = new TiaSoundGenerator();
    g.write(AUDC0, 0); g.write(AUDV0, 15);
    g.write(AUDC1, 0); g.write(AUDV1, 15);
    g.tick();
    expect(g.level()).toBe(30);
  });
});
