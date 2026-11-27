// TIA - Television Interface Adapter (Atari 2600)
// Based on the prototype implementation with NTSC/PAL support

import { TiaState } from '../types';

// ============================================================================
// PALETTES
// ============================================================================

// NTSC palette - vibrant colors (original working version)
const NTSC_PALETTE: number[] = [
  0x000000, 0x2a2a2a, 0x444444, 0x6e6e6e, 0x8c8c8c, 0xaaaaaa, 0xc8c8c8, 0xeaeaea,
  0x484000, 0x605600, 0x7c7000, 0x9a8b00, 0xb8a700, 0xd8c400, 0xf8e200, 0xffff20,
  0x742c00, 0x903800, 0xae4400, 0xce5000, 0xf05e00, 0xff7418, 0xff8c38, 0xffa45c,
  0x841600, 0xa01c00, 0xc02200, 0xe02800, 0xff3000, 0xff4818, 0xff6238, 0xff7e5c,
  0x7c001c, 0x980024, 0xb6002c, 0xd60034, 0xf8003c, 0xff2854, 0xff4874, 0xff6a94,
  0x68004c, 0x820060, 0x9e0076, 0xbc008c, 0xdc00a4, 0xfc0ab8, 0xff3ad0, 0xff5ee4,
  0x4c0070, 0x62008e, 0x7a00ac, 0x9400ca, 0xb000ea, 0xcc04ff, 0xe23eff, 0xf46eff,
  0x280080, 0x3a009c, 0x4e00b8, 0x6200d6, 0x7800f4, 0x8e16ff, 0xaa48ff, 0xc272ff,
  0x000074, 0x000092, 0x0000b0, 0x0000ce, 0x0000ee, 0x1418ff, 0x4248ff, 0x6e72ff,
  0x001064, 0x001a80, 0x00249e, 0x0030bc, 0x003cdc, 0x124efe, 0x4672ff, 0x7094ff,
  0x002e40, 0x004056, 0x005472, 0x006a8e, 0x0082ac, 0x009ccc, 0x22b4e6, 0x56ccfc,
  0x004010, 0x005416, 0x006a1c, 0x008222, 0x009a28, 0x00b430, 0x2ec84a, 0x5edc74,
  0x003c00, 0x005000, 0x006600, 0x007c00, 0x009400, 0x00ac00, 0x28c220, 0x58d654,
  0x143400, 0x1c4400, 0x265600, 0x306a00, 0x3c7e00, 0x489400, 0x64aa1e, 0x84c042,
  0x302800, 0x403600, 0x524600, 0x665600, 0x7a6800, 0x907a00, 0xae9216, 0xccaa3a,
  0x482000, 0x602c00, 0x783800, 0x924400, 0xae5200, 0xca6000, 0xe67818, 0xff9238
];

// PAL palette - correct PAL colors
const PAL_PALETTE: number[] = [
  // 00-0E (gray)
  0x000000, 0x404040, 0x6c6c6c, 0x909090, 0xb0b0b0, 0xc8c8c8, 0xdcdcdc, 0xf4f4f4,
  // 10-1E (gold/teal)
  0x004444, 0x106464, 0x248484, 0x34a0a0, 0x40b8b8, 0x50d0d0, 0x5ce8e8, 0x68fcfc,
  // 20-2E (blue)
  0x002870, 0x144484, 0x285c98, 0x3c78ac, 0x4c8cbc, 0x5ca0cc, 0x68b4dc, 0x78c8ec,
  // 30-3E (blue)
  0x001884, 0x183498, 0x3050ac, 0x4868c0, 0x5c80d0, 0x7094e0, 0x80a8ec, 0x94bcfc,
  // 40-4E (purple-blue)
  0x000088, 0x20209c, 0x3c3cb0, 0x5858c0, 0x7070d0, 0x8888e0, 0xa0a0ec, 0xb4b4fc,
  // 50-5E (purple)
  0x5c0078, 0x74208c, 0x883ca0, 0x9c58b0, 0xb070c0, 0xc084d0, 0xd09cdc, 0xe0b0ec,
  // 60-6E (red-purple)
  0x780048, 0x902060, 0xa43c78, 0xb8588c, 0xcc70a0, 0xdc84b4, 0xec9cc4, 0xfcb0d4,
  // 70-7E (red)
  0x840014, 0x982030, 0xac3c4c, 0xc05868, 0xd0707c, 0xe08894, 0xeca0a8, 0xfcb4bc,
  // 80-8E (red-orange)
  0x880000, 0x9c201c, 0xb04038, 0xc05c50, 0xd07468, 0xe08c7c, 0xeca490, 0xfcb8a4,
  // 90-9E (orange)
  0x7c1800, 0x90381c, 0xa85438, 0xbc7050, 0xcc8868, 0xdc9c7c, 0xecb490, 0xfcc8a4,
  // A0-AE (orange-brown)
  0x5c2c00, 0x784c1c, 0x906838, 0xac8450, 0xc09c68, 0xd4b47c, 0xe8cc90, 0xfce0a4,
  // B0-BE (yellow-green)
  0x2c3c00, 0x485c1c, 0x647c38, 0x809c50, 0x94b468, 0xacd07c, 0xc0e490, 0xd4fca4,
  // C0-CE (green)
  0x003c00, 0x205c20, 0x407c40, 0x5c9c5c, 0x74b474, 0x8cd08c, 0xa4e4a4, 0xb8fcb8,
  // D0-DE (green-cyan)
  0x003814, 0x1c5c34, 0x387c50, 0x50986c, 0x68b484, 0x7ccc9c, 0x90e4b4, 0xa4fcc8,
  // E0-EE (cyan)
  0x00302c, 0x1c504c, 0x347068, 0x4c8c84, 0x64a89c, 0x78c0b4, 0x88d4cc, 0x9cece0,
  // F0-FE (cyan-blue)
  0x002844, 0x184864, 0x306884, 0x4484a0, 0x589cb8, 0x6cb4d0, 0x7ccce8, 0x8ce0fc
];

// ============================================================================
// CONSTANTS
// ============================================================================

export const TIA_WIDTH = 160;          // Visible color clocks per scanline
export const TIA_HEIGHT = 192;         // Nominal NTSC visible height (default view)

// Raw raster geometry. The core works on the full 228-clock line and produces
// a variable number of visible lines per frame; the buffer is sized to a safe
// upper bound so PAL + overscan never overflows. The renderer clips as needed.
export const MAX_VISIBLE_LINES = 320;

const HBLANK_CLOCKS = 68;              // Horizontal blank color clocks (0..67)
const TOTAL_CLOCKS = 228;              // 68 HBLANK + 160 visible
const NTSC_SCANLINES = 262;
const PAL_SCANLINES = 312;

