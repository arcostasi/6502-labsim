import { describe, it, expect } from 'vitest';
import { CODE_EXAMPLES, ALL_EXAMPLES, EXAMPLE_GROUPS } from '../examples';
import { assemble } from '../services/assembler';
import { Computer } from '../services/computer';
import type { Bus } from '../services/bus';

// ---------------------------------------------------------------------------
// Every built-in example is assembled and run on the emulated lab machine,
// and what it shows (LCD, LEDs, serial terminal, 6845 screen) is checked.
// ---------------------------------------------------------------------------

const byId = (id: string) => {
  const ex = CODE_EXAMPLES.find((e) => e.id === id);
  if (!ex) throw new Error(`no example ${id}`);
  return ex;
};

function boot(id: string) {
  const out = assemble(byId(id).code);
  expect(out.error).toBeUndefined();
  const comp = new Computer();
  comp.reset(out.binary);
  const tx: number[] = [];
  comp.setAciaTransmitCallback((c) => tx.push(c));
  const run = (cycles: number) => {
    const end = comp.getCycles() + cycles;
    while (comp.getCycles() < end) comp.clock();
  };
  const runUntil = (done: () => boolean, max = 5_000_000) => {
    const end = comp.getCycles() + max;
    while (!done()) {
      if (comp.getCycles() > end) throw new Error(`timeout in ${id}`);
      for (let i = 0; i < 500; i++) comp.clock();
    }
  };
  const serial = () => String.fromCharCode(...tx);
  const lcd = () => comp.getState().lcd.lines;
  const type = (text: string) => { for (const ch of text) comp.sendSerialChar(ch.charCodeAt(0)); };
  const bus = (comp as unknown as { bus: Bus }).bus;
  /** The 80x25 screen as the 6845 shows it (from its start address). */
  const screen = () => {
    const vram = comp.getCrtcVideoRam();
    const r = comp.getCrtcState().registers;
    const start = (r[12] << 8) | r[13];
    return Array.from({ length: 25 }, (_, row) =>
      String.fromCharCode(...Array.from({ length: 80 }, (_, col) => vram[(start + row * 80 + col) & 0x7FF])));
  };
  return { comp, out, run, runUntil, serial, lcd, type, bus, screen };
}

describe('example catalogue', () => {
  it('has unique ids, a known group and a real description for every example', () => {
    const ids = new Set<string>();
    for (const ex of ALL_EXAMPLES) {
      expect(ids.has(ex.id), ex.id).toBe(false);
      ids.add(ex.id);
      expect(EXAMPLE_GROUPS).toContain(ex.group);
      expect(ex.description.length, ex.id).toBeGreaterThan(40);
    }
  });

  it('assembles every example without errors', () => {
    for (const ex of CODE_EXAMPLES) {
      const out = assemble(ex.code);
      expect(out.error, ex.id).toBeUndefined();
      expect(ex.code, ex.id).not.toContain('\r');
    }
  });
});

describe('blank starter', () => {
  it('runs as is and counts on the LEDs', () => {
    const m = boot('blank');
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) { m.run(7); seen.add(m.comp.getState().via.portB); }
    expect(seen.size).toBeGreaterThan(3);
    expect(byId('blank').code).toMatch(/^; =+\n; blank\.asm/);
  });
});

describe('LCD examples', () => {
  it('lcd-hello writes the greeting', () => {
    const m = boot('lcd-hello');
    m.run(20_000);
    expect(m.lcd()[0].trim()).toBe('HELLO WORLD');
  });

  it('lcd-decimal shows the same number in decimal and in binary', () => {
    const m = boot('lcd-decimal');
    m.runUntil(() => m.lcd()[0].startsWith('Count: 2'));
    // Jump the counter to a large value to exercise the 16-bit division.
    m.bus.write(0x00, 54321 & 0xFF);
    m.bus.write(0x01, 54321 >> 8);
    m.runUntil(() => /Count: 5432\d/.test(m.lcd()[0]) && /^[01]{16}$/.test(m.lcd()[1]) && parseInt(m.lcd()[1], 2) >= 54321);
    m.run(150_000); // a few more counts, then compare a settled pair
    m.runUntil(() => m.comp.getPC() >= 0x8000 && /^[01]{16}$/.test(m.lcd()[1]));
    const dec = Number(/Count: (\d+)/.exec(m.lcd()[0])![1]);
    const bin = parseInt(m.lcd()[1], 2);
    expect(dec).toBeGreaterThan(54321);
    expect(Math.abs(dec - bin)).toBeLessThanOrEqual(1); // line 1 may be one count ahead
  });

  it('lcd-marquee scrolls a window of the message over a fixed footer', () => {
    const m = boot('lcd-marquee');
    m.runUntil(() => m.lcd()[0].startsWith('*** Welcome'));
    const first = m.lcd()[0];
    m.run(400_000);
    expect(m.lcd()[1]).toBe('  6502 LAB SIM  ');
    expect(m.lcd()[0]).not.toBe(first);
    expect('*** Welcome to the 6502 Laboratory: a breadboard computer'.includes(m.lcd()[0].trimEnd())).toBe(true);
  });
});

