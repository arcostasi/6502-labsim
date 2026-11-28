
import { ComputerState, TiaState, CrtcState } from '../types';
import { CPU6502 } from './cpu6502';
import { TIA } from './tia';
import { VIA6522 } from './via';
import { RIOT } from './riot';
import { ACIA6551 } from './acia';
import { CRTC6845 } from './crtc6845';
import { Bus } from './bus';
import { share } from './structuralShare';

export class Computer {
  private readonly cpu: CPU6502;
  private readonly tia: TIA;
  private readonly via: VIA6522;
  private readonly riot: RIOT;
  private readonly acia: ACIA6551;
  private readonly crtc: CRTC6845;
  private readonly bus: Bus;

  private cycles = 0;

  // Breakpoints (PC values) checked by run(); empty = no per-instruction cost.
  private breakpoints = new Set<number>();

  // Bound once: attached to the CPU only in Atari 2600 mode.
  private readonly atariHook = (cpuCycles: number) => this.tickAtariPeripherals(cpuCycles);

  constructor() {
    this.tia = new TIA();
    this.via = new VIA6522();
    this.riot = new RIOT();
    this.acia = new ACIA6551();
    this.crtc = new CRTC6845();
    this.bus = new Bus(this.tia, this.via, this.riot, this.acia, this.crtc);
    this.cpu = new CPU6502(this.bus);

    // The cycle-clocked Atari peripherals (TIA at 3x, RIOT at 1x) are locked
    // to the CPU by a hook that fires once per CPU cycle DURING instruction
    // execution, so every TIA register access lands at the correct color
    // clock. It is attached only in Atari 2600 mode (see syncCycleHook); Ben
    // Eater / test modes run the CPU with no per-cycle call at all.
    this.syncCycleHook();
  }

  private syncCycleHook() {
    this.cpu.setCycleHook(this.bus.mode === 'ATARI_2600' ? this.atariHook : null);
  }

  private tickAtariPeripherals(cpuCycles: number) {
    const colorClocks = cpuCycles * 3;
    for (let i = 0; i < colorClocks; i++) {
      this.tia.step();
    }
    for (let i = 0; i < cpuCycles; i++) {
      this.riot.clockPulse();
    }
  }

  public reset(romImage?: Uint8Array) {
    if (romImage) {
      this.bus.loadRom(romImage);
    }

    this.syncCycleHook();
    this.cpu.reset();
    this.via.reset();
    this.tia.reset();
    this.riot.reset();
    this.acia.reset();
    this.crtc.reset();
    this.cycles = 0;
  }

  public loadCartridge(data: Uint8Array) {
    this.bus.loadCartridge(data);
    this.syncCycleHook();
    // The lab's own devices are off the bus in 2600 mode: reset them so their
    // panels (6845 screen, LCD, serial) do not keep the previous program.
    this.via.reset();
    this.acia.reset();
    this.crtc.reset();
    this.tia.reset();
    this.riot.reset();
    this.cpu.reset();
    this.cycles = 0;
  }

  // Load a full 64KB memory image (for functional tests)
  public loadFullImage(data: Uint8Array) {
    this.bus.loadFullImage(data);
    this.syncCycleHook();
    this.via.reset();
    this.tia.reset();
    this.riot.reset();
    this.acia.reset();
    this.cpu.reset();
    this.cycles = 0;
  }

  public clock() {
    if (this.bus.mode === 'ATARI_2600') {
      this.clockAtari();
    } else {
      this.clockBenEater();
    }
  }

  private clockBenEater() {
    // /IRQ is a wired-OR of the VIA and ACIA outputs.
    this.cpu.irqLine = this.via.irqOut || this.acia.irqOut;
    const cpuCycles = this.cpu.clock();
    this.via.tick(cpuCycles);
    this.cycles += cpuCycles;
  }