// Safety ceiling for a single frame (scanlines) before we force a new frame.
// This is ONLY a runaway guard for malformed VSYNC, never the normal duration.
const MAX_FRAME_SCANLINES_NTSC = NTSC_SCANLINES + 40;
const MAX_FRAME_SCANLINES_PAL = PAL_SCANLINES + 40;

// Minimum object position when RESPx/RESMx/RESBL is strobed during HBLANK.
// On real hardware (TIA-1A) the reset does not collapse the object to column 0:
// players settle at column 3, missiles and ball at column 2. Games position
// sprites during HBLANK right after WSYNC (Pitfall does), so clamping to 0 drew
// every such sprite ~3 px left of where the playfield expects it — visible as
// the player falling "before" the pit and clipping into the ground.
const RESP_HBLANK_MIN_PLAYER = 3;
const RESP_HBLANK_MIN_MISSILE = 2;

// Reset latency: color clocks between the RESPx/RESMx/RESBL strobe and the
// object's first output pixel, in this emulator's clock reference (the CPU
// advances the beam through the storing cycle before the write is applied, so
// hClock already sits at the end of that cycle). These are the TIA hardware
// values: players +5 (4-clock start decode + 1 graphics delay), missiles and
// ball +4.
//
// Pitfall! keeps Harry's X in RAM $E1 and positions him with STA RESP0,X /
// STA HMP0,X; with the CPU spending the indexed store's fix-up cycle, the
// sprite lands exactly on that X with the hardware latency of 5. (An earlier
// value of 8 only compensated for the CPU writing one cycle — 3 clocks — early.)
const RESP_PLAYER_DELAY = 5;
const RESP_MISSILE_DELAY = 4;

// Register write latency in color clocks (TIA hardware, as modelled by Stella).
// A write lands after the CPU has clocked the beam through its storing cycle;
// these registers then need N more clocks before the new value reaches the
// video output. Applying them instantly drew the 48-pixel kernels (Activision
// logo, Pitfall! copyright) one pixel early, smearing glyph edges, and moved
// mid-line playfield changes two pixels left. Unlisted registers (colours,
// NUSIZ, CTRLPF, strobes) take effect immediately.
const WRITE_DELAY = new Uint8Array(0x40);
WRITE_DELAY[0x01] = 1;                                   // VBLANK
WRITE_DELAY[0x0B] = WRITE_DELAY[0x0C] = 1;               // REFP0/REFP1
WRITE_DELAY[0x0D] = WRITE_DELAY[0x0E] = WRITE_DELAY[0x0F] = 2; // PF0/PF1/PF2
WRITE_DELAY[0x1B] = WRITE_DELAY[0x1C] = 1;               // GRP0/GRP1 (+ VDEL shuffle)
WRITE_DELAY[0x1D] = WRITE_DELAY[0x1E] = WRITE_DELAY[0x1F] = 1; // ENAM0/ENAM1/ENABL

// Missile center offsets based on player NUSIZ mode (for RESMP)
// Offsets for modes: 0=1copy, 1=2close, 2=2med, 3=3close, 4=2wide, 5=double, 6=3med, 7=quad
const MISSILE_CENTER_OFFSETS = [5, 5, 5, 5, 5, 10, 5, 16];

// ============================================================================
// TIA CLASS
// ============================================================================

export class TIA {
  // Write Registers (directly exposed for debugging)
  public VSYNC = 0;   // 0x00
  public VBLANK = 0;  // 0x01
  public WSYNC = 0;   // 0x02
  public RSYNC = 0;   // 0x03
  public NUSIZ0 = 0;  // 0x04
  public NUSIZ1 = 0;  // 0x05
  public COLUP0 = 0;  // 0x06
  public COLUP1 = 0;  // 0x07

  public COLUPF = 0;  // 0x08
  public COLUBK = 0;  // 0x09
  public CTRLPF = 0;  // 0x0A
  public REFP0 = 0;   // 0x0B
  public REFP1 = 0;   // 0x0C
  public PF0 = 0;     // 0x0D
  public PF1 = 0;     // 0x0E
  public PF2 = 0;     // 0x0F
  // Strobe registers - no need to store, action happens on write
  public AUDC0 = 0;   // 0x15
  public AUDC1 = 0;   // 0x16
  public AUDF0 = 0;   // 0x17
  public AUDF1 = 0;   // 0x18
  public AUDV0 = 0;   // 0x19
  public AUDV1 = 0;   // 0x1A
  public GRP0 = 0;    // 0x1B
  public GRP1 = 0;    // 0x1C
  public ENAM0 = 0;   // 0x1D
  public ENAM1 = 0;   // 0x1E
  public ENABL = 0;   // 0x1F
  public HMP0 = 0;    // 0x20
  public HMP1 = 0;    // 0x21
  public HMM0 = 0;    // 0x22
  public HMM1 = 0;    // 0x23
  public HMBL = 0;    // 0x24
  public VDELP0 = 0;  // 0x25
  public VDELP1 = 0;  // 0x26
  public VDELBL = 0;  // 0x27
  public RESMP0 = 0;  // 0x28
  public RESMP1 = 0;  // 0x29
  // HMOVE, HMCLR, CXCLR are strobes - action happens on write

  // Read Registers (Collision)
  public CXM0P = 0;   // 0x00
  public CXM1P = 0;   // 0x01
  public CXP0FB = 0;  // 0x02
  public CXP1FB = 0;  // 0x03
  public CXM0FB = 0;  // 0x04
  public CXM1FB = 0;  // 0x05
  public CXBLPF = 0;  // 0x06
  public CXPPMM = 0;  // 0x07
  public INPT0 = 0;   // 0x08
  public INPT1 = 0;   // 0x09
  public INPT2 = 0;   // 0x0A
  public INPT3 = 0;   // 0x0B
  public INPT4 = 0x80; // 0x0C - Fire button P0 (bit 7: 1=not pressed)
  public INPT5 = 0x80; // 0x0D - Fire button P1

  // Internal State
  private hClock = 0;
  private scanline = 0;
  // Double-buffered raw raster: one TIA color code (0..254, bit 0 unused) per
  // visible clock. NO palette, NO CRT effects, NO artificial black lines.
  // step() draws into the WORK buffer; on frame completion it is published to
  // the DISPLAY buffer so external readers (the renderer) only ever see a whole,
  // stable frame — no tearing/flicker from reads that race the beam.
  private rawFrame: Uint8Array;      // work buffer (currently being scanned)
  private displayFrame: Uint8Array;  // last completed frame (what readers get)
  // Lazily-built RGB view (0x00RRGGBB) for the Canvas 2D consumer / compat path.
  private rgbCache: Uint32Array;
  private rgbCacheDirty = true;
  // Visible scanline count of the last COMPLETED (published) frame.
  private frameHeight = 0;
  // Scanline where active video began (VBLANK released) in the frame being
  // scanned, and the value published with the last completed frame. Games do
  // not always use the same vertical-blank length — Pitfall! shortens it by one
  // line while jumping on the surface — so the renderer anchors its window to
  // THIS instead of a hardcoded line, otherwise the first picture line is clipped.
  private activeStart = -1;
  private publishedActiveStart = -1;
  private palette: number[] = NTSC_PALETTE;
  private paletteLUT = new Uint32Array(128);
  private isNTSC = true;

