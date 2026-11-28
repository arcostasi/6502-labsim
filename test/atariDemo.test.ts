import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assembleCartridge } from '../services/assembler';
import { Computer } from '../services/computer';
import { textBytes } from '../tools/pf-text.mjs';

// ---------------------------------------------------------------------------
// The lab's Atari 2600 demo cartridge (examples/asm/atari-demo.asm): seven
// screens stepped with SELECT. Each one is run on the emulated 2600 and
// checked: frame timing, what it draws, sound and inputs.
// ---------------------------------------------------------------------------

const SRC = readFileSync(fileURLToPath(new URL('../examples/asm/atari-demo.asm', import.meta.url)), 'utf8');

// RAM addresses ($80-$FF) used below, as RIOT RAM offsets.
const RAM = { SCREEN: 0x01, S1DX: 0x1B, SCOFF: 0x22, SCIDX: 0x23, MUTE: 0x28, JX: 0x2C, JY: 0x2D };
const SCREENS = ['TITLE', 'TEST CARD', 'SPRITES', 'RASTER', 'SCROLLER', 'SOUND', 'JOYSTICK'];

type Tia = { AUDV0: number; AUDV1: number; REFP1: number };

function boot() {
  const cart = assembleCartridge(SRC);
  expect(cart.error).toBeUndefined();
  const comp = new Computer();
  comp.loadCartridge(cart.binary);
  const frame = (n = 1) => {
    for (let i = 0; i < n; i++) {
      comp.clearTiaReadyToDraw();
      let guard = 100_000;
      while (!comp.isTiaReadyToDraw() && guard-- > 0) comp.clock();
      expect(guard).toBeGreaterThan(0);
    }
  };
  const ram = (offset: number) => (comp as unknown as { riot: { readRam(a: number): number } }).riot.readRam(offset);
  const row = (r: number) => {
    const start = (comp.getTiaActiveStartLine() + r) * 160;
    return Array.from(comp.getTiaRawFrameBuffer().subarray(start, start + 160));
  };
  const press = (key: 'SELECT' | 'RESET') => {
    comp.setInputState(key, true);
    frame();
    comp.setInputState(key, false);
    frame();
  };
  const goTo = (screen: number) => {
    for (let tries = 0; ram(RAM.SCREEN) !== screen; tries++) {
      if (tries > 2 * SCREENS.length) throw new Error(`SELECT never reached screen ${screen}`);
      press('SELECT');
    }
    frame(2);
  };
  const tia = (comp as unknown as { tia: Tia }).tia;
  return { comp, frame, ram, row, press, goTo, tia };
}

/** The 40 playfield pixels a font row of `text` lights (from the generator). */
function expectedPixels(text: string, fontRow: number): boolean[] {
  const [l0, l1, l2, r0, r1, r2] = textBytes(text)[fontRow];
  const half = (pf0: number, pf1: number, pf2: number) => Array.from({ length: 20 }, (_, p) =>
    p < 4 ? (pf0 & (0x10 << p)) !== 0 : p < 12 ? (pf1 & (0x80 >> (p - 4))) !== 0 : (pf2 & (1 << (p - 12))) !== 0);
  return [...half(l0, l1, l2), ...half(r0, r1, r2)];
}

