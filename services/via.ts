import { LcdState } from '../types';

export interface ViaState {
  portA: number;
  portB: number;
  ddrA: number;
  ddrB: number;
  t1: number;
  t2: number;
  ifr: number;
  ier: number;
  irq: boolean;
}

// Interrupt flag / enable bits (IFR / IER).
const IRQ_CA2 = 0x01;
const IRQ_CA1 = 0x02;
const IRQ_SR = 0x04;
const IRQ_CB2 = 0x08;
const IRQ_CB1 = 0x10;
const IRQ_T2 = 0x20;
const IRQ_T1 = 0x40;

// ACR bits.
const ACR_T1_FREE_RUN = 0x40;
const ACR_T2_PULSE_COUNT = 0x20;

const BLANK_LINE = '                ';

/**
 * W65C22 VIA: ports A/B with data direction, both timers (T1 one-shot or
 * free-running, T2 one-shot), the interrupt flag/enable registers and the
 * /IRQ output, plus the HD44780 LCD wired to the ports
 * (PB0-7 = data, PA0 = E, PA1 = RW, PA2 = RS, as the bundled examples use).
 *
 * The timers are clocked by tick(cycles) once per instruction.
 */
export class VIA6522 {
  public portA = 0;
  public portB = 0;
  public ddrA = 0;
  public ddrB = 0;

  // Timers: counters count down at the CPU clock (phi2).
  private t1Counter = 0xFFFF;
  private t1Latch = 0xFFFF;
  private t1Armed = false; // one-shot: an interrupt is still due
  private t2Counter = 0xFFFF;
  private t2LatchLo = 0xFF;
  private t2Armed = false;

  private sr = 0;
  private acr = 0;
  private pcr = 0;
  private ifr = 0;
  private ier = 0;

  // CA1 input level (edge-sensitive interrupt input, e.g. a push button).
  private ca1 = true;

  /** /IRQ output (true = asserted). Kept in sync with IFR & IER. */
  public irqOut = false;

  // LCD HD44780 state
  public lcd: LcdState = {
    lines: [BLANK_LINE, BLANK_LINE],
    cursor: { x: 0, y: 0 },
    backlight: true
  };

  public reset() {
    this.portA = 0;
    this.portB = 0;
    this.ddrA = 0;
    this.ddrB = 0;
    this.t1Counter = 0xFFFF;
    this.t1Latch = 0xFFFF;
    this.t1Armed = false;
    this.t2Counter = 0xFFFF;
    this.t2LatchLo = 0xFF;
    this.t2Armed = false;
    this.sr = 0;
    this.acr = 0;
    this.pcr = 0;
    this.ifr = 0;
    this.ier = 0;
    this.ca1 = true;
    this.irqOut = false;
    this.lcd = {
      lines: [BLANK_LINE, BLANK_LINE],
      cursor: { x: 0, y: 0 },
      backlight: true
    };
  }

  private setFlags(bits: number) {
    this.ifr |= bits;
    this.updateIrq();
  }

  private clearFlags(bits: number) {
    this.ifr &= ~bits;
    this.updateIrq();
  }

  private updateIrq() {
    this.irqOut = (this.ifr & this.ier & 0x7F) !== 0;
  }

  /** Advance both timers by the given number of CPU cycles. */
  public tick(cycles: number) {
    // T1: interrupt when the counter rolls past zero. Free-running mode
    // reloads from the latch (period N + 2 cycles); one-shot keeps counting.
    let c1 = this.t1Counter - cycles;
    if (c1 < 0) {
      if (this.acr & ACR_T1_FREE_RUN) {
        this.setFlags(IRQ_T1);
        const period = this.t1Latch + 2;
        c1 = ((c1 % period) + period) % period;
      } else {
        if (this.t1Armed) {
          this.t1Armed = false;
          this.setFlags(IRQ_T1);
        }
        c1 &= 0xFFFF;
      }
    }
    this.t1Counter = c1;

    // T2 (timed mode only; pulse counting has no PB6 input here).
    if ((this.acr & ACR_T2_PULSE_COUNT) === 0) {
      let c2 = this.t2Counter - cycles;
      if (c2 < 0) {
        if (this.t2Armed) {
          this.t2Armed = false;
          this.setFlags(IRQ_T2);
        }
        c2 &= 0xFFFF;
      }
      this.t2Counter = c2;
    }
  }