  // Optional debug capture of the full 228-clock line (sync/blank aware).
  // Disabled by default to avoid per-clock work during normal execution.
  private debugEnabled = false;
  private debugLine = new Uint8Array(TOTAL_CLOCKS);   // color code per clock (0 in blank)
  private debugFlags = new Uint8Array(TOTAL_CLOCKS);  // bit0 HBLANK, bit1 VBLANK, bit2 VSYNC

  // Audio (simple WebAudio output)
  private audioEnabled = false;
  private audioContext: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private audioFilter: BiquadFilterNode | null = null;
  private audioGraphConnected = false;
  private osc0: OscillatorNode | null = null;
  private osc1: OscillatorNode | null = null;
  private gain0: GainNode | null = null;
  private gain1: GainNode | null = null;

  // HMOVE blanking state - only active for current scanline after HMOVE strobe
  private hmoveBlankEnabled = false;

  // Delayed register writes (see WRITE_DELAY). `clockCount` counts every color
  // clock stepped; a write is applied at the start of the step whose count
  // reaches its due time, i.e. before that clock's pixel is produced.
  private clockCount = 0;
  private pendingWrites: Array<{ due: number; reg: number; value: number }> = [];

  // Object Positions (Screen Coordinates 0-159)
  private posP0 = 0;
  private posP1 = 0;
  private posM0 = 0;
  private posM1 = 0;
  private posBL = 0;

  // Graphics Latches for VDEL
  private grp0Old = 0;
  private grp1Old = 0;
  private enablOld = 0;

  // Frame Ready Flag
  public readyToDraw = false;

  // WSYNC Active Flag (CPU halted until next scanline)
  public wsyncActive = false;

  // Configuration
  public config = {
    format: 'NTSC' as 'NTSC' | 'PAL',
    colorMode: 'COLOR' as 'COLOR' | 'BW',
    difficulty0: 'A' as 'A' | 'B',
    difficulty1: 'A' as 'A' | 'B',
    scanlineLimit: false
  };


  constructor() {
    this.rawFrame = new Uint8Array(TIA_WIDTH * MAX_VISIBLE_LINES);
    this.displayFrame = new Uint8Array(TIA_WIDTH * MAX_VISIBLE_LINES);
    this.rgbCache = new Uint32Array(TIA_WIDTH * MAX_VISIBLE_LINES);
    this.rebuildPaletteLUT();
    this.reset();
  }

  reset() {
    this.hClock = 0;
    this.scanline = 0;
    this.frameHeight = 0;
    this.readyToDraw = false;
    this.hmoveBlankEnabled = false;
    this.pendingWrites.length = 0;
    this.rawFrame.fill(0);
    this.displayFrame.fill(0);
    this.rgbCacheDirty = true;

    // Reset all registers
    this.VSYNC = 0;
    this.VBLANK = 0;
    this.WSYNC = 0;
    this.NUSIZ0 = 0;
    this.NUSIZ1 = 0;
    this.COLUP0 = 0;
    this.COLUP1 = 0;
    this.COLUPF = 0;
    this.COLUBK = 0;
    this.CTRLPF = 0;
    this.REFP0 = 0;
    this.REFP1 = 0;
    this.PF0 = 0;
    this.PF1 = 0;
    this.PF2 = 0;
    this.GRP0 = 0;
    this.GRP1 = 0;
    this.ENAM0 = 0;
    this.ENAM1 = 0;
    this.ENABL = 0;
    this.HMP0 = 0;
    this.HMP1 = 0;
    this.HMM0 = 0;
    this.HMM1 = 0;
    this.HMBL = 0;
    this.VDELP0 = 0;
    this.VDELP1 = 0;
    this.VDELBL = 0;

    // Reset positions
    this.posP0 = 0;
    this.posP1 = 0;
    this.posM0 = 0;
    this.posM1 = 0;
    this.posBL = 0;

    // Reset latches
    this.grp0Old = 0;
    this.grp1Old = 0;
    this.enablOld = 0;

    // Reset collision
    this.clearCollisions();
    this.INPT4 = 0x80;
    this.INPT5 = 0x80;

    // Ensure correct region settings
    this.setRegion(this.isNTSC);
    this.updateAudioFromRegs();
  }

  public setAudioEnabled(enabled: boolean) {
    this.audioEnabled = enabled;
    if (!enabled) {
      this.stopAudio();
      return;
    }

    if (!this.audioContext) {
      this.audioContext = new AudioContext();
    }

    if (this.audioContext.state === 'suspended') {
      void this.audioContext.resume();
    }

    if (!this.masterGain) {
      this.masterGain = this.audioContext.createGain();
      this.masterGain.gain.value = 0.5;
    }

    if (!this.audioFilter) {
      this.audioFilter = this.audioContext.createBiquadFilter();
      this.audioFilter.type = 'lowpass';
      this.audioFilter.frequency.value = 3500;
      this.audioFilter.Q.value = 0.3;
    }

    if (!this.audioGraphConnected) {
      this.masterGain.connect(this.audioFilter);
      this.audioFilter.connect(this.audioContext.destination);
      this.audioGraphConnected = true;
    }

    if (!this.osc0 || !this.gain0) {
      this.osc0 = this.audioContext.createOscillator();
      this.gain0 = this.audioContext.createGain();
      this.gain0.gain.value = 0;
      this.osc0.connect(this.gain0);
      this.gain0.connect(this.masterGain);
      this.osc0.start();
    }

    if (!this.osc1 || !this.gain1) {
      this.osc1 = this.audioContext.createOscillator();
      this.gain1 = this.audioContext.createGain();
      this.gain1.gain.value = 0;
      this.osc1.connect(this.gain1);
      this.gain1.connect(this.masterGain);
      this.osc1.start();
    }

    this.updateAudioFromRegs();
  }

  private stopAudio() {
    if (this.osc0) {
      this.osc0.stop();
      this.osc0.disconnect();
      this.osc0 = null;
    }
    if (this.osc1) {
      this.osc1.stop();
      this.osc1.disconnect();
      this.osc1 = null;
    }
    if (this.gain0) {
      this.gain0.disconnect();
      this.gain0 = null;
    }
    if (this.gain1) {
      this.gain1.disconnect();
      this.gain1 = null;
    }
    if (this.masterGain) {
      this.masterGain.disconnect();
      this.masterGain.gain.value = 0.18;
    }
    if (this.audioFilter) {
      this.audioFilter.disconnect();
      this.audioFilter = null;
    }
    this.audioGraphConnected = false;
  }

