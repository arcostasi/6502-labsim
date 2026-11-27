import { describe, it, expect } from 'vitest';
import { TIA, TIA_WIDTH, MAX_VISIBLE_LINES } from '../services/tia';
import { Computer } from '../services/computer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const HBLANK = 68;
const TOTAL = 228;

// Register strobe/write addresses (TIA write map)
const REG = {
  VSYNC: 0x00, VBLANK: 0x01, WSYNC: 0x02,
  NUSIZ0: 0x04, COLUP0: 0x06, COLUP1: 0x07, COLUPF: 0x08, COLUBK: 0x09,
  CTRLPF: 0x0A, REFP0: 0x0B, PF0: 0x0D, PF1: 0x0E, PF2: 0x0F,
  RESP0: 0x10, RESP1: 0x11, RESM0: 0x12, RESBL: 0x14,
  GRP0: 0x1B, GRP1: 0x1C, ENAM0: 0x1D, ENABL: 0x1F,
  HMP0: 0x20, HMBL: 0x24, VDELP0: 0x25, HMOVE: 0x2A, HMCLR: 0x2B, CXCLR: 0x2C,
};
// Collision read registers
const CX = { CXP0FB: 0x02, CXPPMM: 0x07 };

function stepN(tia: TIA, n: number) {
  for (let i = 0; i < n; i++) tia.step();
}

// Render a full visible line (row 0) with a callback fired when the beam sits
// at the given visible column so strobes/writes land at a precise pixel.
function renderLineWithStrobe(tia: TIA, atVisibleX: number, cb: () => void) {
  stepN(tia, HBLANK + atVisibleX); // advance to visible column atVisibleX
  cb();
  stepN(tia, TOTAL - (HBLANK + atVisibleX)); // finish the line
}

function row(tia: TIA, y: number): Uint8Array {
  // Inspect the work buffer (frame being scanned); the display buffer is only
  // published on frame completion (double buffering for the renderer).
  const raw = tia.getWorkFrameBuffer();
  return raw.subarray(y * TIA_WIDTH, y * TIA_WIDTH + TIA_WIDTH);
}

// Minimal 4K Atari cartridge with a reset vector pointing at $F000 and a body.
function makeCart(program: number[]): Uint8Array {
  const cart = new Uint8Array(4096).fill(0xEA); // NOP-filled
  program.forEach((b, i) => { cart[i] = b; });
  // Reset vector ($FFFC/$FFFD) -> $F000 (cart index 0x0FFC/0x0FFD)
  cart[0x0FFC] = 0x00;
  cart[0x0FFD] = 0xF0;
  return cart;
}

// ---------------------------------------------------------------------------
// Timing fundamentals
// ---------------------------------------------------------------------------