describe('LED examples', () => {
  for (const id of ['counter', 'via-blink', 'knight-rider']) {
    it(`${id} keeps changing Port B`, () => {
      const m = boot(id);
      const seen = new Set<number>();
      for (let i = 0; i < 40; i++) {
        m.run(50_000);
        seen.add(m.comp.getState().via.portB);
      }
      expect(seen.size).toBeGreaterThanOrEqual(id === 'via-blink' ? 2 : 5); // blink: just on and off
    });
  }

  it('knight-rider lights one LED at a time', () => {
    const m = boot('knight-rider');
    for (let i = 0; i < 20; i++) {
      m.run(37_000);
      const b = m.comp.getState().via.portB;
      expect(b & (b - 1), `portB=${b.toString(2)}`).toBe(0);
    }
  });
});

describe('serial examples', () => {
  it('serial-hello greets', () => {
    const m = boot('serial-hello');
    m.runUntil(() => m.serial().includes('Hello from 6502 Serial!'));
  });

  it('serial-echo sends keys back', () => {
    const m = boot('serial-echo');
    m.runUntil(() => m.serial().includes('Type something'));
    m.type('6502!');
    m.runUntil(() => m.serial().endsWith('6502!'));
  });

  it('calculator adds two digits', () => {
    const m = boot('calculator');
    m.runUntil(() => m.serial().includes('Enter two digits'));
    m.type('47');
    m.runUntil(() => m.serial().includes('4 + 7 = 11'));
  });

  it('fibonacci prints the sequence up to the last 8-bit value', () => {
    const m = boot('fibonacci');
    m.runUntil(() => m.serial().includes('complete'));
    expect(m.serial()).toContain('1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233');
  });

  it('stack-demo shows SP moving down and back up', () => {
    const m = boot('stack-demo');
    m.runUntil(() => (m.serial().match(/SP = \$FF/g) ?? []).length === 2);
    const sps = [...m.serial().matchAll(/SP = \$([0-9A-F]{2})/g)].map((x) => x[1]);
    expect(sps).toEqual(['FF', 'FE', 'FD', 'FC', 'FD', 'FE', 'FF']);
    expect([...m.serial().matchAll(/POP {2}\$([0-9A-F]{2})/g)].map((x) => x[1])).toEqual(['CC', 'BB', 'AA']);
  });

  it('memory-test passes', () => {
    const m = boot('memory-test');
    m.runUntil(() => m.serial().includes('All tests PASSED!'));
    expect(m.serial()).not.toContain('FAIL');
  });

  it('sieve finds the 172 primes below 1024', () => {
    const m = boot('sieve');
    m.runUntil(() => m.serial().includes('primes found'), 20_000_000);
    const numbers = m.serial().split('Primes below 1024:')[1].match(/\d+/g)!.map(Number);
    const primes: number[] = [];
    for (let n = 2; n < 1024; n++) if (primes.every((p) => n % p !== 0)) primes.push(n);
    expect(numbers.slice(0, -1)).toEqual(primes); // the last number is the count
    expect(numbers.at(-1)).toBe(172);
  });

  it('monitor examines, dumps, stores and runs', () => {
    const m = boot('monitor');
    m.runUntil(() => m.serial().includes('> '));
    const hex = (a: number) => m.out.binary[a - 0x8000].toString(16).toUpperCase().padStart(2, '0');

    const send = (line: string) => {
      const start = m.serial().length;
      m.type(`${line}\r`);
      m.runUntil(() => m.serial().slice(start).includes('\r\n> '));
      return m.serial().slice(start);
    };

    expect(send('8000')).toContain(`8000: ${hex(0x8000)}`);
    const dump = send('8000.8009');
    expect(dump).toContain(`8000: ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => hex(0x8000 + i)).join(' ')}`);
    expect(dump).toContain(`8008: ${hex(0x8008)} ${hex(0x8009)}`);
    send('0300: A9 41 8D 00 50 60');  // LDA #'A' / STA $5000 / RTS
    expect(send('0300.0305')).toContain('0300: A9 41 8D 00 50 60');
    expect(send('0300 R')).toMatch(/\r\nA\r\n> $/);
    expect(send('xyz')).toContain('?');
  });
});