  // TIA audio control modes - maps AUDC to oscillator type
  // Mode 0: Silent, 1: 4-bit poly, 2: div15->4bit, 3: 5bit->4bit poly
  // Mode 4-5: div2 pure tone, 6-7: div31 pure, 8-9: 9-bit poly
  // Mode 12-15: div6 pure tone
  // We approximate with standard waveforms
  private getWaveform(): OscillatorType {
    // All modes use square wave for authentic Atari metallic sound
    return 'square';
  }

  // Get the frequency divisor based on AUDC mode (real TIA behavior)
  private getFrequencyDivisor(audc: number): number {
    const mode = audc & 0x0F;
    // Real TIA divisors - these create the characteristic low frequencies
    switch (mode) {
      case 0: return 1;     // Silent (muted by volume check)
      case 1: return 15;    // 4-bit poly (div15)
      case 2: return 465;   // div15 -> 4-bit poly (15*31)
      case 3: return 465;   // 5-bit->4-bit poly
      case 4: return 2;     // div2 pure tone
      case 5: return 2;     // div2 pure tone
      case 6: return 31;    // div31 pure tone
      case 7: return 31;    // div31 pure tone
      case 8: return 511;   // 9-bit poly
      case 9: return 511;   // 9-bit poly
      case 10: return 31;   // div31
      case 11: return 31;   // div31
      case 12: return 6;    // div6 pure tone
      case 13: return 6;    // div6 pure tone
      case 14: return 93;   // div6 -> div31 (6*31/2)
      case 15: return 93;   // div6 -> div31
      default: return 2;
    }
  }

  private updateAudioFromRegs() {
    if (!this.audioEnabled || !this.audioContext || !this.osc0 || !this.osc1 || !this.gain0 || !this.gain1 || !this.masterGain) {
      return;
    }

    const ctxTime = this.audioContext.currentTime;
    const vol0 = this.AUDV0 & 0x0F;
    const vol1 = this.AUDV1 & 0x0F;
    const audc0 = this.AUDC0 & 0x0F;
    const audc1 = this.AUDC1 & 0x0F;

    // Mute if both volumes are zero OR if control mode is 0 (silent)
    const ch0Silent = vol0 === 0 || audc0 === 0;
    const ch1Silent = vol1 === 0 || audc1 === 0;

    if (ch0Silent && ch1Silent) {
      this.gain0.gain.setTargetAtTime(0, ctxTime, 0.01);
      this.gain1.gain.setTargetAtTime(0, ctxTime, 0.01);
      this.masterGain.gain.setTargetAtTime(0, ctxTime, 0.01);
      return;
    }

    // TIA clock is ~31kHz, frequency divider formula
    const baseClock = this.isNTSC ? 31400 : 31200;

    // Frequency calculation using mode-specific divisors (authentic TIA behavior)
    const div0 = this.getFrequencyDivisor(audc0);
    const div1 = this.getFrequencyDivisor(audc1);
    const freq0 = ch0Silent ? 0 : baseClock / ((this.AUDF0 + 1) * div0);
    const freq1 = ch1Silent ? 0 : baseClock / ((this.AUDF1 + 1) * div1);

    this.osc0.type = this.getWaveform();
    this.osc1.type = this.getWaveform();

    // Use setTargetAtTime for smoother transitions (avoids clicks)
    this.osc0.frequency.setTargetAtTime(Math.max(20, freq0), ctxTime, 0.005);
    this.osc1.frequency.setTargetAtTime(Math.max(20, freq1), ctxTime, 0.005);

    // INCREASED GAIN for louder audio
    this.masterGain.gain.setTargetAtTime(0.4, ctxTime, 0.005);
    this.gain0.gain.setTargetAtTime(ch0Silent ? 0 : (vol0 / 15) * 0.3, ctxTime, 0.005);
    this.gain1.gain.setTargetAtTime(ch1Silent ? 0 : (vol1 / 15) * 0.3, ctxTime, 0.005);
  }

  setRegion(ntsc: boolean) {
    this.isNTSC = ntsc;
    this.palette = ntsc ? NTSC_PALETTE : PAL_PALETTE;
    this.rebuildPaletteLUT();
    this.rgbCacheDirty = true;
    this.updateAudioFromRegs();
  }

  // Build the 128-entry RGB lookup table (TIA color code >> 1 -> 0x00RRGGBB).
  // Keeping the palette as a LUT lets the renderer store raw color codes and
  // resolve RGB either on the GPU (WebGL2) or here (Canvas 2D fallback).
  private rebuildPaletteLUT() {
    for (let i = 0; i < 128; i++) {
      this.paletteLUT[i] = this.palette[i] & 0xFFFFFF;
    }
  }

  // Enable/disable full 228-clock debug capture of the current line.
  public setDebugCapture(enabled: boolean) {
    this.debugEnabled = enabled;
  }

  setFireButton(player: 0 | 1, pressed: boolean) {
    if (player === 0) {
      this.INPT4 = pressed ? 0x00 : 0x80;
    } else {
      this.INPT5 = pressed ? 0x00 : 0x80;
    }
  }

  setConfig(config: Partial<typeof this.config>) {
    if (config.format !== undefined) {
      this.config.format = config.format;
      this.setRegion(config.format === 'NTSC');
    }
    if (config.colorMode !== undefined) this.config.colorMode = config.colorMode;
    if (config.difficulty0 !== undefined) this.config.difficulty0 = config.difficulty0;
    if (config.difficulty1 !== undefined) this.config.difficulty1 = config.difficulty1;
    if (config.scanlineLimit !== undefined) this.config.scanlineLimit = config.scanlineLimit;
  }

  // --- Raw raster accessors (preferred for the decoupled renderer) ---

  // Raw TIA color codes of the last COMPLETED frame (double-buffered), row-major,
  // one byte per visible clock. No palette, no CRT effects, no artificial black.
  getRawFrameBuffer(): Uint8Array {
    return this.displayFrame;
  }

  // Work buffer currently being scanned (line-by-line). Intended for tests and
  // the debug view; the renderer must use getRawFrameBuffer() (double-buffered).
  getWorkFrameBuffer(): Uint8Array {
    return this.rawFrame;
  }

  getFrameWidth(): number {
    return TIA_WIDTH;
  }

  // Number of visible scanlines the current frame produced (variable per frame).
  getFrameHeight(): number {
    return this.frameHeight;
  }

  // 128-entry RGB palette LUT (0x00RRGGBB) for the active TV standard.
  getPaletteRGB(): Uint32Array {
    return this.paletteLUT;
  }

  // Debug snapshot of the last fully-scanned 228-clock line.
  getDebugLine(): { color: Uint8Array; flags: Uint8Array } {
    return { color: this.debugLine, flags: this.debugFlags };
  }

  // --- RGB compat path (Canvas 2D consumer) ---

  private syncRgbCache() {
    if (!this.rgbCacheDirty) return;
    const lut = this.paletteLUT;
    const count = TIA_WIDTH * Math.max(1, this.frameHeight);
    for (let i = 0; i < count; i++) {
      this.rgbCache[i] = lut[(this.displayFrame[i] >> 1) & 0x7F];
    }
    this.rgbCacheDirty = false;
  }

