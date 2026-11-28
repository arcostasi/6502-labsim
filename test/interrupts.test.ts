import { describe, it, expect } from 'vitest';
import { CPU6502, OPCODE_NAMES, type BusInterface } from '../services/cpu6502';
import { VIA6522 } from '../services/via';
import { ACIA6551 } from '../services/acia';
import { Computer } from '../services/computer';
import { assemble } from '../services/assembler';
import { CODE_EXAMPLES } from '../examples';

// ---------------------------------------------------------------------------
// Interrupts (CPU IRQ/NMI, 6522 timers and flags), 16-bit PC wrap-around,
// memory map rules, serial scrollback and breakpoints.
// ---------------------------------------------------------------------------

function flatCpu() {
  const mem = new Uint8Array(0x10000);
  const bus: BusInterface = { read: (a) => mem[a], write: (a, v) => { mem[a] = v; } };
  const cpu = new CPU6502(bus);
  return { cpu, mem };
}

describe('CPU interrupts', () => {
  it('takes an IRQ only while I is clear, pushing PC and P with B clear', () => {
    const { cpu, mem } = flatCpu();
    mem[0xFFFE] = 0x00; mem[0xFFFF] = 0x90;           // IRQ vector -> $9000
    mem[0x0400] = 0xEA;                               // NOP
    cpu.registers.pc = 0x0400;
    cpu.registers.sp = 0xFF;
    cpu.registers.flags.I = true;
    cpu.irqLine = true;

    expect(cpu.clock()).toBe(2);                      // masked: NOP runs
    expect(cpu.registers.pc).toBe(0x0401);

    cpu.registers.flags.I = false;
    cpu.registers.flags.C = true;
    expect(cpu.clock()).toBe(7);
    expect(cpu.lastInstruction).toBe('IRQ');
    expect(cpu.registers.pc).toBe(0x9000);
    expect(cpu.registers.flags.I).toBe(true);
    expect(mem[0x01FF]).toBe(0x04);                   // PCH
    expect(mem[0x01FE]).toBe(0x01);                   // PCL
    expect(mem[0x01FD] & 0x10).toBe(0);               // B clear
    expect(mem[0x01FD] & 0x21).toBe(0x21);            // bit 5 and C set

    mem[0x9000] = 0x40;                               // RTI
    cpu.irqLine = false;
    cpu.clock();
    expect(cpu.registers.pc).toBe(0x0401);
    expect(cpu.registers.flags.I).toBe(false);
  });

  it('latches an NMI and services it even with I set', () => {
    const { cpu, mem } = flatCpu();
    mem[0xFFFA] = 0x34; mem[0xFFFB] = 0x12;
    cpu.registers.pc = 0x0400;
    cpu.registers.flags.I = true;
    cpu.nmi();
    expect(cpu.clock()).toBe(7);
    expect(cpu.lastInstruction).toBe('NMI');
    expect(cpu.registers.pc).toBe(0x1234);
    cpu.clock();                                      // BRK at $1234 (mem is 0): no second NMI
    expect(cpu.lastInstruction).toBe('BRK');
  });

  it('names every opcode, undocumented ones included', () => {
    expect(OPCODE_NAMES).toHaveLength(256);
    expect(OPCODE_NAMES[0x15]).toBe('ORA zp,X');
    expect(OPCODE_NAMES[0xB3]).toBe('LAX (zp),Y');
    for (const n of OPCODE_NAMES) expect(n).toMatch(/^[A-Z]{3}/);
  });
});