  /**
   * Run for (at least) the given number of CPU cycles, a whole instruction at
   * a time, stopping early at a breakpoint. The loop lives here so the host's
   * per-instruction cost is one call, not a call plus a cycle-count query.
   *
   * `skipFirstBreak` lets execution leave the breakpoint it is sitting on.
   */
  public run(cycles: number, skipFirstBreak = false): { cycles: number; hitBreakpoint: boolean } {
    const start = this.cycles;
    const goal = start + cycles;
    const bps = this.breakpoints;
    const checkBreaks = bps.size > 0;
    const atari = this.bus.mode === 'ATARI_2600';
    let first = skipFirstBreak;

    while (this.cycles < goal) {
      if (checkBreaks && !first && bps.has(this.cpu.registers.pc)) {
        return { cycles: this.cycles - start, hitBreakpoint: true };
      }
      first = false;
      if (atari) this.clockAtari();
      else this.clockBenEater();
    }
    return { cycles: this.cycles - start, hitBreakpoint: false };
  }

  /** True when the next instruction to execute is on a breakpoint. */
  public isAtBreakpoint(): boolean {
    return this.breakpoints.size > 0 && this.breakpoints.has(this.cpu.registers.pc);
  }

  /** Replace the set of breakpoint addresses. */
  public setBreakpoints(addresses: Iterable<number>) {
    this.breakpoints = new Set(addresses);
  }

  /** Trigger a non-maskable interrupt (e.g. an NMI push button). */
  public triggerNmi() {
    this.cpu.nmi();
  }

  /** Drive the VIA's CA1 input (true = high). */
  public setViaCA1(level: boolean) {
    this.via.setCA1(level);
  }

  private advanceWsyncCycle() {
    this.tia.step();
    if (this.tia.wsyncActive) this.tia.step();
    if (this.tia.wsyncActive) this.tia.step();
    this.riot.clockPulse();
  }

  private clockAtari() {
    // Atari 2600 Timing (NTSC):
    // - Master clock: 3.579545 MHz (TIA color clock)
    // - CPU clock: 1.193182 MHz = Master / 3
    // - 3 TIA color clocks = 1 CPU cycle (exactly)
    // - 228 color clocks per scanline = 76 CPU cycles per scanline
    // - 262 scanlines per frame = 19,912 CPU cycles per frame
    // - Frame rate: 59.94 Hz (1,193,182 / 19,912)

    // Check for WSYNC hold - CPU halted until end of scanline
    if (this.tia.wsyncActive) {
      // During WSYNC, CPU is halted but TIA continues running
      // Advance 3 TIA color clocks (1 CPU cycle worth of time)
      // CRITICAL: Stop advancing once WSYNC releases (scanline boundary)
      // to ensure the CPU starts at a consistent hClock position (0)
      // On real hardware, the CPU resumes at the first clock of the new scanline
      this.advanceWsyncCycle();
      this.cycles += 1;
      return;
    }

    // The CPU advances the TIA/RIOT in lock-step via the cycle hook, so every
    // bus access is applied at the correct color clock. No post-instruction
    // catch-up is needed here.
    const cpuCycles = this.cpu.clock();
    this.cycles += cpuCycles;
    if (this.consoleReleasePending) this.releaseDueConsoleButtons();
  }

  // Execute exactly one scanline (76 CPU cycles)
  // This is useful for frame-accurate emulation
  public clockScanline(): number {
    if (this.bus.mode !== 'ATARI_2600') {
      // Non-Atari mode: just execute 76 cycles worth of instructions
      const start = this.cycles;
      while (this.cycles - start < 76) this.clockBenEater();
      return this.cycles - start;
    }

    // Atari 2600 mode: execute until we complete 76 CPU cycles
    // accounting for WSYNC halts and multi-cycle instructions
    let cyclesExecuted = 0;

    while (cyclesExecuted < 76) {
      if (this.tia.wsyncActive) {
        this.advanceWsyncCycle();
        cyclesExecuted++;
        continue;
      }

      // CPU advances the TIA/RIOT via the cycle hook.
      const cpuCycles = this.cpu.clock();
      cyclesExecuted += cpuCycles;
    }

    this.cycles += cyclesExecuted;
    return cyclesExecuted;
  }