  getFrameBuffer(): Uint32Array {
    this.syncRgbCache();
    return this.rgbCache;
  }

  // ============================================================================
  // READ REGISTER
  // ============================================================================

  read(addr: number): number {
    const reg = addr & 0x0F;
    switch (reg) {
      case 0x00: return this.CXM0P;
      case 0x01: return this.CXM1P;
      case 0x02: return this.CXP0FB;
      case 0x03: return this.CXP1FB;
      case 0x04: return this.CXM0FB;
      case 0x05: return this.CXM1FB;
      case 0x06: return this.CXBLPF;
      case 0x07: return this.CXPPMM;
      case 0x08: return this.INPT0;
      case 0x09: return this.INPT1;
      case 0x0A: return this.INPT2;
      case 0x0B: return this.INPT3;
      case 0x0C: return this.INPT4;
      case 0x0D: return this.INPT5;
      default: return 0;
    }
  }

  // ============================================================================
  // WRITE REGISTER
  // ============================================================================

  // Register writes are applied at the current color clock: the CPU has already
  // advanced the beam to this access's exact position via the per-cycle hook.
  write(addr: number, value: number) {
    const reg = addr & 0x3F;
    // HMOVE strobed during HBLANK enables the 8-pixel left-edge blank.
    if (reg === 0x2A && this.hClock < HBLANK_CLOCKS) {
      this.hmoveBlankEnabled = true;
    }
    const delay = WRITE_DELAY[reg];
    if (delay > 0) {
      this.pendingWrites.push({ due: this.clockCount + delay, reg, value });
      return;
    }
    this.applyWrite(addr, value);
  }

  // Apply a register write right away, bypassing the hardware latency. For the
  // UI register editor, which pokes the TIA while the beam may be stopped.
  writeImmediate(addr: number, value: number) {
    this.applyWrite(addr, value);
  }

  private applyDueWrites() {
    const q = this.pendingWrites;
    let i = 0;
    while (i < q.length) {
      const w = q[i];
      if (w.due <= this.clockCount) {
        q.splice(i, 1);
        this.applyWrite(w.reg, w.value);
      } else {
        i++;
      }
    }
  }

  private applyWrite(addr: number, value: number) {
    const reg = addr & 0x3F;

    // Calculate position for strobes (RESP0, RESP1, RESM0, RESM1, RESBL)
    //
    // TIA timing: The strobe sets the horizontal position based on when
    // it occurs relative to the electron beam position.
    //
    // - 68 = HBLANK clocks (invisible area, clocks 0-67)
    // - Players have a 5 color clock delay, missiles/ball have 4 clock delay
    //
    // The position calculation depends on when the strobe occurs:
    // - During HBLANK: position is clamped to a minimum visible position
    // - During visible area: position = (hClock - 68 + delay)
    //
    // CRITICAL: hClock ranges from 0-227 (228 total clocks per scanline)
    // Visible area: hClock 68-227 maps to screen pixels 0-159

    // Helper to calculate strobe position for players (5 clock delay)
    // Use hClock (not effectiveClock) to determine HBLANK vs visible
    // This is because hClock represents the actual beam position when CPU writes
    // The CPU has already advanced the beam to this write's exact color clock
    // (per-cycle hook), so the strobe position derives directly from hClock.
    // Player reset latency is 5 color clocks; missile/ball latency is 4.
    const calcPlayerPos = (): number => {
      if (this.hClock < HBLANK_CLOCKS) {
        // Strobe during HBLANK: the counter does NOT collapse to column 0 —
        // it settles at the hardware minimum reset position (see constants).
        let pos = this.hClock - HBLANK_CLOCKS + RESP_PLAYER_DELAY;
        if (pos < RESP_HBLANK_MIN_PLAYER) pos = RESP_HBLANK_MIN_PLAYER;
        return pos;
      }
      let pos = this.hClock - HBLANK_CLOCKS + RESP_PLAYER_DELAY;
      if (pos >= 160) pos -= 160;
      return pos;
    };

    const calcMissilePos = (): number => {
      if (this.hClock < HBLANK_CLOCKS) {
        let pos = this.hClock - HBLANK_CLOCKS + RESP_MISSILE_DELAY;
        if (pos < RESP_HBLANK_MIN_MISSILE) pos = RESP_HBLANK_MIN_MISSILE;
        return pos;
      }
      let pos = this.hClock - HBLANK_CLOCKS + RESP_MISSILE_DELAY;
      if (pos >= 160) pos -= 160;
      return pos;
    };

    // eslint-disable-next-line sonarjs/max-switch-cases
    switch (reg) {
      case 0x00: // VSYNC
        // VSYNC bit D1: When set (1), signals start of vertical sync
        // When cleared (0), ends vertical sync
        if ((value & 0x02) && !(this.VSYNC & 0x02)) {
          // Rising edge: VSYNC turned on - the frame just scanned is complete.
          this.publishFrame();
        } else if (!(value & 0x02) && (this.VSYNC & 0x02)) {
          // Falling edge: VSYNC turned off - start a new frame.
          this.beginFrame();
        }
        this.VSYNC = value;
        break;

      case 0x01: // VBLANK
        this.VBLANK = value;
        break;
      case 0x02: this.WSYNC = 1; this.wsyncActive = true; break;
      case 0x03: this.RSYNC = value; this.hClock = 0; break;
      case 0x04: this.NUSIZ0 = value; break;
      case 0x05: this.NUSIZ1 = value; break;
      case 0x06: this.COLUP0 = value; break;
      case 0x07: this.COLUP1 = value; break;
      case 0x08: this.COLUPF = value; break;
      case 0x09: this.COLUBK = value; break;
      case 0x0A: this.CTRLPF = value; break;
      case 0x0B: this.REFP0 = value; break;
      case 0x0C: this.REFP1 = value; break;
      case 0x0D: this.PF0 = value; break;
      case 0x0E: this.PF1 = value; break;
      case 0x0F: this.PF2 = value; break;

      // Strobes - set position based on current beam position
      // Players and missiles have different reset delays
      case 0x10: this.posP0 = calcPlayerPos(); break;
      case 0x11: this.posP1 = calcPlayerPos(); break;
      case 0x12: this.posM0 = calcMissilePos(); break;
      case 0x13: this.posM1 = calcMissilePos(); break;
      case 0x14: this.posBL = calcMissilePos(); break;

      case 0x15: this.AUDC0 = value; break;
      case 0x16: this.AUDC1 = value; break;
      case 0x17: this.AUDF0 = value; break;
      case 0x18: this.AUDF1 = value; break;
      case 0x19: this.AUDV0 = value; break;
      case 0x1A: this.AUDV1 = value; break;

      // Player graphics (with cross-update for VDEL)
      //
      // VDEL (Vertical Delay) mechanism for 6-digit score display:
      // - Writing to GRP0: latches current GRP1 into grp1Old
      // - Writing to GRP1: latches current GRP0 into grp0Old
      //
      // This cross-update allows games to display 6 digits using only 2 player sprites
      // by carefully timing writes to GRP0 and GRP1.
      case 0x1B: // GRP0
        this.grp1Old = this.GRP1;  // Cross-latch: GRP1 -> grp1Old
        this.GRP0 = value;
        break;
      case 0x1C: // GRP1
        this.grp0Old = this.GRP0;  // Cross-latch: GRP0 -> grp0Old
        this.enablOld = this.ENABL; // VDELBL: the ball's old latch also updates on GRP1
        this.GRP1 = value;
        break;

      case 0x1D: this.ENAM0 = value; break;
      case 0x1E: this.ENAM1 = value; break;
      case 0x1F: this.ENABL = value; break;
      case 0x20: this.HMP0 = value; break;
      case 0x21: this.HMP1 = value; break;
      case 0x22: this.HMM0 = value; break;
      case 0x23: this.HMM1 = value; break;
      case 0x24: this.HMBL = value; break;
      case 0x25: this.VDELP0 = value; break;
      case 0x26: this.VDELP1 = value; break;
      case 0x27: this.VDELBL = value; break;
      case 0x28: // RESMP0 - reset missile 0 to center of player 0
        this.RESMP0 = value;
        if (value & 2) {
          // Missile center offsets based on player NUSIZ mode
          // [0]=5, [1]=5, [2]=5, [3]=5, [4]=5, [5]=10, [6]=5, [7]=18
          const offset = MISSILE_CENTER_OFFSETS[this.NUSIZ0 & 0x07];
          this.posM0 = (this.posP0 + offset) % 160;
        }
        break;
      case 0x29: // RESMP1 - reset missile 1 to center of player 1
        this.RESMP1 = value;
        if (value & 2) {
          const offset = MISSILE_CENTER_OFFSETS[this.NUSIZ1 & 0x07];
          this.posM1 = (this.posP1 + offset) % 160;
        }
        break;

      case 0x2A: // HMOVE - apply horizontal motion
        this.applyHMOVE();
        break;

      case 0x2B: // HMCLR - clear horizontal motion registers
        this.HMP0 = this.HMP1 = this.HMM0 = this.HMM1 = this.HMBL = 0;
        break;

      case 0x2C: // CXCLR - clear collision registers
        this.clearCollisions();
        break;
    }

    if (reg >= 0x15 && reg <= 0x1A) {
      this.updateAudioFromRegs();
    }
  }