describe('TIA timing fundamentals', () => {
  it('has 228 color clocks per scanline (68 HBLANK + 160 visible)', () => {
    const tia = new TIA();
    stepN(tia, TOTAL);
    const st = tia.getLightweightState();
    expect(st.currentCol).toBe(0);
    expect(st.currentScanline).toBe(1);
  });

  it('advances the TIA exactly 3 color clocks per CPU cycle', () => {
    const comp = new Computer();
    comp.loadCartridge(makeCart([0xA9, 0x00])); // LDA #$00 (2 cycles), then NOPs
    comp.clock();
    expect(comp.getCycles()).toBe(2);
    expect(comp.getTiaLightweightState().currentCol).toBe(6); // 2 * 3
  });

  it('completes one scanline in 76 CPU cycles (38 NOPs)', () => {
    const comp = new Computer();
    comp.loadCartridge(makeCart([])); // all NOPs (2 cycles each)
    for (let i = 0; i < 38; i++) comp.clock(); // 38 * 2 = 76 cycles
    const st = comp.getTiaLightweightState();
    expect(comp.getCycles()).toBe(76);
    expect(st.currentScanline).toBe(1);
    expect(st.currentCol).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// WSYNC / VSYNC / VBLANK
// ---------------------------------------------------------------------------

describe('WSYNC', () => {
  it('halts until the exact horizontal boundary, then releases', () => {
    const tia = new TIA();
    stepN(tia, 100);
    tia.write(REG.WSYNC, 0);
    expect(tia.wsyncActive).toBe(true);

    let steps = 0;
    while (tia.wsyncActive && steps < 2 * TOTAL) { tia.step(); steps++; }
    expect(tia.wsyncActive).toBe(false);
    expect(steps).toBe(TOTAL - 100); // released precisely at the next line start
    expect(tia.getLightweightState().currentCol).toBe(0);
  });
});

describe('VSYNC frame delimiting', () => {
  it('marks the frame ready on VSYNC rising edge and restarts on falling edge', () => {
    const tia = new TIA();
    tia.write(REG.VBLANK, 0);      // visible
    stepN(tia, 10 * TOTAL);        // 10 visible lines
    tia.write(REG.VSYNC, 0x02);    // rising edge
    expect(tia.readyToDraw).toBe(true);
    expect(tia.getFrameHeight()).toBe(10);

    tia.write(REG.VSYNC, 0x00);    // falling edge -> new frame
    expect(tia.getLightweightState().currentScanline).toBe(0);
  });
});

describe('VBLANK gating and variable frame height', () => {
  it('renders blanked lines as black but still consumes their row', () => {
    // Vertical position is a timebase: a blanked line keeps its slot so that
    // blanking an extra line never shifts the picture up.
    const tia = new TIA();
    tia.write(REG.COLUBK, 0x44);
    tia.write(REG.VBLANK, 0x02);   // blank the first 3 lines
    stepN(tia, 3 * TOTAL);
    tia.write(REG.VBLANK, 0x00);   // then draw 2 visible lines
    stepN(tia, 2 * TOTAL);
    tia.write(REG.VSYNC, 0x02);

    expect(tia.getFrameHeight()).toBe(5);   // all 5 scanlines occupy rows
    expect(row(tia, 0)[80]).toBe(0x00);     // blanked rows are black...
    expect(row(tia, 2)[80]).toBe(0x00);
    expect(row(tia, 3)[80]).toBe(0x44);     // ...and content keeps its row
    expect(row(tia, 4)[80]).toBe(0x44);
  });

  it('reports where active video starts so a shorter blank cannot clip it', () => {
    // Pitfall! shortens vertical blank by one line while jumping on the surface.
    // The raster keeps absolute scanlines, so the picture simply begins one line
    // earlier; the renderer must anchor to THIS value instead of a fixed offset,
    // otherwise the first picture line is cropped away.
    const build = (blankLines: number) => {
      const tia = new TIA();
      tia.write(REG.COLUBK, 0x44);
      tia.write(REG.VBLANK, 0x02);
      stepN(tia, blankLines * TOTAL);
      tia.write(REG.VBLANK, 0x00);
      stepN(tia, 4 * TOTAL);
      tia.write(REG.VSYNC, 0x02);
      return tia;
    };

    const a = build(40);
    expect(a.getActiveStartLine()).toBe(40);
    expect(row(a, 40)[80]).toBe(0x44);   // first picture line

    const b = build(39);                 // one blank line fewer
    expect(b.getActiveStartLine()).toBe(39);
    expect(row(b, 39)[80]).toBe(0x44);   // picture starts one line earlier
    expect(row(b, 38)[80]).toBe(0x00);
  });

  it('supports frames with different scanline counts', () => {
    const tia = new TIA();

    // Frame A: 20 scanlines
    tia.write(REG.VBLANK, 0x00);
    stepN(tia, 20 * TOTAL);
    tia.write(REG.VSYNC, 0x02);
    expect(tia.getFrameHeight()).toBe(20);
    tia.write(REG.VSYNC, 0x00);

    // Frame B: 30 scanlines
    tia.write(REG.VBLANK, 0x00);
    stepN(tia, 30 * TOTAL);
    tia.write(REG.VSYNC, 0x02);
    expect(tia.getFrameHeight()).toBe(30);
  });

  it('never exceeds the safety buffer height', () => {
    const tia = new TIA();
    tia.write(REG.VBLANK, 0x00);
    stepN(tia, (MAX_VISIBLE_LINES + 50) * TOTAL);
    expect(tia.getFrameHeight()).toBeLessThanOrEqual(MAX_VISIBLE_LINES);
  });
});

describe('invalid frame safety', () => {
  it('forces a frame boundary when VSYNC never arrives', () => {
    const tia = new TIA();
    let steps = 0;
    const cap = TOTAL * 400;
    while (!tia.readyToDraw && steps < cap) { tia.step(); steps++; }
    expect(tia.readyToDraw).toBe(true);
    expect(steps).toBeLessThanOrEqual(TOTAL * 303); // NTSC safety ~302 lines
  });
});

// ---------------------------------------------------------------------------
// Mid-line writes
// ---------------------------------------------------------------------------

describe('mid-scanline register changes', () => {
  it('applies a background color change mid-line at the correct column', () => {
    const tia = new TIA();
    tia.write(REG.COLUBK, 0x02);          // during HBLANK -> applies from x0
    stepN(tia, HBLANK + 40);              // render x0..39
    tia.write(REG.COLUBK, 0x04);          // change at x40
    stepN(tia, TIA_WIDTH - 40);           // render x40..159
    const r = row(tia, 0);
    expect(r[0]).toBe(0x02);
    expect(r[39]).toBe(0x02);
    expect(r[40]).toBe(0x04);
    expect(r[159]).toBe(0x04);
  });

  it('applies a mid-line playfield change', () => {
    const tia = new TIA();
    tia.write(REG.COLUPF, 0x0A);
    stepN(tia, HBLANK);                   // beam at x0
    tia.write(REG.PF0, 0x00);             // left playfield off for x0..15
    stepN(tia, 40);                       // render x0..39
    tia.write(REG.PF0, 0xF0);             // PF0 bits 4-7 -> x0..15 region (next cells)
    stepN(tia, TIA_WIDTH - 40);
    const r = row(tia, 0);
    expect(r[0]).toBe(0x00);              // background (PF was off)
  });
});

// ---------------------------------------------------------------------------
// Object positioning: RESP / RESM / RESBL / HMOVE / HMCLR
// ---------------------------------------------------------------------------

describe('object strobe positioning', () => {
  it('RESP0 places the player after the hardware reset latency (5 clocks)', () => {
    const tia = new TIA();
    tia.write(REG.GRP0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    renderLineWithStrobe(tia, 23, () => tia.write(REG.RESP0, 0)); // strobe at x23 -> pos 28
    const r = row(tia, 0);
    expect(r[27]).toBe(0x00);
    expect(r[28]).toBe(0x0E);
    expect(r[35]).toBe(0x0E);
    expect(r[36]).toBe(0x00);
  });

  it('RESP0 strobed during HBLANK settles at the hardware minimum (column 3)', () => {
    // Games position sprites during HBLANK right after WSYNC. The object must
    // land on column 3 — NOT column 0 — or it renders ~3px left of the
    // playfield features it is supposed to line up with (Pitfall pit/ladder).
    const tia = new TIA();
    tia.write(REG.GRP0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    tia.write(REG.RESP0, 0);   // strobe at hClock 0 (deep in HBLANK)
    stepN(tia, TOTAL);
    const r = row(tia, 0);
    expect(r[2]).toBe(0x00);
    expect(r[3]).toBe(0x0E);   // sprite starts at column 3
    expect(r[10]).toBe(0x0E);  // 8px wide -> 3..10
    expect(r[11]).toBe(0x00);
  });

  it('RESBL strobed during HBLANK settles at column 2', () => {
    const tia = new TIA();
    tia.write(REG.COLUPF, 0x0A);
    tia.write(REG.ENABL, 0x02);
    tia.write(REG.RESBL, 0);
    stepN(tia, TOTAL);
    const r = row(tia, 0);
    expect(r[1]).toBe(0x00);
    expect(r[2]).toBe(0x0A);
  });

  it('RESP0 at a different clock moves the player accordingly', () => {
    const tia = new TIA();
    tia.write(REG.GRP0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    renderLineWithStrobe(tia, 53, () => tia.write(REG.RESP0, 0)); // pos 58
    const r = row(tia, 0);
    expect(r[58]).toBe(0x0E);
    expect(r[65]).toBe(0x0E);
  });
});

describe('HMOVE / HMCLR', () => {
  it('HMOVE shifts the player by the signed HM nibble', () => {
    const tia = new TIA();
    tia.write(REG.GRP0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    // Line 0: place player at pos 28.
    renderLineWithStrobe(tia, 23, () => tia.write(REG.RESP0, 0));
    // Line 1: during HBLANK set HMP0 = +7 (0x70 -> move left by 7) then HMOVE.
    tia.write(REG.HMP0, 0x70);
    tia.write(REG.HMOVE, 0);
    stepN(tia, TOTAL);
    const r1 = row(tia, 1);
    // Player moved left by 7: start 28 -> 21. It is 8px wide, so it now spans
    // x21..28; the column just before (20) is empty and 29 is now empty.
    expect(r1[20]).toBe(0x00);
    expect(r1[21]).toBe(0x0E);
    expect(r1[29]).toBe(0x00);
  });

  it('HMCLR zeroes the horizontal motion registers (no shift on next HMOVE)', () => {
    const tia = new TIA();
    tia.write(REG.GRP0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    renderLineWithStrobe(tia, 23, () => tia.write(REG.RESP0, 0)); // pos 28
    tia.write(REG.HMP0, 0x70);
    tia.write(REG.HMCLR, 0);   // clear motion
    tia.write(REG.HMOVE, 0);   // no movement expected
    stepN(tia, TOTAL);
    const r1 = row(tia, 1);
    expect(r1[28]).toBe(0x0E); // unchanged
  });
});

// ---------------------------------------------------------------------------
// Reflection / NUSIZ copies / vertical delay
// ---------------------------------------------------------------------------

describe('player reflection', () => {
  it('mirrors the sprite bit order when REFP0 is set', () => {
    // Non-reflected: bit 7 (leftmost) shows at pos.
    const a = new TIA();
    a.write(REG.GRP0, 0x80);
    a.write(REG.COLUP0, 0x0E);
    renderLineWithStrobe(a, 23, () => a.write(REG.RESP0, 0)); // pos 28
    expect(row(a, 0)[28]).toBe(0x0E);
    expect(row(a, 0)[35]).toBe(0x00);

    // Reflected: bit 7 shows at the far side (pos + 7).
    const b = new TIA();
    b.write(REG.GRP0, 0x80);
    b.write(REG.COLUP0, 0x0E);
    b.write(REG.REFP0, 0x08);
    renderLineWithStrobe(b, 23, () => b.write(REG.RESP0, 0));
    expect(row(b, 0)[35]).toBe(0x0E);
    expect(row(b, 0)[28]).toBe(0x00);
  });
});

describe('NUSIZ copies', () => {
  it('renders two close copies (NUSIZ mode 1)', () => {
    const tia = new TIA();
    tia.write(REG.NUSIZ0, 0x01);   // two copies, 16 apart
    tia.write(REG.GRP0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    renderLineWithStrobe(tia, 23, () => tia.write(REG.RESP0, 0)); // pos 28
    const r = row(tia, 0);
    expect(r[28]).toBe(0x0E);       // copy 1
    expect(r[44]).toBe(0x0E);       // copy 2 (28 + 16)
    // Column 13 falls between both copies before AND after the strobe.
    expect(r[13]).toBe(0x00);
  });
});

describe('vertical delay', () => {
  it('uses the delayed graphics latch when VDELP0 is set', () => {
    const tia = new TIA();
    tia.write(REG.COLUP0, 0x0E);
    tia.write(REG.GRP0, 0xFF);      // new GRP0 = solid
    tia.write(REG.VDELP0, 0x01);    // player uses OLD latch
    tia.write(REG.GRP1, 0x00);      // writing GRP1 latches grp0Old = current GRP0 (0xFF)
    tia.write(REG.GRP0, 0x00);      // new GRP0 now empty, but delayed latch is 0xFF
    renderLineWithStrobe(tia, 23, () => tia.write(REG.RESP0, 0)); // pos 28
    expect(row(tia, 0)[28]).toBe(0x0E); // visible via delayed latch
  });
});

// ---------------------------------------------------------------------------
// Priority / score mode
// ---------------------------------------------------------------------------

describe('priority and score mode', () => {
  it('draws player over playfield by default, playfield over player with PFP', () => {
    const mk = (ctrlpf: number) => {
      const tia = new TIA();
      tia.write(REG.PF0, 0xFF);      // playfield on x0..15
      tia.write(REG.COLUPF, 0x04);
      tia.write(REG.COLUP0, 0x0E);
      tia.write(REG.GRP0, 0xFF);
      tia.write(REG.CTRLPF, ctrlpf);
      renderLineWithStrobe(tia, 0, () => tia.write(REG.RESP0, 0)); // pos 5 (player x5..12)
      return row(tia, 0);
    };
    expect(mk(0x00)[10]).toBe(0x0E);  // player wins
    expect(mk(0x04)[10]).toBe(0x04);  // PF priority -> playfield wins
  });

  it('score mode colors playfield halves with COLUP0/COLUP1', () => {
    const tia = new TIA();
    tia.write(REG.PF0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    tia.write(REG.COLUP1, 0x08);
    tia.write(REG.CTRLPF, 0x02);     // score mode
    stepN(tia, TOTAL);
    const r = row(tia, 0);
    expect(r[0]).toBe(0x0E);         // left half -> COLUP0
    expect(r[80]).toBe(0x08);        // right half -> COLUP1
  });
});

// ---------------------------------------------------------------------------
// Collisions
// ---------------------------------------------------------------------------

describe('collisions', () => {
  it('latches player/playfield collision even when the object is hidden by priority', () => {
    const build = (ctrlpf: number) => {
      const tia = new TIA();
      tia.write(REG.PF0, 0xFF);      // x0..15
      tia.write(REG.COLUPF, 0x04);
      tia.write(REG.COLUP0, 0x0E);
      tia.write(REG.GRP0, 0xFF);
      tia.write(REG.CTRLPF, ctrlpf);
      renderLineWithStrobe(tia, 0, () => tia.write(REG.RESP0, 0)); // player x5..12 over PF
      return tia;
    };
    // Default priority (player visible): collision set.
    expect(build(0x00).read(CX.CXP0FB) & 0x80).toBe(0x80);
    // PF priority (player hidden): collision STILL set.
    expect(build(0x04).read(CX.CXP0FB) & 0x80).toBe(0x80);
  });

  it('CXCLR clears all collision latches', () => {
    const tia = new TIA();
    tia.write(REG.PF0, 0xFF);
    tia.write(REG.GRP0, 0xFF);
    tia.write(REG.COLUP0, 0x0E);
    renderLineWithStrobe(tia, 0, () => tia.write(REG.RESP0, 0));
    expect(tia.read(CX.CXP0FB) & 0x80).toBe(0x80);
    tia.write(REG.CXCLR, 0);
    expect(tia.read(CX.CXP0FB)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Raw raster invariants
// ---------------------------------------------------------------------------

describe('raw raster output', () => {
  it('stores TIA color codes (bit 0 unused), not RGB', () => {
    const tia = new TIA();
    tia.write(REG.COLUBK, 0x1B);   // odd bit set -> should be masked off
    stepN(tia, TOTAL);
    expect(row(tia, 0)[0]).toBe(0x1A); // 0x1B & 0xFE
    // Palette LUT is a separate concern (renderer), 128 entries.
    expect(tia.getPaletteRGB().length).toBe(128);
  });
});

// ---------------------------------------------------------------------------
// Register write latency (hardware: GRPx/ENAx/REFPx +1 clock, PFx +2 clocks)
// ---------------------------------------------------------------------------

describe('register write latency', () => {
  it('a GRP0 write reaches the output one clock after the write', () => {
    const tia = new TIA();
    tia.write(REG.COLUP0, 0x0E);
    tia.write(REG.RESP0, 0);            // HBLANK strobe -> player at x3..10
    // Write lands while the beam is about to draw x5: x5 is still the old
    // (empty) graphic, x6 onwards shows the new one.
    renderLineWithStrobe(tia, 5, () => tia.write(REG.GRP0, 0xFF));
    const r = row(tia, 0);
    expect(r[5]).toBe(0x00);
    expect(r[6]).toBe(0x0E);
    expect(r[10]).toBe(0x0E);
  });

  it('a PF1 write reaches the output two clocks after the write', () => {
    const tia = new TIA();
    tia.write(REG.COLUPF, 0x44);
    renderLineWithStrobe(tia, 20, () => tia.write(REG.PF1, 0xFF)); // PF1 covers x16..47
    const r = row(tia, 0);
    expect(r[21]).toBe(0x00);
    expect(r[22]).toBe(0x44);
    expect(r[47]).toBe(0x44);
  });

  it('colour registers still change on the very next clock', () => {
    const tia = new TIA();
    renderLineWithStrobe(tia, 30, () => tia.write(REG.COLUBK, 0x86));
    const r = row(tia, 0);
    expect(r[29]).toBe(0x00);
    expect(r[30]).toBe(0x86);
  });
});

describe('VDELBL', () => {
  it('shows the old ENABL until GRP1 is written (not when ENABL itself is)', () => {
    const tia = new TIA();
    tia.write(REG.COLUPF, 0x0A);
    tia.write(0x27, 1);                 // VDELBL on
    tia.write(REG.RESBL, 0);            // ball at x2
    tia.write(REG.ENABL, 0x02);
    stepN(tia, TOTAL);
    expect(row(tia, 0)[2]).toBe(0x00);  // still the old (disabled) latch
    tia.write(REG.GRP1, 0);             // GRP1 copies ENABL into the old latch
    stepN(tia, TOTAL);
    expect(row(tia, 1)[2]).toBe(0x0A);
  });
});

describe('WSYNC at the line boundary', () => {
  it('does not halt when the storing cycle was the last one of the line', () => {
    const tia = new TIA();
    stepN(tia, TOTAL);                 // beam just wrapped to hClock 0 of line 1
    tia.write(REG.WSYNC, 0);
    expect(tia.wsyncActive).toBe(false);
  });

  it('halts until the next line when written mid-line', () => {
    const tia = new TIA();
    stepN(tia, 3);
    tia.write(REG.WSYNC, 0);
    expect(tia.wsyncActive).toBe(true);
    stepN(tia, TOTAL - 3);
    expect(tia.wsyncActive).toBe(false);
  });
});