describe('6845 examples', () => {
  it('crtc-typewriter types, wraps and scrolls with the start address', () => {
    const m = boot('crtc-typewriter');
    m.runUntil(() => m.screen()[0].startsWith('6845 TYPEWRITER'));
    m.type('Hello, 6845!\r');
    const cursor = () => { const r = m.comp.getCrtcState().registers; return (r[14] << 8) | r[15]; };
    // After RETURN the cursor (R14/R15) sits at the start of the line below.
    m.runUntil(() => m.screen().some((l) => l.startsWith('Hello, 6845!')) && cursor() % 80 === 0 && cursor() > 4 * 80);

    for (let i = 1; i <= 30; i++) {
      m.type(`line ${i}\r`);
      m.run(60_000);
    }
    const regs = m.comp.getCrtcState().registers;
    expect((regs[12] << 8) | regs[13]).toBeGreaterThan(0); // scrolled by start address
    const shown = m.screen();
    expect(shown[23].trimEnd()).toBe('line 30');
    expect(shown.some((l) => l.startsWith('6845 TYPEWRITER'))).toBe(false); // scrolled away
  });

  it('crtc-life matches a reference Game of Life, generation by generation', () => {
    const m = boot('crtc-life');
    const gen = () => Number(/GENERATION (\d{5})/.exec(m.screen()[0])?.[1] ?? -1);
    m.runUntil(() => gen() === 0 && m.screen()[3].includes('O'));
    m.run(40_000); // let the first copy to video RAM finish
    const field = (rows: string[]) => rows.map((l) => [...l].map((c) => (c === 'O' ? 1 : 0)));

    // Reference: same 80x25 grid, rows 2..23 and columns 1..78 evolve.
    let ref = field(m.screen());
    for (let row = 0; row < 25; row++) if (row < 1 || row > 24) ref[row] = ref[row].map(() => 0);
    const step = (g: number[][]) => g.map((line, r) => line.map((c, col) => {
      if (r < 2 || r > 23 || col < 1 || col > 78) return 0;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dr || dc) n += g[r + dr][col + dc];
      return n === 3 || (n === 2 && c) ? 1 : 0;
    }));
    ref[0] = ref[0].map(() => 0);

    for (let g = 1; g <= 40; g++) {
      ref = step(ref);
      m.runUntil(() => gen() === g, 2_000_000);
      m.run(40_000); // the counter row is copied first: let the copy finish
      const got = field(m.screen());
      got[0] = got[0].map(() => 0); // the title row is not part of the field
      expect(got, `generation ${g}`).toEqual(ref);
    }
    // The gun has fired: more cells than the 36 it started with.
    expect(ref.flat().filter(Boolean).length).toBeGreaterThan(36);
  });

  it('crtc-snake moves, turns on a key and ends at a wall', () => {
    const m = boot('crtc-snake');
    const head = () => {
      const rows = m.screen();
      for (let r = 0; r < 25; r++) { const c = rows[r].indexOf('@'); if (c >= 0) return { r, c }; }
      return null;
    };
    m.runUntil(() => head() !== null && m.screen()[0].includes('SCORE 00000'));
    expect(m.screen()[1]).toBe('#'.repeat(80));
    expect(m.screen().filter((l) => l.includes('*')).length).toBe(1); // one piece of food
    const h0 = head()!;
    m.runUntil(() => head()!.c > h0.c + 2);
    expect(head()!.r).toBe(h0.r); // heading right

    m.type('s');                     // turn down
    const h1 = head()!;
    m.runUntil(() => head()!.r > h1.r + 1);
    m.runUntil(() => m.screen().some((l) => l.includes('GAME OVER')), 30_000_000);
  });
});