  // ============================================================================
  // HMOVE - Apply Horizontal Motion
  // ============================================================================

  private applyHMOVE() {
    const move = (val: number): number => {
      let shift = (val >> 4) & 0x0F;
      if (shift >= 8) shift -= 16;
      return -shift;
    };

    this.posP0 = (this.posP0 + move(this.HMP0) + 160) % 160;
    this.posP1 = (this.posP1 + move(this.HMP1) + 160) % 160;
    this.posM0 = (this.posM0 + move(this.HMM0) + 160) % 160;
    this.posM1 = (this.posM1 + move(this.HMM1) + 160) % 160;
    this.posBL = (this.posBL + move(this.HMBL) + 160) % 160;
  }

  // ============================================================================
  // CLEAR COLLISIONS
  // ============================================================================

  private clearCollisions() {
    this.CXM0P = 0;
    this.CXM1P = 0;
    this.CXP0FB = 0;
    this.CXP1FB = 0;
    this.CXM0FB = 0;
    this.CXM1FB = 0;
    this.CXBLPF = 0;
    this.CXPPMM = 0;
  }

  // Publish the completed work frame to the display buffer (double buffering).
  // External readers only ever see whole frames, eliminating tearing/flicker.
  private publishFrame() {
    const lines = Math.min(this.scanline, MAX_VISIBLE_LINES);
    this.frameHeight = lines;
    this.displayFrame.set(this.rawFrame.subarray(0, TIA_WIDTH * lines));
    // Blank the tail so a shorter frame never exposes rows left over from a
    // previous, taller one (the renderer may present a locked line count).
    this.displayFrame.fill(0, TIA_WIDTH * lines);
    this.publishedActiveStart = this.activeStart;
    this.rgbCacheDirty = true;
    this.readyToDraw = true;
  }

  // Scanline where active video began in the last published frame, or -1 if the
  // frame never left vertical blank. The renderer uses it to anchor its window.
  getActiveStartLine(): number {
    return this.publishedActiveStart;
  }

  // Start a fresh frame. Rows are indexed by the ABSOLUTE scanline since VSYNC,
  // so the vertical timebase never depends on what the software draws.
  private beginFrame() {
    this.scanline = 0;
    this.activeStart = -1;
    this.rawFrame.fill(0);
  }

  // A clock lands in the raster whenever the beam is past HBLANK and the current
  // scanline still fits the buffer. VBLANK does NOT exclude the row: a blanked
  // line still occupies its vertical slot (written black), exactly as a TV
  // positions lines by elapsed time since VSYNC. Skipping blanked lines instead
  // shifts the whole picture up whenever a game blanks one extra line — that is
  // what made Pitfall!'s scenery lose a line while jumping.
  private isRasterClock(): boolean {
    return this.hClock >= HBLANK_CLOCKS && this.hClock < TOTAL_CLOCKS &&
      this.scanline < MAX_VISIBLE_LINES;
  }

  private advanceBeamClock() {
    this.hClock++;

    if (this.hClock >= TOTAL_CLOCKS) {
      this.hClock = 0;
      this.scanline++;
      this.WSYNC = 0;
      this.wsyncActive = false;
      this.hmoveBlankEnabled = false;

      // Runaway guard only: force a frame boundary if VSYNC never arrived.
      const maxFrame = this.isNTSC ? MAX_FRAME_SCANLINES_NTSC : MAX_FRAME_SCANLINES_PAL;
      if (this.scanline >= maxFrame) {
        this.publishFrame();
        this.beginFrame();
      }
    }
  }

  // ============================================================================
  // CLOCK STEP - Called once per color clock (3.58 MHz)
  // Returns true if CPU can continue, false if WSYNC is active.
  // Phase order per clock: apply visible pixel at current beam -> advance beam.
  // ============================================================================

  step(): boolean {
    if (this.pendingWrites.length > 0) this.applyDueWrites();
    this.clockCount++;
    const vblankActive = (this.VBLANK & 0x02) !== 0;

    // Remember where active video starts (first non-blanked line of the frame).
    if (!vblankActive && this.activeStart < 0 && this.scanline > 0) {
      this.activeStart = this.scanline;
    }

    if (this.isRasterClock()) {
      // Blanked lines still consume their row; they are simply written black.
      this.rawFrame[this.scanline * TIA_WIDTH + (this.hClock - HBLANK_CLOCKS)] =
        vblankActive ? 0 : this.computeColorCode(this.hClock - HBLANK_CLOCKS);
      this.rgbCacheDirty = true;
    }

    if (this.debugEnabled) {
      this.captureDebugClock(vblankActive);
    }

    this.advanceBeamClock();
    return this.WSYNC === 0;
  }

