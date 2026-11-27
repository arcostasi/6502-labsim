import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Computer } from '../services/computer';

// ---------------------------------------------------------------------------
// ROM-backed regression test for TIA object positioning.
//
// Pitfall! keeps Harry's horizontal position in RIOT RAM $E1 and positions the
// player sprite with the usual "divide by 15" coarse (RESP0) + fine (HMP0 +
// HMOVE) routine. When the emulated reset latency and horizontal motion are
// right, the sprite's left edge must land EXACTLY on the game's own X value.
// A constant mismatch here is what made Harry fall "before" the pit.
//
// The ROM is a commercial cartridge and is NOT versioned (see .gitignore), so
// this suite skips itself when the file is absent.
// ---------------------------------------------------------------------------

const ROM = fileURLToPath(new URL('../tests/roms/pitfall.bin', import.meta.url));
const HARRY_X_RAM = 0x61; // $E1 in the RIOT RAM window ($80-$FF)
// Raster rows are absolute scanlines since VSYNC (blanked lines keep their
// slot), so this row sits inside Harry's sprite band: 40 blanked lines of
// VSYNC/VBLANK plus ~104 lines into the visible picture.
const HARRY_ROW = 144;

function runFrame(comp: Computer) {
  comp.clearTiaReadyToDraw();
  let guard = 60000;
  while (!comp.isTiaReadyToDraw() && guard-- > 0) comp.clock();
}

/** posP0 sampled at the start of a given visible raster row. */
function posP0AtRow(comp: Computer, targetRow: number): number {
  const tia = (comp as unknown as { tia: Record<string, unknown> }).tia as {
    step: () => boolean; scanline: number; posP0: number;
  };
  const orig = tia.step.bind(tia);
  let captured = -1;
  tia.step = () => {
    if (captured < 0 && tia.scanline === targetRow) captured = tia.posP0;
    return orig();
  };
  runFrame(comp);
  tia.step = orig;
  return captured;
}

describe.skipIf(!existsSync(ROM))('Pitfall! sprite/playfield alignment', () => {
  it('draws the player exactly at the X the game asks for', () => {
    const comp = new Computer();
    comp.loadCartridge(new Uint8Array(readFileSync(ROM)));
    const riot = (comp as unknown as { riot: { readRam(a: number): number } }).riot;

    for (let i = 0; i < 120; i++) runFrame(comp);   // let the game settle
    comp.setJoystickState(0, 'RIGHT', true);        // walk Harry across the screen

    let samples = 0;
    for (let f = 0; f < 60; f++) {
      const pos = posP0AtRow(comp, HARRY_ROW);
      const wantX = riot.readRam(HARRY_X_RAM);
      if (pos < 0) continue;
      // Sprite left edge must coincide with the game's stored X, every frame.
      expect(pos).toBe(wantX);
      samples++;
    }
    expect(samples).toBeGreaterThan(40);
  });

  it('keeps the pit ladder centred inside the playfield hole', () => {
    const comp = new Computer();
    comp.loadCartridge(new Uint8Array(readFileSync(ROM)));
    for (let i = 0; i < 120; i++) runFrame(comp);

    // Underground band: the playfield hole spans columns 76..83 and the ladder
    // (a missile/ball object) must sit centred on it at columns 78..81.
    const w = comp.getTiaFrameWidth();
    const raw = comp.getTiaRawFrameBuffer();
    // Find a ladder-rung row anywhere in the frame: ground colour present at
    // 64, the hole open at 76, and the rung filling 78..81.
    const rungRow = (() => {
      for (let y = 0; y < comp.getTiaFrameHeight(); y++) {
        const row = raw.subarray(y * w, y * w + w);
        const ground = row[64];
        if (ground === 0) continue;
        if (row[76] !== ground && row[78] === ground && row[81] === ground && row[82] !== ground) return y;
      }
      return -1;
    })();
    expect(rungRow).toBeGreaterThan(0);

    const row = raw.subarray(rungRow * w, rungRow * w + w);
    const ground = row[64];
    expect(row[76]).not.toBe(ground); // hole, left of the ladder
    expect(row[77]).not.toBe(ground);
    expect(row[78]).toBe(ground);     // ladder rung
    expect(row[81]).toBe(ground);
    expect(row[82]).not.toBe(ground); // hole, right of the ladder
    expect(row[83]).not.toBe(ground);
  });

  it('draws the forest mirror-symmetric (tree tops line up with the reflected canopy)', () => {
    // The canopy is a REFLECTED playfield and every tree byte is a palindrome,
    // placed by RESP0/RESP1 + NUSIZ copies at mirrored positions. On hardware
    // the whole forest band is therefore exactly left/right symmetric. A wrong
    // reset latency or CPU write cycle breaks it at the branch forks, where
    // the players are partly hidden behind the (priority) playfield.
    const comp = new Computer();
    comp.loadCartridge(new Uint8Array(readFileSync(ROM)));
    for (let i = 0; i < 300; i++) runFrame(comp);
    const w = comp.getTiaFrameWidth();
    const raw = comp.getTiaRawFrameBuffer();
    const asymmetric: string[] = [];
    for (let y = 64; y < 112; y++) {
      for (let x = 8; x < 80; x++) {   // x < 8 is the HMOVE blank
        if (raw[y * w + x] !== raw[y * w + (w - 1 - x)]) { asymmetric.push(`${x},${y}`); break; }
      }
    }
    expect(asymmetric).toEqual([]);
    // Trunks sit exactly on 4-pixel playfield columns (36..39 and its mirror).
    const trunk = raw[105 * w + 36];
    expect(raw[105 * w + 35]).not.toBe(trunk);
    expect(raw[105 * w + 39]).toBe(trunk);
    expect(raw[105 * w + 40]).not.toBe(trunk);
  });

  it('keeps a constant 262-line frame while Harry stands and jumps', () => {
    // A kernel line whose STA WSYNC lands on the very last CPU cycle of the
    // line must not lose the next line. Getting it wrong made standing frames
    // one line taller than jumping ones, so the ground visibly shrank on jumps.
    const comp = new Computer();
    comp.loadCartridge(new Uint8Array(readFileSync(ROM)));
    for (let i = 0; i < 200; i++) runFrame(comp);
    const heights = new Set<number>();
    for (let f = 0; f < 50; f++) {
      if (f === 0) comp.setJoystickState(0, 'RIGHT', true);
      if (f === 6) comp.setJoystickState(0, 'RIGHT', false);
      if (f === 12) comp.setJoystickState(0, 'FIRE', true);
      if (f === 16) comp.setJoystickState(0, 'FIRE', false);
      runFrame(comp);
      heights.add(comp.getTiaFrameHeight());
    }
    // Lines between the end of VSYNC and the next VSYNC: 262 - 3.
    expect([...heights]).toEqual([259]);
  });
});