  // Execute exactly one frame (262 scanlines for NTSC, 312 for PAL)
  // Returns total cycles executed
  public clockFrame(): number {
    const scanlines = this.tia.config.format === 'NTSC' ? 262 : 312;
    let totalCycles = 0;

    for (let i = 0; i < scanlines; i++) {
      totalCycles += this.clockScanline();
    }

    return totalCycles;
  }

  public setTiaConfig(config: Partial<TiaState['config']>) {
    this.tia.setConfig(config);
  }

  public setTiaAudio(enabled: boolean) {
    this.tia.setAudioEnabled(enabled);
  }

  /** Send pending TIA audio writes to the synthesiser (call after each run slice). */
  public flushAudio() {
    this.tia.flushAudio();
  }

  public writeTiaRegister(reg: number, value: number) {
    this.tia.writeImmediate(reg & 0x3F, value & 0xFF);
  }

  // SELECT / RESET are momentary buttons that games read once per frame. A
  // tap shorter than that (a quick click, a key press, a browser that runs
  // the machine in bursts) could fall between two reads, so each press is
  // held for at least CONSOLE_HOLD_CYCLES of emulated time.
  // 1.5 NTSC frames: a game polling once per frame always sees the press.
  private static readonly CONSOLE_HOLD_CYCLES = 29868;
  private consolePressedAt: Record<'SELECT' | 'RESET', number> = { SELECT: 0, RESET: 0 };
  private consoleReleaseDue: Record<'SELECT' | 'RESET', number> = { SELECT: -1, RESET: -1 };
  private consoleReleasePending = false;

  private releaseDueConsoleButtons() {
    let pending = false;
    for (const key of ['SELECT', 'RESET'] as const) {
      const due = this.consoleReleaseDue[key];
      if (due < 0) continue;
      if (this.cycles >= due) {
        this.consoleReleaseDue[key] = -1;
        this.riot.setInput(key, false);
      } else {
        pending = true;
      }
    }
    this.consoleReleasePending = pending;
  }

  public setInputState(type: 'SELECT' | 'RESET' | 'COLOR' | 'DIFF0' | 'DIFF1', value: boolean) {
    if (type === 'SELECT' || type === 'RESET') {
      if (value) {
        this.consolePressedAt[type] = this.cycles;
        this.consoleReleaseDue[type] = -1;
      } else {
        const due = this.consolePressedAt[type] + Computer.CONSOLE_HOLD_CYCLES;
        if (this.cycles < due) {
          this.consoleReleaseDue[type] = due;
          this.consoleReleasePending = true;
          return;
        }
      }
    }
    this.riot.setInput(type, value);

    // Update TIA config for visual state
    if (type === 'COLOR') this.tia.config.colorMode = value ? 'COLOR' : 'BW';
    if (type === 'DIFF0') this.tia.config.difficulty0 = value ? 'A' : 'B';
    if (type === 'DIFF1') this.tia.config.difficulty1 = value ? 'A' : 'B';
  }

  public setJoystickState(player: 0 | 1, direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'FIRE', pressed: boolean) {
    if (direction === 'FIRE') {
      // Fire button is read via TIA INPT4/INPT5
      this.tia.setFireButton(player, pressed);
    } else {
      this.riot.setJoystick(player, direction, pressed);
    }
  }

  public sendSerialChar(char: number) {
    this.acia.receiveChar(char);
  }

  public sendSerialString(str: string) {
    this.acia.receiveString(str);
  }

  public setAciaTransmitCallback(callback: (char: number) => void) {
    this.acia.onTransmit = callback;
  }

  public clearAciaTxBuffer() {
    this.acia.clearTxBuffer();
  }

  // Fast method to get just the PC (for test runner optimization)
  public getPC(): number {
    return this.cpu.registers.pc;
  }

  // Last snapshot handed to the UI (see getState).
  private lastState: ComputerState | null = null;