  // Record the current color clock into the debug line (color code + flags).
  private captureDebugClock(vblankActive: boolean) {
    const c = this.hClock;
    const hblank = c < HBLANK_CLOCKS;
    let flags = 0;
    if (hblank) flags |= 0x01;
    if (vblankActive) flags |= 0x02;
    if (this.VSYNC & 0x02) flags |= 0x04;
    this.debugFlags[c] = flags;
    this.debugLine[c] = (!hblank && !vblankActive)
      ? this.computeColorCode(c - HBLANK_CLOCKS)
      : 0;
  }

  // Clock multiple color clocks (3 color clocks = 1 CPU cycle)
  clock(cpuCycles: number) {
    for (let i = 0; i < cpuCycles * 3; i++) {
      this.step();
    }
  }

  // ============================================================================
  // GET PLAYER BIT - Check if player sprite is visible at given X position
  // ============================================================================

  // eslint-disable-next-line sonarjs/cognitive-complexity
  private getPlayerBit(x: number, pos: number, grp: number, nusiz: number, refp: number): number {
    const mode = nusiz & 0x07;
    let size = 1;
    if (mode === 5) {
      size = 2;
    } else if (mode === 7) {
      size = 4;
    }

    // Calculate distance from player position
    // Using simple subtraction - if x < pos, sprite is not visible at this x
    let dist = x - pos;

    // Handle wraparound: if pos is near end of line (153+), the sprite doesn't wrap to start
    // This prevents sprites from appearing on the left when they're actually on the right
    if (dist < 0) {
      // Check if this could be a wrapped copy based on NUSIZ mode
      dist += 160;
      // Only allow wraparound for actual copy positions, not the main sprite
      if (dist >= 80) return 0; // No wraparound for positions > 80 pixels away
    }

    let matched = false;

    // Check each copy based on NUSIZ mode
    if (mode === 0 || mode === 5 || mode === 7) {
      // Single copy (normal, double, or quad size)
      if (dist >= 0 && dist < 8 * size) matched = true;
    } else if (mode === 1) {
      // 2 close copies
      if (dist >= 0 && dist < 8 * size) matched = true;
      else if (dist >= 16 && dist < 16 + 8 * size) { dist -= 16; matched = true; }
    } else if (mode === 2) {
      // 2 medium copies
      if (dist >= 0 && dist < 8 * size) matched = true;
      else if (dist >= 32 && dist < 32 + 8 * size) { dist -= 32; matched = true; }
    } else if (mode === 3) {
      // 3 close copies
      if (dist >= 0 && dist < 8 * size) matched = true;
      else if (dist >= 16 && dist < 16 + 8 * size) { dist -= 16; matched = true; }
      else if (dist >= 32 && dist < 32 + 8 * size) { dist -= 32; matched = true; }
    } else if (mode === 4) {
      // 2 wide copies
      if (dist >= 0 && dist < 8 * size) matched = true;
      else if (dist >= 64 && dist < 64 + 8 * size) { dist -= 64; matched = true; }
    } else if (mode === 6) {
      // 3 medium copies
      if (dist >= 0 && dist < 8 * size) matched = true;
      else if (dist >= 32 && dist < 32 + 8 * size) { dist -= 32; matched = true; }
      else if (dist >= 64 && dist < 64 + 8 * size) { dist -= 64; matched = true; }
    }

    if (matched) {
      const bitIndexRaw = Math.floor(dist / size);
      const bitIndex = (refp & 8) ? bitIndexRaw : (7 - bitIndexRaw);
      if (bitIndex >= 0 && bitIndex <= 7) return (grp >> bitIndex) & 1;
    }
    return 0;
  }

  // ============================================================================
  // GET MISSILE BIT - Check if missile is visible at given X position
  // Missiles follow same copy pattern as players (NUSIZ bits 0-2)
  // ============================================================================

  // eslint-disable-next-line sonarjs/cognitive-complexity
  private getMissileBit(x: number, pos: number, nusiz: number): number {
    // Missiles follow the same copy pattern as players (NUSIZ bits 0-2)
    // Missile width is controlled by NUSIZ bits 4-5
    const mode = nusiz & 0x07;
    const size = 1 << ((nusiz >> 4) & 3);  // 1, 2, 4, or 8 pixels wide

    // Calculate distance without wraparound issues
    let dist = x - pos;
    if (dist < 0) {
      dist += 160;
      // Prevent wraparound for positions far away
      if (dist >= 80) return 0;
    }

    // Check each copy position based on NUSIZ mode (same as player)
    if (mode === 0 || mode === 5 || mode === 7) {
      // Single copy
      if (dist >= 0 && dist < size) return 1;
    } else if (mode === 1) {
      // 2 close copies (16 pixels apart)
      if (dist >= 0 && dist < size) return 1;
      if (dist >= 16 && dist < 16 + size) return 1;
    } else if (mode === 2) {
      // 2 medium copies (32 pixels apart)
      if (dist >= 0 && dist < size) return 1;
      if (dist >= 32 && dist < 32 + size) return 1;
    } else if (mode === 3) {
      // 3 close copies (16 pixels apart)
      if (dist >= 0 && dist < size) return 1;
      if (dist >= 16 && dist < 16 + size) return 1;
      if (dist >= 32 && dist < 32 + size) return 1;
    } else if (mode === 4) {
      // 2 wide copies (64 pixels apart)
      if (dist >= 0 && dist < size) return 1;
      if (dist >= 64 && dist < 64 + size) return 1;
    } else if (mode === 6) {
      // 3 medium copies (32 pixels apart)
      if (dist >= 0 && dist < size) return 1;
      if (dist >= 32 && dist < 32 + size) return 1;
      if (dist >= 64 && dist < 64 + size) return 1;
    }
    return 0;
  }

  // ============================================================================
  // RENDER PIXEL
  // ============================================================================