  /**
   * Drive the CA1 input. An active edge (falling, or rising when PCR bit 0
   * is set) sets the CA1 interrupt flag, as a push button wired to CA1 does.
   */
  public setCA1(level: boolean) {
    if (level === this.ca1) return;
    this.ca1 = level;
    const risingActive = (this.pcr & 0x01) !== 0;
    if (level === risingActive) this.setFlags(IRQ_CA1);
  }

  public read(reg: number): number {
    switch (reg & 0x0F) {
      // Port B pins set as outputs read back the output register; pins set
      // as inputs read the LCD data bus (busy flag + address counter while
      // the LCD is in read mode, as Ben Eater's lcd_wait polls it).
      case 0x00:
        this.clearFlags(IRQ_CB1 | IRQ_CB2);
        return (this.portB & this.ddrB) | (this.lcdBus() & ~this.ddrB & 0xFF);
      case 0x01:
        this.clearFlags(IRQ_CA1 | IRQ_CA2);
        return this.portA;
      case 0x02: return this.ddrB;
      case 0x03: return this.ddrA;
      case 0x04:
        this.clearFlags(IRQ_T1);
        return this.t1Counter & 0xFF;
      case 0x05: return (this.t1Counter >> 8) & 0xFF;
      case 0x06: return this.t1Latch & 0xFF;
      case 0x07: return (this.t1Latch >> 8) & 0xFF;
      case 0x08:
        this.clearFlags(IRQ_T2);
        return this.t2Counter & 0xFF;
      case 0x09: return (this.t2Counter >> 8) & 0xFF;
      case 0x0A:
        this.clearFlags(IRQ_SR);
        return this.sr;
      case 0x0B: return this.acr;
      case 0x0C: return this.pcr;
      case 0x0D: return this.ifr | (this.irqOut ? 0x80 : 0);
      case 0x0E: return this.ier | 0x80;
      case 0x0F: return this.portA; // ORA without handshake
      default: return 0;
    }
  }

  public write(reg: number, val: number) {
    switch (reg & 0x0F) {
      case 0x00:
        this.portB = val;
        this.clearFlags(IRQ_CB1 | IRQ_CB2);
        break;
      case 0x01:
      case 0x0F: {
        const oldPortA = this.portA;
        this.portA = val;
        if ((reg & 0x0F) === 0x01) this.clearFlags(IRQ_CA1 | IRQ_CA2);
        this.checkLcdControl(oldPortA, val);
        break;
      }
      case 0x02:
        this.ddrB = val;
        break;
      case 0x03:
        this.ddrA = val;
        break;
      case 0x04: // T1 low-order latch
      case 0x06:
        this.t1Latch = (this.t1Latch & 0xFF00) | val;
        break;
      case 0x05: // T1 high-order counter: load latch into counter and start
        this.t1Latch = (this.t1Latch & 0x00FF) | (val << 8);
        this.t1Counter = this.t1Latch;
        this.t1Armed = true;
        this.clearFlags(IRQ_T1);
        break;
      case 0x07: // T1 high-order latch
        this.t1Latch = (this.t1Latch & 0x00FF) | (val << 8);
        this.clearFlags(IRQ_T1);
        break;
      case 0x08: // T2 low-order latch
        this.t2LatchLo = val;
        break;
      case 0x09: // T2 high-order counter: load and start
        this.t2Counter = (val << 8) | this.t2LatchLo;
        this.t2Armed = true;
        this.clearFlags(IRQ_T2);
        break;
      case 0x0A:
        this.sr = val;
        this.clearFlags(IRQ_SR);
        break;
      case 0x0B:
        this.acr = val;
        break;
      case 0x0C:
        this.pcr = val;
        break;
      case 0x0D: // IFR: writing 1 clears a flag
        this.clearFlags(val & 0x7F);
        break;
      case 0x0E: // IER: bit 7 selects set (1) or clear (0) of the given bits
        if (val & 0x80) this.ier |= val & 0x7F;
        else this.ier &= ~val & 0x7F;
        this.updateIrq();
        break;
    }
  }