describe('16-bit program counter', () => {
  it('wraps when a branch crosses $0000 backwards', () => {
    const { cpu, mem } = flatCpu();
    mem[0x0000] = 0xD0; mem[0x0001] = 0xFC;           // BNE -4 -> $FFFE
    cpu.registers.pc = 0x0000;
    cpu.registers.flags.Z = false;
    expect(cpu.clock()).toBe(4);                      // taken + page cross
    expect(cpu.registers.pc).toBe(0xFFFE);
  });

  it('wraps when fetching past $FFFF and when RTS returns to $FFFF', () => {
    const { cpu, mem } = flatCpu();
    mem[0xFFFF] = 0xA9; mem[0x0000] = 0x42;           // LDA #$42 straddling the top
    cpu.registers.pc = 0xFFFF;
    cpu.clock();
    expect(cpu.registers.a).toBe(0x42);
    expect(cpu.registers.pc).toBe(0x0001);

    mem[0x0400] = 0x60;                               // RTS with $FFFF on the stack
    mem[0x01FE] = 0xFF; mem[0x01FF] = 0xFF;
    cpu.registers.pc = 0x0400;
    cpu.registers.sp = 0xFD;
    cpu.clock();
    expect(cpu.registers.pc).toBe(0x0000);
  });
});

describe('6522 VIA timers and interrupt flags', () => {
  it('T1 free-running interrupts every latch + 2 cycles', () => {
    const via = new VIA6522();
    via.reset();
    via.write(0x0B, 0x40);                            // ACR: T1 free-run
    via.write(0x0E, 0xC0);                            // IER: enable T1
    via.write(0x04, 98);                              // latch = 98 -> period 100
    via.write(0x05, 0);
    let fires = 0;
    for (let i = 0; i < 1000; i++) {
      via.tick(1);
      if (via.irqOut) { fires++; via.read(0x04); }   // reading T1C-L acknowledges
    }
    expect(fires).toBe(10);
  });

  it('T1 one-shot fires once; IFR/IER read back as on the chip', () => {
    const via = new VIA6522();
    via.reset();
    via.write(0x04, 10);
    via.write(0x05, 0);
    via.tick(50);
    expect(via.read(0x0D) & 0x40).toBe(0x40);         // flag set...
    expect(via.irqOut).toBe(false);                   // ...but not enabled
    expect(via.read(0x0E)).toBe(0x80);                // IER bit 7 reads 1
    via.write(0x0E, 0xC0);
    expect(via.irqOut).toBe(true);
    expect(via.read(0x0D)).toBe(0xC0);                // bit 7 = any enabled flag
    via.write(0x0D, 0x40);                            // write 1 to clear
    expect(via.irqOut).toBe(false);
    via.tick(0x20000);
    expect(via.irqOut).toBe(false);                   // one-shot: no second IRQ
  });

  it('CA1 sets its flag on the active edge and Port A access clears it', () => {
    const via = new VIA6522();
    via.reset();
    via.write(0x0E, 0x82);                            // enable CA1
    via.setCA1(false);                                // press (falling edge)
    expect(via.irqOut).toBe(true);
    via.setCA1(true);                                 // release: inactive edge
    via.read(0x01);
    expect(via.irqOut).toBe(false);
  });
});

describe('6551 ACIA', () => {
  it('keeps showing new output after the scrollback fills up', () => {
    const acia = new ACIA6551();
    acia.reset();
    for (let i = 0; i < 40000; i++) acia.write(0, 0x41 + (i % 26));
    const tx = acia.getState().txBuffer;
    expect(tx.length).toBeLessThanOrEqual(16384);
    expect(tx.at(-1)).toBe(0x41 + (39999 % 26));
  });

  it('returns the same buffer snapshot until something changes', () => {
    const acia = new ACIA6551();
    acia.reset();
    acia.write(0, 0x41);
    const a = acia.getState().txBuffer;
    expect(acia.getState().txBuffer).toBe(a);
    acia.write(0, 0x42);
    expect(acia.getState().txBuffer).not.toBe(a);
  });

  it('raises no IRQ while DTR is off', () => {
    const acia = new ACIA6551();
    acia.reset();
    acia.receiveChar(0x41);
    expect(acia.irqOut).toBe(false);
    acia.write(2, 0x09);                              // DTR on, RX IRQ enabled
    expect(acia.irqOut).toBe(true);
    expect(acia.read(1) & 0x80).toBe(0x80);
    expect(acia.irqOut).toBe(false);                  // status read releases /IRQ
  });
});

