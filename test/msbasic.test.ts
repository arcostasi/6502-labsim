import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assembleMacro10 } from '../services/macro10';
import { assemble } from '../services/assembler';
import { Computer } from '../services/computer';

// ---------------------------------------------------------------------------
// Microsoft BASIC M6502 1.1, built from source by the MACRO-10 assembler and
// run on the emulated machine: screen on the MC6845, keyboard via the ACIA.
// ---------------------------------------------------------------------------

const dir = (f: string) => fileURLToPath(new URL(`../examples/microsoft-basic/${f}`, import.meta.url));
const UPSTREAM = readFileSync(dir('m6502.asm'), 'utf8');
const LAB = readFileSync(dir('m6502-lab.asm'), 'utf8');

describe('MACRO-10 assembler on Microsoft\'s original source', () => {
  // The published file is configured for the Apple II (REALIO=4). The same
  // text must build for every machine whose configuration is complete.
  const targets: Array<[number, string, number]> = [
    [4, 'APPLE', 0x0800],
    [3, 'COMMODORE', 0xC000],
    [1, 'KIM', 0x2000],
  ];
  for (const [realio, name, romloc] of targets) {
    it(`assembles REALIO=${realio} (${name}) with no errors`, () => {
      const r = assembleMacro10(UPSTREAM.replace('REALIO=4', `REALIO=${realio}`));
      expect(r.errors).toEqual([]);
      expect(r.messages[0]).toBe(name);
      expect(r.symbols.get('ROMLOC')).toBe(romloc);
      // About 8 KB of interpreter.
      const size = r.symbols.get('LASTWR')! - romloc;
      expect(size).toBeGreaterThan(7900);
      expect(size).toBeLessThan(8600);
    });
  }

  it('is built by the app assembler like any other example', () => {
    const out = assemble(LAB);
    expect(out.error).toBeUndefined();
    expect(out.binary.length).toBe(0x8000);                // $8000-$FFFF EEPROM
    const reset = out.binary[0x7FFC] | (out.binary[0x7FFD] << 8);
    expect(reset).toBe(assembleMacro10(LAB).symbols.get('LABRST'));
    // PC -> source line map for the editor's active-line highlight.
    expect(Object.keys(out.lineMapping).length).toBeGreaterThan(3000);
  });

  it('honours MACRO-10 six-character symbols and octal digits 8/9', () => {
    const r = assembleMacro10('\tSEARCH\tM6502\nRADIX 8\nLONGNAME=5\nX1: EXP LONGNAMEXYZ\n\tEXP 8*2+10\n');
    expect(r.errors).toEqual([]);
    expect(r.image[0]).toBe(5);
    expect(r.image[1]).toBe(8 * 2 + 8);
  });

  it('encodes DC strings with bit 7 on the last character', () => {
    const r = assembleMacro10('\tSEARCH\tM6502\n\tDC"END"\n');
    expect(Array.from(r.image.subarray(0, 3))).toEqual([0x45, 0x4E, 0x44 | 0x80]);
  });
});