describe('Atari 2600 demo cartridge', () => {
  let m: ReturnType<typeof boot>;
  beforeEach(() => {
    m = boot();
    m.frame(3);
  });

  it('fits in 4 KB with its code below the data pages', () => {
    const cart = assembleCartridge(SRC);
    expect(cart.binary.length).toBe(0x1000);
    expect(Math.max(...Object.keys(cart.lineMapping).map(Number))).toBeLessThan(0xFA00);
  });

  it('draws 262-line NTSC frames on every screen', () => {
    for (let s = 0; s < SCREENS.length; s++) {
      m.goTo(s);
      for (let f = 0; f < 40; f++) {
        m.frame();
        expect(m.comp.getTiaActiveStartLine(), `${SCREENS[s]} frame ${f}`).toBe(37);
        expect(m.comp.getTiaFrameHeight(), `${SCREENS[s]} frame ${f}`).toBe(37 + 192 + 30);
      }
    }
  });

  it('steps through the screens with SELECT and wraps; RESET goes to the title', () => {
    const seen = [m.ram(RAM.SCREEN)];
    for (let i = 0; i < SCREENS.length; i++) {
      m.press('SELECT');
      seen.push(m.ram(RAM.SCREEN));
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 0]);
    m.press('SELECT');
    m.press('SELECT');
    m.press('RESET');
    expect(m.ram(RAM.SCREEN)).toBe(0);
  });

  it('writes the title text with an asymmetric playfield, pixel for pixel', () => {
    // First lit line = first displayed line of "6502 LAB"; rows every 5 lines.
    let first = 0;
    while (m.row(first).every((c) => c === 0)) first++;
    for (const [offset, text] of [[0, '6502 LAB'], [31, 'ATARI 2600']] as const) {
      for (let r = 0; r < 5; r++) {
        for (const line of [0, 3]) {
          const pixels = m.row(first + offset + r * 5 + line);
          const want = expectedPixels(text, r);
          const got = Array.from({ length: 40 }, (_, p) => pixels[p * 4 + 1] !== 0);
          expect(got, `${text} row ${r}`).toEqual(want);
          // Each playfield pixel is 4 wide: no torn edges from a late write.
          for (let p = 0; p < 40; p++) expect(new Set(pixels.slice(p * 4, p * 4 + 4)).size, `${text} row ${r} px ${p}`).toBe(1);
        }
      }
    }
  });

  it('scrolls the title rainbow from frame to frame', () => {
    const band = (r: number) => m.row(r)[80];
    let r = 0;
    while (band(r) === 0 || m.row(r).some((c, x) => c !== m.row(r)[0] && x < 160)) r++;
    const before = band(r + 10);
    m.frame();
    expect(band(r + 10)).not.toBe(before);
  });

  it('draws one colour per line in the raster bars, in two layers', () => {
    m.goTo(3);
    const backgrounds = new Set<number>();
    let layered = 0;
    for (let r = 40; r < 190; r++) {
      const line = m.row(r);
      backgrounds.add(line[10]);
      if (line[80] !== line[10]) layered++;
    }
    expect(backgrounds.size).toBeGreaterThan(20);
    expect(layered).toBeGreaterThan(20);
  });

  it('bounces the sprites and mirrors P1 when it flies left', () => {
    m.goTo(2);
    // REFP1 is set in VBLANK from the direction the previous overscan chose.
    let dx = m.ram(RAM.S1DX);
    const mirrored = new Set<number>();
    for (let f = 0; f < 300; f++) {
      m.frame();
      expect(m.tia.REFP1 & 8).toBe(dx === 0xFF ? 8 : 0);
      mirrored.add(m.tia.REFP1 & 8);
      dx = m.ram(RAM.S1DX);
    }
    expect(mirrored).toEqual(new Set([0, 8])); // it flew both ways
  });

  it('scrolls the credits one line every other frame', () => {
    m.goTo(4);
    const a = m.ram(RAM.SCOFF) + 28 * m.ram(RAM.SCIDX);
    m.frame(20);
    const b = m.ram(RAM.SCOFF) + 28 * m.ram(RAM.SCIDX);
    expect(b - a).toBe(10);
  });

  it('is silent everywhere except the sound screen, where fire mutes it', () => {
    for (const s of [0, 1, 2, 3, 4, 6]) {
      m.goTo(s);
      for (let f = 0; f < 30; f++) {
        m.frame();
        expect([m.tia.AUDV0, m.tia.AUDV1], SCREENS[s]).toEqual([0, 0]);
      }
    }
    m.goTo(5);
    let loudest = 0;
    for (let f = 0; f < 60; f++) {
      m.frame();
      loudest = Math.max(loudest, m.tia.AUDV0);
    }
    expect(loudest).toBeGreaterThan(5);
    m.comp.setJoystickState(0, 'FIRE', true);
    m.frame();
    m.comp.setJoystickState(0, 'FIRE', false);
    expect(m.ram(RAM.MUTE)).toBe(0xFF);
    for (let f = 0; f < 30; f++) {
      m.frame();
      expect([m.tia.AUDV0, m.tia.AUDV1]).toEqual([0, 0]);
    }
  });

  it('moves the crosshair with the joystick and plays a tone on fire', () => {
    m.goTo(6);
    const [x, y] = [m.ram(RAM.JX), m.ram(RAM.JY)];
    m.comp.setJoystickState(0, 'RIGHT', true);
    m.comp.setJoystickState(0, 'UP', true);
    m.frame(10);
    m.comp.setJoystickState(0, 'RIGHT', false);
    m.comp.setJoystickState(0, 'UP', false);
    expect([m.ram(RAM.JX), m.ram(RAM.JY)]).toEqual([x + 10, y - 10]);
    m.comp.setJoystickState(0, 'FIRE', true);
    m.frame(2);
    expect(m.tia.AUDV0).toBeGreaterThan(0);
    m.comp.setJoystickState(0, 'FIRE', false);
    m.frame(2);
    expect(m.tia.AUDV0).toBe(0);
  });
});

describe('console buttons', () => {
  it('hold a tap shorter than a frame long enough for the game to see it', () => {
    const m = boot();
    m.frame(3);
    for (let i = 1; i <= 3; i++) {
      m.comp.setInputState('SELECT', true);   // pressed and released at once
      m.comp.setInputState('SELECT', false);
      m.frame(4);
      expect(m.ram(RAM.SCREEN)).toBe(i);
    }
  });
});