describe('Ben Eater memory map', () => {
  const boot = (src: string) => {
    const out = assemble(src);
    expect(out.error).toBeUndefined();
    const comp = new Computer();
    comp.reset(out.binary);
    return comp;
  };

  it('ignores writes to the EEPROM', () => {
    const comp = boot('.ORG $8000\nRESET: LDA #$55\n STA DATA\n LDA DATA\n STA $10\nL: JMP L\nDATA: .BYTE $AA\n');
    comp.run(100);
    expect(comp.getState().ram[0x10]).toBe(0xAA);
  });

  it('reads program bytes at $D011/$D012 (the C64 stub is test-mode only)', () => {
    const comp = boot('.ORG $8000\nRESET: LDA $D011\n STA $10\n LDA $D012\n STA $11\nL: JMP L\n.ORG $D011\n.BYTE $12, $34\n');
    comp.run(100);
    const { ram } = comp.getState();
    expect([ram[0x10], ram[0x11]]).toEqual([0x12, 0x34]);
  });

  it('stops at a breakpoint and steps off it on the next run', () => {
    const out = assemble('.ORG $8000\nRESET: LDX #0\nLOOP: INX\n JMP LOOP\n');
    const comp = new Computer();
    comp.reset(out.binary);
    const inx = Number(Object.entries(out.lineMapping).find(([, line]) => line === 2)![0]);
    comp.setBreakpoints([inx]);
    let r = comp.run(1000);
    expect(r.hitBreakpoint).toBe(true);
    expect(comp.getPC()).toBe(inx);
    expect(comp.getState().cpu.x).toBe(0);
    r = comp.run(1000, true);
    expect(r.hitBreakpoint).toBe(true);
    expect(comp.getState().cpu.x).toBe(1);
  });
});

describe('via-timer-irq example', () => {
  const ex = CODE_EXAMPLES.find((e) => e.id === 'via-timer-irq')!;

  it('counts seconds on Port B from timer interrupts; CA1 clears, NMI pauses', () => {
    const out = assemble(ex.code);
    expect(out.error).toBeUndefined();
    const comp = new Computer();
    comp.reset(out.binary);
    const portB = () => comp.getState().via.portB;

    comp.run(3_050_000);                               // ~3 s at 1 MHz
    expect(portB()).toBe(3);

    comp.setViaCA1(false);                             // press CA1
    comp.run(1000);
    comp.setViaCA1(true);
    expect(portB()).toBe(0);

    comp.triggerNmi();                                 // pause
    comp.run(2_000_000);
    expect(portB()).toBe(0);
    comp.triggerNmi();                                 // resume
    comp.run(1_100_000);
    expect(portB()).toBe(1);
  });
});

describe('serial terminal text', () => {
  it('erases with BS/DEL, starts lines on CR and ignores LF', async () => {
    const { terminalText } = await import('../components/visualizers/AciaBreakout');
    const codes = [...'HELLX'].map((c) => c.charCodeAt(0));
    expect(terminalText([...codes, 8, 0x4F, 13, 10, 0x41, 127, 127])).toBe('HELLO\n');
  });
});

describe('serial terminal KEY mode', () => {
  it('maps keys to the codes a terminal sends', async () => {
    const { keyCode } = await import('../components/visualizers/AciaBreakout');
    expect(keyCode({ key: 'a' })).toBe(0x61);
    expect(keyCode({ key: 'Enter' })).toBe(13);
    expect(keyCode({ key: 'Backspace' })).toBe(8);
    expect(keyCode({ key: 'Escape' })).toBe(27);
    expect(keyCode({ key: 'c', ctrlKey: true })).toBe(3);
    expect(keyCode({ key: 'Shift' })).toBeNull();
    expect(keyCode({ key: 'v', metaKey: true })).toBeNull();
  });

  it('lets the echo example erase a typed character', () => {
    const ex = CODE_EXAMPLES.find((e) => e.id === 'serial-echo')!;
    const comp = new Computer();
    comp.reset(assemble(ex.code).binary);
    comp.run(200_000);
    for (const code of [0x41, 0x42, 8, 0x43]) { comp.sendSerialChar(code); comp.run(50_000); }
    return import('../components/visualizers/AciaBreakout').then(({ terminalText }) => {
      expect(terminalText(comp.getState().acia.txBuffer).endsWith('AC')).toBe(true);
    });
  });
});