  /**
   * Snapshot of the machine for the UI. Parts that did not change since the
   * previous call are returned as the previous objects (structural sharing),
   * so memoised panels can skip re-rendering.
   */
  public getState(): ComputerState {
    const busState = this.bus.getState();
    const tiaState = this.tia.getState();
    const viaState = this.via.getState();
    const lcdState = this.via.getLcdState();
    const aciaState = this.acia.getState();
    const crtcState = this.crtc.getState();

    const next: ComputerState = {
      // Copy the flags too: the CPU mutates its flags object in place.
      cpu: { ...this.cpu.registers, flags: { ...this.cpu.registers.flags } },
      ram: this.bus.getRamSlice(0, 0x20),
      rom: this.bus.getRamSlice(0xF000, 0x20),
      via: viaState,
      lcd: lcdState,
      tia: tiaState,
      acia: aciaState,
      crtc: crtcState,
      bus: busState,
      cycles: this.cycles,
      lastInstruction: this.cpu.lastInstruction
    };
    const shared = share<ComputerState>(this.lastState ?? next, next);
    this.lastState = shared;
    return shared;
  }

  // Direct access to TIA framebuffer for high-performance rendering
  // This avoids the expensive Array.from() copy in getState()
  public getTiaFrameBuffer(): Uint32Array {
    return this.tia.getFrameBufferDirect();
  }

  // Raw raster access for the decoupled CRT renderer (color codes + palette).
  public getTiaRawFrameBuffer(): Uint8Array {
    return this.tia.getRawFrameBuffer();
  }

  public getTiaFrameWidth(): number {
    return this.tia.getFrameWidth();
  }

  public getTiaFrameHeight(): number {
    return this.tia.getFrameHeight();
  }

  public getTiaPalette(): Uint32Array {
    return this.tia.getPaletteRGB();
  }

  // Scanline where active video starts in the last published frame (-1 if none).
  public getTiaActiveStartLine(): number {
    return this.tia.getActiveStartLine();
  }

  // Get TIA config without copying framebuffer
  public getTiaConfig() {
    return this.tia.config;
  }

  // Get lightweight TIA state (scanline, etc) without framebuffer
  public getTiaLightweightState() {
    return this.tia.getLightweightState();
  }

  // Get current cycle count
  public getCycles(): number {
    return this.cycles;
  }

  // Check if TIA has a frame ready to draw
  public isTiaReadyToDraw(): boolean {
    return this.tia.readyToDraw;
  }

  // Clear TIA ready to draw flag (after rendering frame)
  public clearTiaReadyToDraw() {
    this.tia.readyToDraw = false;
  }

  // Check if TIA WSYNC is active (CPU halted)
  public isTiaWsyncActive(): boolean {
    return this.tia.wsyncActive;
  }

  // Clock TIA only (for WSYNC handling in game loop)
  // Returns true if WSYNC is now cleared
  public clockTiaOnly(): boolean {
    // Advance 3 TIA color clocks (1 CPU cycle worth)
    this.tia.step();
    this.tia.step();
    this.tia.step();
    this.riot.clockPulse();
    this.cycles++;
    return !this.tia.wsyncActive;
  }

  // CRTC 6845 Methods
  /** Render the 6845 screen (0xFFRRGGBB pixels) with the given phosphor colours (0xRRGGBB). */
  public getCrtcFrameBuffer(fg?: number, bg?: number): Uint32Array {
    return this.crtc.renderFrame(fg, bg);
  }

  public getCrtcState(): CrtcState {
    return this.crtc.getState();
  }

  public getCrtcDerivedTiming() {
    return this.crtc.getDerivedTiming();
  }

  public getCrtcVideoRam(): Uint8Array {
    return this.crtc.getVideoRam();
  }

  public setCrtcRegister(index: number, value: number) {
    this.crtc.setRegister(index, value);
  }

  public setCrtcCharClock(mhz: number) {
    this.crtc.setCharClock(mhz);
  }

  public crtcPrintString(str: string) {
    this.crtc.printString(str);
  }

  public crtcClearScreen() {
    this.crtc.clearScreen();
  }

  public crtcSetCursor(row: number, col: number) {
    this.crtc.setCursor(row, col);
  }

  public writeCrtcVideoRam(addr: number, val: number) {
    this.crtc.writeVideoRam(addr, val);
  }
}