  private checkLcdControl(oldA: number, newA: number) {
    const oldE = (oldA & 0x01) === 0x01;
    const newE = (newA & 0x01) === 0x01;
    const read = (newA & 0x02) !== 0; // RW = 1: the 6502 reads from the LCD
    // Falling edge of E latches a write (a read latches nothing)
    if (oldE && !newE && !read) {
      this.executeLcdCommand();
    }
  }

  /**
   * What the HD44780 drives onto its data bus: with RW=1 and E=1, RS=0 reads
   * the busy flag (bit 7, always 0: commands finish instantly here) and the
   * address counter; RS=1 reads the character at the cursor. Otherwise the
   * bus floats and reads as 0.
   */
  private lcdBus(): number {
    const e = (this.portA & 0x01) !== 0;
    const rw = (this.portA & 0x02) !== 0;
    const rs = (this.portA & 0x04) !== 0;
    if (!e || !rw) return 0;
    const { x, y } = this.lcd.cursor;
    if (!rs) return (y * 0x40 + x) & 0x7F;
    return this.lcd.lines[y].charCodeAt(x) || 0x20;
  }

  private executeLcdCommand() {
    const rs = (this.portA & 0x04) !== 0;
    const data = this.portB;

    if (!rs) {
      // Instruction mode
      if (data === 0x01) {
        // Clear Display
        this.lcd.lines = [BLANK_LINE, BLANK_LINE];
        this.lcd.cursor = { x: 0, y: 0 };
      } else if ((data & 0x80) !== 0) {
        // Set DDRAM Address
        const addr = data & 0x7F;
        if (addr < 0x10) {
          this.lcd.cursor = { x: addr, y: 0 };
        } else if (addr >= 0x40 && addr < 0x50) {
          this.lcd.cursor = { x: addr - 0x40, y: 1 };
        }
      } else if ((data & 0xFE) === 0x02) {
        // Return Home (bit 0 is "don't care")
        this.lcd.cursor = { x: 0, y: 0 };
      }
      // Function set, display on/off, entry mode and CGRAM address need no
      // emulation here: the display is always on, 2 lines, cursor moving right.
    } else {
      // Data mode - write character
      const char = data >= 32 && data <= 126 ? String.fromCharCode(data) : ' ';
      const { x, y } = this.lcd.cursor;

      if (x < 16) {
        const line = this.lcd.lines[y];
        this.lcd.lines[y] = line.slice(0, x) + char + line.slice(x + 1);
      }

      // Advance cursor
      let newX = x + 1;
      let newY = y;
      if (newX >= 16) {
        newX = 0;
        newY = (y + 1) % 2;
      }
      this.lcd.cursor = { x: newX, y: newY };
    }
  }

  public getState(): ViaState {
    return {
      portA: this.portA,
      portB: this.portB,
      ddrA: this.ddrA,
      ddrB: this.ddrB,
      t1: this.t1Counter,
      t2: this.t2Counter,
      ifr: this.ifr | (this.irqOut ? 0x80 : 0),
      ier: this.ier,
      irq: this.irqOut,
    };
  }

  public getLcdState(): LcdState {
    return {
      lines: [...this.lcd.lines],
      cursor: { ...this.lcd.cursor },
      backlight: this.lcd.backlight
    };
  }
}