  // Compute the TIA color code output at visible column x (0..159).
  // Updates collision latches from raw overlaps; applies priority/score mode
  // only to pick the displayed color; returns 0 (black) during HMOVE blank.
  // eslint-disable-next-line sonarjs/cognitive-complexity
  private computeColorCode(x: number): number {
    // --- 1. PLAYFIELD ---
    // Playfield uses screen X coordinate directly (no offset)
    // Each playfield "pixel" is 4 color clocks wide = 4 screen pixels
    // Total: 40 PF pixels across 160 screen pixels (20 per half)
    let pfBit = 0;

    if (x < 80) {
      // Left half
      const xHalf = Math.floor(x / 4);
      if (xHalf < 4) {
        pfBit = (this.PF0 >> (4 + xHalf)) & 1;
      } else if (xHalf < 12) {
        pfBit = (this.PF1 >> (7 - (xHalf - 4))) & 1;
      } else {
        pfBit = (this.PF2 >> (xHalf - 12)) & 1;
      }
    } else {
      // Right half
      const xHalf = Math.floor((x - 80) / 4);
      if (this.CTRLPF & 1) {
        // Reflected: PF2 reversed, PF1 reversed, PF0 reversed
        if (xHalf < 8) {
          pfBit = (this.PF2 >> (7 - xHalf)) & 1;
        } else if (xHalf < 16) {
          pfBit = (this.PF1 >> (xHalf - 8)) & 1;
        } else {
          pfBit = (this.PF0 >> (7 - (xHalf - 16))) & 1;
        }
      } else if (xHalf < 4) {
        // Non-reflected: same as left half
        pfBit = (this.PF0 >> (4 + xHalf)) & 1;
      } else if (xHalf < 12) {
        pfBit = (this.PF1 >> (7 - (xHalf - 4))) & 1;
      } else {
        pfBit = (this.PF2 >> (xHalf - 12)) & 1;
      }
    }

    // Playfield color
    // Score mode (CTRLPF bit 1): left half uses COLUP0, right half uses COLUP1
    let pfColor: number;
    if (this.CTRLPF & 2) {
      pfColor = (x < 80) ? this.COLUP0 : this.COLUP1;
    } else {
      pfColor = this.COLUPF;
    }
    const bkColor = this.COLUBK;

    // --- 2. PLAYERS ---
    const graphicP0 = (this.VDELP0 & 1) ? this.grp0Old : this.GRP0;
    const p0Bit = this.getPlayerBit(x, this.posP0, graphicP0, this.NUSIZ0, this.REFP0);

    const graphicP1 = (this.VDELP1 & 1) ? this.grp1Old : this.GRP1;
    const p1Bit = this.getPlayerBit(x, this.posP1, graphicP1, this.NUSIZ1, this.REFP1);

    // --- 3. MISSILES ---
    // Missiles follow same copy pattern as players (NUSIZ bits 0-2)
    // Missile size is controlled by NUSIZ bits 4-5
    const m0Bit = (this.ENAM0 & 2) ? this.getMissileBit(x, this.posM0, this.NUSIZ0) : 0;
    const m1Bit = (this.ENAM1 & 2) ? this.getMissileBit(x, this.posM1, this.NUSIZ1) : 0;

    // --- 4. BALL (with VDELBL support) ---
    // Simple implementation matching working prototype (no delay)
    let blBit = 0;
    const enablToUse = (this.VDELBL & 1) ? this.enablOld : this.ENABL;
    if (enablToUse & 2) {
      let distBL = x - this.posBL;
      if (distBL < 0) {
        distBL += 160;
        if (distBL >= 80) distBL = -1; // Prevent wraparound
      }
      const sizeBL = 1 << ((this.CTRLPF >> 4) & 3);
      if (distBL >= 0 && distBL < sizeBL) blBit = 1;
    }

    // --- 5. COLLISION DETECTION ---
    if (m0Bit && p1Bit) this.CXM0P |= 0x80;
    if (m0Bit && p0Bit) this.CXM0P |= 0x40;
    if (m1Bit && p0Bit) this.CXM1P |= 0x80;
    if (m1Bit && p1Bit) this.CXM1P |= 0x40;
    if (p0Bit && pfBit) this.CXP0FB |= 0x80;
    if (p0Bit && blBit) this.CXP0FB |= 0x40;
    if (p1Bit && pfBit) this.CXP1FB |= 0x80;
    if (p1Bit && blBit) this.CXP1FB |= 0x40;
    if (m0Bit && pfBit) this.CXM0FB |= 0x80;
    if (m0Bit && blBit) this.CXM0FB |= 0x40;
    if (m1Bit && pfBit) this.CXM1FB |= 0x80;
    if (m1Bit && blBit) this.CXM1FB |= 0x40;
    if (blBit && pfBit) this.CXBLPF |= 0x80;
    if (p0Bit && p1Bit) this.CXPPMM |= 0x80;
    if (m0Bit && m1Bit) this.CXPPMM |= 0x40;

    // --- 6. HMOVE BLANK (display only; collisions above already latched) ---
    if (this.hmoveBlankEnabled && x < 8) {
      return 0;
    }

    // --- 7. PRIORITY & FINAL COLOR ---
    let pixelColor = bkColor;
    const priority = (this.CTRLPF & 4) !== 0;

    if (priority) {
      // PF/BL have priority over players
      if (pfBit) pixelColor = pfColor;
      else if (blBit) pixelColor = this.COLUPF;
      else if (p0Bit || m0Bit) pixelColor = this.COLUP0;
      else if (p1Bit || m1Bit) pixelColor = this.COLUP1;
    } else if (p0Bit || m0Bit) {
      pixelColor = this.COLUP0;
    } else if (p1Bit || m1Bit) {
      pixelColor = this.COLUP1;
    } else if (pfBit) {
      pixelColor = pfColor;
    } else if (blBit) {
      pixelColor = this.COLUPF;
    }

    // Return the raw TIA color code (0..254, bit 0 unused). No palette here.
    return pixelColor & 0xFE;
  }

  // ============================================================================
  // GET STATE - For debugging/visualization
  // ============================================================================

  getState(): TiaState {
    return {
      regs: [
        this.VSYNC, this.VBLANK, this.WSYNC, this.RSYNC,
        this.NUSIZ0, this.NUSIZ1, this.COLUP0, this.COLUP1,
        this.COLUPF, this.COLUBK, this.CTRLPF, this.REFP0,
        this.REFP1, this.PF0, this.PF1, this.PF2
      ],
      // frameBuffer in TiaState is legacy and unused by the renderer, which now
      // reads the raw raster directly. Kept empty to avoid a per-sync copy.
      frameBuffer: [],
      currentScanline: this.scanline,
      currentCol: this.hClock,
      vsync: (this.VSYNC & 0x02) !== 0,
      vblank: (this.VBLANK & 0x02) !== 0,
      config: { ...this.config }
    };
  }

  // RGB view of the raw raster (0x00RRGGBB), rebuilt lazily. Used by the
  // Canvas 2D fallback path; the WebGL2 renderer prefers getRawFrameBuffer().
  getFrameBufferDirect(): Uint32Array {
    this.syncRgbCache();
    return this.rgbCache;
  }

  // Lightweight state without framebuffer copy
  getLightweightState() {
    return {
      scanline: this.scanline,
      currentScanline: this.scanline,
      currentCol: this.hClock,
      vsync: (this.VSYNC & 0x02) !== 0,
      vblank: (this.VBLANK & 0x02) !== 0,
      readyToDraw: this.readyToDraw
    };
  }
}