describe('Microsoft BASIC on the lab machine (6845 screen, ACIA keyboard)', () => {
  let rom: Uint8Array;
  beforeAll(() => {
    const r = assembleMacro10(LAB);
    expect(r.errors).toEqual([]);
    rom = r.image.slice(0x8000);
  });

  function boot() {
    const comp = new Computer();
    comp.reset(rom);
    const tx: number[] = [];
    comp.setAciaTransmitCallback((c) => tx.push(c));
    return { comp, tx };
  }

  const screen = (comp: Computer) => {
    const vram = comp.getCrtcVideoRam();
    const rows: string[] = [];
    for (let r = 0; r < 25; r++) {
      rows.push(String.fromCharCode(...vram.subarray(r * 80, r * 80 + 80)).trimEnd());
    }
    return rows;
  };

  function runUntil(comp: Computer, done: () => boolean, maxCycles = 20_000_000) {
    const limit = comp.getCycles() + maxCycles;
    while (!done()) {
      if (comp.getCycles() > limit) throw new Error(`timeout; screen:\n${screen(comp).join('\n')}`);
      for (let i = 0; i < 1000; i++) comp.clock();
    }
  }

  const screenHas = (comp: Computer, text: string) => () => screen(comp).some(l => l.includes(text));

  function type(comp: Computer, text: string) {
    for (const ch of text) comp.sendSerialChar(ch === '\n' ? 13 : ch.charCodeAt(0));
  }

  /** Boot and answer MEMORY SIZE? and TERMINAL WIDTH? with RETURN. */
  function ready() {
    const m = boot();
    runUntil(m.comp, screenHas(m.comp, 'MEMORY SIZE?'));
    type(m.comp, '\n');
    runUntil(m.comp, screenHas(m.comp, 'TERMINAL WIDTH?'));
    type(m.comp, '\n');
    runUntil(m.comp, screenHas(m.comp, 'OK'));
    return m;
  }

  /**
   * Type a line and return what BASIC printed in reply (non-empty lines up to
   * "OK"), read from the serial copy of the output so scrolling cannot hide it.
   */
  function exec(m: { comp: Computer; tx: number[] }, line: string): string[] {
    const start = m.tx.length;
    type(m.comp, `${line}\n`);
    const reply = () => String.fromCharCode(...m.tx.slice(start));
    runUntil(m.comp, () => /\r\nOK\r\n$/.test(reply()));
    // Lines after the echo of the command itself. BASIC prints numbers with a
    // trailing space, so lines are compared trimmed.
    const lines = reply().split('\r\n').map(l => l.trimEnd());
    const echo = lines.lastIndexOf(line.toUpperCase());
    return lines.slice(echo + 1).filter(l => l !== '' && l !== 'OK');
  }

  it('signs on and sizes memory up to video RAM', () => {
    const m = ready();
    const { comp } = m;
    const rows = screen(comp);
    expect(rows.join('\n')).toContain('6502 LAB BASIC V1.1');
    expect(rows.join('\n')).toContain('COPYRIGHT 1978 MICROSOFT');
    // RAM for programs runs from $0200 to the $4000 ceiling.
    const free = rows.find(l => l.includes('BYTES FREE'))!;
    expect(Number(free.trim().split(' ')[0])).toBeGreaterThan(15000);
    expect(Number(free.trim().split(' ')[0])).toBeLessThan(16384);
  });

  it('evaluates expressions, floating point and strings', () => {
    const m = ready();
    expect(exec(m, 'PRINT 2+3*4')).toEqual([' 14']);
    expect(exec(m, 'PRINT SQR(2)')).toEqual([' 1.41421356']);
    expect(exec(m, 'PRINT LEFT$("MICROSOFT",5);LEN("6502")')).toEqual(['MICRO 4']);
    expect(exec(m, 'PRINT INT(-3.5),ABS(-7),2^10')).toEqual(['-4             7             1024']);
  });

  it('stores and runs a program, folding lower case to upper case', () => {
    const m = ready();
    const { comp } = m;
    type(comp, '10 for i=1 to 5:print i*i;:next\n');
    type(comp, '20 print "DONE"\n');
    expect(exec(m, 'RUN')).toEqual([' 1  4  9  16  25 DONE']);
    expect(exec(m, 'LIST 10')).toEqual([' 10 FOR I=1 TO 5:PRINT I*I;:NEXT']);
  });

  it('scrolls the 80x25 screen and keeps the 6845 cursor on the text cursor', () => {
    const m = ready();
    const { comp } = m;
    exec(m, 'FOR I=1 TO 40:PRINT "LINE";I:NEXT');
    const rows = screen(comp);
    expect(rows[24]).toBe('');                 // cursor row, blank after OK
    expect(rows[23]).toBe('OK');
    expect(rows[22]).toBe('');                 // BASIC prints CRLF before OK
    expect(rows[21]).toBe('LINE 40');
    // R14/R15 point at row 24, column 0.
    const regs = comp.getCrtcState().registers;
    expect((regs[14] << 8) | regs[15]).toBe(24 * 80);
  });

  it('breaks a running program with control-C', () => {
    const m = ready();
    const { comp } = m;
    type(comp, '10 GOTO 10\nRUN\n');
    for (let i = 0; i < 200_000; i++) comp.clock();
    type(comp, '\x03');
    runUntil(comp, () => /BREAK IN +10 +OK/.test(screen(comp).join(' ')));
  });

  it('prints the authors when "A" is typed at MEMORY SIZE?, then asks again', () => {
    const { comp } = boot();
    runUntil(comp, screenHas(comp, 'MEMORY SIZE?'));
    type(comp, 'A\n');
    runUntil(comp, () => screen(comp).filter(l => l.includes('MEMORY SIZE?')).length === 2);
    expect(screen(comp).join('\n')).toContain('WRITTEN BY WEILAND & GATES');
  });

  it('resumes a stopped program with CONT', () => {
    const m = ready();
    const { comp } = m;
    type(comp, '10 I=I+1:GOTO 10\nRUN\n');
    for (let i = 0; i < 200_000; i++) comp.clock();
    type(comp, '\x03');
    runUntil(comp, () => /BREAK IN +10 +OK/.test(screen(comp).join(' ')));
    type(comp, 'CONT\n');
    for (let i = 0; i < 200_000; i++) comp.clock();
    type(comp, '\x03');
    runUntil(comp, () => screen(comp).filter(l => l.startsWith('BREAK IN')).length === 2);
    expect(Number(exec(m, 'PRINT I')[0])).toBeGreaterThan(100);
  });

  it('keeps keys typed while a program runs (type-ahead)', () => {
    const m = ready();
    const { comp } = m;
    type(comp, '10 FOR I=1 TO 300:NEXT\nRUN\n');
    for (let i = 0; i < 100_000; i++) comp.clock();          // program is running
    expect(exec(m, 'PRINT 99')).toEqual([' 99']);            // first key not eaten by ISCNTC
  });

  it('mirrors its output to the ACIA transmitter', () => {
    const m = ready();
    exec(m, 'PRINT "SERIAL"');
    expect(String.fromCharCode(...m.tx)).toContain('SERIAL\r\n');
  });
});
