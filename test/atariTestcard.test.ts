import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assembleCartridge } from '../services/assembler';
import { Computer } from '../services/computer';

// ---------------------------------------------------------------------------
// The lab's own Atari 2600 test card (examples/asm/atari-testcard.asm), built
// by the lab assembler and run on the emulated 2600. Every check below is a
// property of the real hardware (frame timing, object widths and copies,
// reflection, score mode, collisions, RIOT timer and inputs, audio), so the
// cartridge doubles as a regression test for the TIA and RIOT.
// ---------------------------------------------------------------------------

const SRC = readFileSync(fileURLToPath(new URL('../examples/asm/atari-testcard.asm', import.meta.url)), 'utf8');

const WHITE = 0x0E;
const BLACK = 0x00;
const RED = 0x44;
const POSX = 0x00; // RIOT RAM offset of POSX ($80)

type Tia = { AUDV0: number; AUDC0: number; AUDF0: number };

function boot() {
  const cart = assembleCartridge(SRC);
  expect(cart.error).toBeUndefined();
  const comp = new Computer();
  comp.loadCartridge(cart.binary);
  const frame = () => {
    comp.clearTiaReadyToDraw();
    let guard = 100_000;
    while (!comp.isTiaReadyToDraw() && guard-- > 0) comp.clock();
    expect(guard).toBeGreaterThan(0);
  };
  /** Visible row r (0-191) of the last completed frame. */
  const row = (r: number) => {
    const w = comp.getTiaFrameWidth();
    const start = (comp.getTiaActiveStartLine() + r) * w;
    return Array.from(comp.getTiaRawFrameBuffer().subarray(start, start + w));
  };
  const posx = () => (comp as unknown as { riot: { readRam(a: number): number } }).riot.readRam(POSX);
  const tia = (comp as unknown as { tia: Tia }).tia;
  return { comp, frame, row, posx, tia };
}

const mode = (values: number[]) => {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
};
const positionsOf = (values: number[], color: number) => values.flatMap((v, i) => (v === color ? [i] : []));

describe('Atari 2600 test card', () => {
  let m: ReturnType<typeof boot>;
  beforeAll(() => {
    m = boot();
    for (let i = 0; i < 4; i++) m.frame();
  });

  it('is a 4 KB cartridge with its reset vector in the $F000 bank', () => {
    const cart = assembleCartridge(SRC);
    expect(cart.binary.length).toBe(0x1000);
    expect(cart.binary[0xFFD] & 0xF0).toBe(0xF0);
  });

  it('produces NTSC frames: 3 VSYNC + 37 VBLANK + 192 visible + 30 overscan', () => {
    // The TIA counts rows from the end of VSYNC.
    expect(m.comp.getTiaActiveStartLine()).toBe(37);
    expect(m.comp.getTiaFrameHeight()).toBe(37 + 192 + 30);
  });

  it('shows all 128 colours in order, one per row', () => {
    for (let r = 0; r < 128; r++) expect(mode(m.row(8 + r)), `row ${r}`).toBe(r * 2);
  });

  it('draws 4-pixel playfield walls at the left edge', () => {
    const r = m.row(8 + 100);
    expect(r.slice(0, 4)).toEqual([WHITE, WHITE, WHITE, WHITE]);
    expect(r[4]).toBe(100 * 2); // background of palette row 100
  });

  it('copies P1 three times 16 px apart, mirrored, and M1 with it', () => {
    // Arrow row 0 is %00010000: pixel 3 normally, pixel 4 when reflected.
    const tips = positionsOf(m.row(8 + 56), BLACK).filter((x) => x > 40 && x < 120);
    expect(tips).toHaveLength(3);
    expect([tips[1] - tips[0], tips[2] - tips[1]]).toEqual([16, 16]);
    const p1Start = tips[0] - 4;

    // M1 is 1 px wide; with three close copies it lands at +0, +16, +32
    // (wrapping past the right edge).
    const r = m.row(8 + 20);
    const m1 = positionsOf(r, BLACK);
    expect(m1).toHaveLength(3);
    const first = m1.find((x) => x > 100)!;
    expect(m1.sort((a, b) => a - b)).toEqual([(first + 32) % 160, first, first + 16].sort((a, b) => a - b));

    // Same routine, P1 at 60 and M1 at 140: players are drawn one pixel
    // later than missiles and the ball.
    expect(p1Start - 60).toBe(first - 140 + 1);
  });

  it('draws M0 and the ball 8 pixels wide', () => {
    const r = m.row(8 + 20);
    const whites = positionsOf(r, WHITE);
    // Ball near the left wall, M0 next to the right wall.
    const ball = whites.filter((x) => x >= 8 && x < 40);
    expect(ball.length).toBeGreaterThanOrEqual(7); // one pixel may be under an M1 copy
    expect(Math.max(...ball) - Math.min(...ball)).toBeLessThanOrEqual(7);
    const m0 = whites.filter((x) => x >= 144 && x < 156);
    expect(m0.length).toBeGreaterThanOrEqual(6);
  });

  it('colours the playfield halves with the player colours in score mode', () => {
    const r = m.row(136 + 6); // grey step 1 (colour $02)
    expect(r.slice(20, 24)).toEqual([WHITE, WHITE, WHITE, WHITE]);   // left: COLUP0
    // Right half, mirrored: PF1 bit 0 (on) is now its leftmost bar.
    expect(r.slice(112, 116)).toEqual([BLACK, BLACK, BLACK, BLACK]); // right: COLUP1
    expect(r.slice(116, 120)).toEqual([0x02, 0x02, 0x02, 0x02]);
    expect(r[26]).toBe(0x02); // a clear bar shows the grey background
  });

  it('moves P0 one pixel a frame with HMOVE', () => {
    const a = m.posx();
    m.frame();
    expect(Math.abs(m.posx() - a)).toBe(1);
  });

  it('latches the P0-P1 collision and shows it on the border', () => {
    const borders = new Set<number>();
    for (let i = 0; i < 300; i++) {
      m.frame();
      borders.add(m.row(0)[80]);
    }
    expect(borders).toEqual(new Set([WHITE, RED]));
  });

  it('reads the console switches and the joystick through the RIOT', () => {
    m.comp.setInputState('RESET', true);
    m.frame();
    m.comp.setInputState('RESET', false);
    expect(m.posx()).toBe(17); // back at 16, then one step right

    for (let i = 0; i < 30; i++) m.frame(); // moving right
    expect(m.posx()).toBe(47);
    m.comp.setJoystickState(0, 'LEFT', true);
    m.frame();
    m.frame();
    m.comp.setJoystickState(0, 'LEFT', false);
    expect(m.posx()).toBe(45);
  });

  it('is silent until fire is held, then plays a pure tone', () => {
    m.frame();
    expect(m.tia.AUDV0).toBe(0);
    m.comp.setJoystickState(0, 'FIRE', true);
    m.frame();
    expect([m.tia.AUDC0, m.tia.AUDF0, m.tia.AUDV0]).toEqual([4, 23, 6]);
    m.comp.setJoystickState(0, 'FIRE', false);
    m.frame();
    expect(m.tia.AUDV0).toBe(0);
  });
});

describe('plugging in a cartridge', () => {
  it('clears the lab devices that are off the bus in 2600 mode', () => {
    const comp = new Computer();
    comp.reset(new Uint8Array(0x8000));
    comp.crtcPrintString('LEFT OVER');
    comp.loadCartridge(assembleCartridge(SRC).binary);
    const vram = comp.getCrtcVideoRam();
    expect(vram.every((c) => c === 0x20)).toBe(true);
  });
});
