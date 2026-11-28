
// Robust 2-Pass Assembler for 6502
// Supports Ben Eater style syntax. Sources in MACRO-10 / M6502 syntax
// (Microsoft BASIC) are routed to the MACRO-10 assembler instead.

import { assembleMacro10, isMacro10Source } from './macro10';

const MNEMONICS = new Set([
  'ADC', 'AND', 'ASL', 'BCC', 'BCS', 'BEQ', 'BIT', 'BMI', 'BNE', 'BPL', 'BRK',
  'BVC', 'BVS', 'CLC', 'CLD', 'CLI', 'CLV', 'CMP', 'CPX', 'CPY', 'DEC', 'DEX',
  'DEY', 'EOR', 'INC', 'INX', 'INY', 'JMP', 'JSR', 'LDA', 'LDX', 'LDY', 'LSR',
  'NOP', 'ORA', 'PHA', 'PHP', 'PLA', 'PLP', 'ROL', 'ROR', 'RTI', 'RTS', 'SBC',
  'SEC', 'SED', 'SEI', 'STA', 'STX', 'STY', 'TAX', 'TAY', 'TSX', 'TXA', 'TXS', 'TYA'
]);

type AddressingMode =
  | 'implied' | 'accumulator' | 'immediate' | 'zeropage' | 'zeropage_x' | 'zeropage_y'
  | 'absolute' | 'absolute_x' | 'absolute_y' | 'indirect' | 'indirect_x' | 'indirect_y' | 'relative';

// Opcode Map (Partial for brevity, covers Ben Eater usage)
const OPCODES: Record<string, Record<string, number>> = {
  'ADC': { 'immediate': 0x69, 'zeropage': 0x65, 'zeropage_x': 0x75, 'absolute': 0x6D, 'absolute_x': 0x7D, 'absolute_y': 0x79, 'indirect_x': 0x61, 'indirect_y': 0x71 },
  'AND': { 'immediate': 0x29, 'zeropage': 0x25, 'zeropage_x': 0x35, 'absolute': 0x2D, 'absolute_x': 0x3D, 'absolute_y': 0x39, 'indirect_x': 0x21, 'indirect_y': 0x31 },
  'ASL': { 'accumulator': 0x0A, 'zeropage': 0x06, 'zeropage_x': 0x16, 'absolute': 0x0E, 'absolute_x': 0x1E },
  'BCC': { 'relative': 0x90 },
  'BCS': { 'relative': 0xB0 },
  'BEQ': { 'relative': 0xF0 },
  'BIT': { 'zeropage': 0x24, 'absolute': 0x2C },
  'BMI': { 'relative': 0x30 },
  'BNE': { 'relative': 0xD0 },
  'BPL': { 'relative': 0x10 },
  'BRK': { 'implied': 0x00 },
  'BVC': { 'relative': 0x50 },
  'BVS': { 'relative': 0x70 },
  'CLC': { 'implied': 0x18 },
  'CLD': { 'implied': 0xD8 },
  'CLI': { 'implied': 0x58 },
  'CLV': { 'implied': 0xB8 },
  'CMP': { 'immediate': 0xC9, 'zeropage': 0xC5, 'zeropage_x': 0xD5, 'absolute': 0xCD, 'absolute_x': 0xDD, 'absolute_y': 0xD9, 'indirect_x': 0xC1, 'indirect_y': 0xD1 },
  'CPX': { 'immediate': 0xE0, 'zeropage': 0xE4, 'absolute': 0xEC },
  'CPY': { 'immediate': 0xC0, 'zeropage': 0xC4, 'absolute': 0xCC },
  'DEC': { 'zeropage': 0xC6, 'zeropage_x': 0xD6, 'absolute': 0xCE, 'absolute_x': 0xDE },
  'DEX': { 'implied': 0xCA },
  'DEY': { 'implied': 0x88 },
  'EOR': { 'immediate': 0x49, 'zeropage': 0x45, 'zeropage_x': 0x55, 'absolute': 0x4D, 'absolute_x': 0x5D, 'absolute_y': 0x59, 'indirect_x': 0x41, 'indirect_y': 0x51 },
  'INC': { 'zeropage': 0xE6, 'zeropage_x': 0xF6, 'absolute': 0xEE, 'absolute_x': 0xFE },
  'INX': { 'implied': 0xE8 },
  'INY': { 'implied': 0xC8 },
  'JMP': { 'absolute': 0x4C, 'indirect': 0x6C },
  'JSR': { 'absolute': 0x20 },
  'LDA': { 'immediate': 0xA9, 'zeropage': 0xA5, 'zeropage_x': 0xB5, 'absolute': 0xAD, 'absolute_x': 0xBD, 'absolute_y': 0xB9, 'indirect_x': 0xA1, 'indirect_y': 0xB1 },
  'LDX': { 'immediate': 0xA2, 'zeropage': 0xA6, 'zeropage_y': 0xB6, 'absolute': 0xAE, 'absolute_y': 0xBE },
  'LDY': { 'immediate': 0xA0, 'zeropage': 0xA4, 'zeropage_x': 0xB4, 'absolute': 0xAC, 'absolute_x': 0xBC },
  'LSR': { 'accumulator': 0x4A, 'zeropage': 0x46, 'zeropage_x': 0x56, 'absolute': 0x4E, 'absolute_x': 0x5E },
  'NOP': { 'implied': 0xEA },
  'ORA': { 'immediate': 0x09, 'zeropage': 0x05, 'zeropage_x': 0x15, 'absolute': 0x0D, 'absolute_x': 0x1D, 'absolute_y': 0x19, 'indirect_x': 0x01, 'indirect_y': 0x11 },
  'PHA': { 'implied': 0x48 },
  'PHP': { 'implied': 0x08 },
  'PLA': { 'implied': 0x68 },
  'PLP': { 'implied': 0x28 },
  'ROL': { 'accumulator': 0x2A, 'zeropage': 0x26, 'zeropage_x': 0x36, 'absolute': 0x2E, 'absolute_x': 0x3E },
  'ROR': { 'accumulator': 0x6A, 'zeropage': 0x66, 'zeropage_x': 0x76, 'absolute': 0x6E, 'absolute_x': 0x7E },
  'RTI': { 'implied': 0x40 },
  'RTS': { 'implied': 0x60 },
  'SBC': { 'immediate': 0xE9, 'zeropage': 0xE5, 'zeropage_x': 0xF5, 'absolute': 0xED, 'absolute_x': 0xFD, 'absolute_y': 0xF9, 'indirect_x': 0xE1, 'indirect_y': 0xF1 },
  'SEC': { 'implied': 0x38 },
  'SED': { 'implied': 0xF8 },
  'SEI': { 'implied': 0x78 },
  'STA': { 'zeropage': 0x85, 'zeropage_x': 0x95, 'absolute': 0x8D, 'absolute_x': 0x9D, 'absolute_y': 0x99, 'indirect_x': 0x81, 'indirect_y': 0x91 },
  'STX': { 'zeropage': 0x86, 'zeropage_y': 0x96, 'absolute': 0x8E },
  'STY': { 'zeropage': 0x84, 'zeropage_x': 0x94, 'absolute': 0x8C },
  'TAX': { 'implied': 0xAA },
  'TAY': { 'implied': 0xA8 },
  'TSX': { 'implied': 0xBA },
  'TXA': { 'implied': 0x8A },
  'TXS': { 'implied': 0x9A },
  'TYA': { 'implied': 0x98 },
};

export interface AssembledOutput {
  binary: Uint8Array;
  mapping: Record<number, string>;
  lineMapping: Record<number, number>; // Maps PC -> Line Index
  error?: string;
}

const ROM_BASE = 0x8000;

/**
 * Sources written for MACRO-10 + M6502 (Microsoft BASIC's m6502.asm) are
 * built by the MACRO-10 assembler; the 32 KB EEPROM image ($8000-$FFFF) is
 * taken from its full memory image, and the program must supply its own
 * reset vector there.
 */
function assembleMacro10Rom(source: string): AssembledOutput {
  const r = assembleMacro10(source);
  if (r.errors.length > 0) {
    const shown = r.errors.slice(0, 5).map(e => `line ${e.line + 1}: ${e.message}`).join('\n');
    const more = r.errors.length > 5 ? `\n(+${r.errors.length - 5} more)` : '';
    return { binary: new Uint8Array(0), mapping: {}, lineMapping: {}, error: `MACRO-10: ${shown}${more}` };
  }
  const binary = r.image.slice(ROM_BASE);
  for (let a = ROM_BASE; a <= 0xFFFF; a++) {
    if (!r.written[a]) binary[a - ROM_BASE] = 0xFF; // erased EEPROM
  }
  if (!r.written[0xFFFC] || !r.written[0xFFFD]) {
    return { binary: new Uint8Array(0), mapping: {}, lineMapping: {}, error: 'MACRO-10: the program does not set the reset vector at $FFFC' };
  }
  const lineMapping: Record<number, number> = {};
  for (const [pc, line] of r.lineMap) lineMapping[pc] = line;
  return { binary, mapping: {}, lineMapping };
}


// ---------------------------------------------------------------------------
// Ben Eater-style syntax
//
//   NAME = expr            constant (may use constants defined above it)
//   label:  / label        label (with or without the colon)
//   .ORG expr              set the address
//   .BYTE a, "text", ...   bytes and strings      (.DB)
//   .WORD a, b, ...        16-bit little-endian   (.DW)
//   .ASCII "text"          string                 (.TEXT)
//   .ASCIIZ "text"         string + 0
//   .RES n                 reserve n bytes (RAM variables: .ORG $0200 / X: .RES 2)
//
// Expressions: $hex, %binary, decimal, 'c' or "c", symbols and * (current
// address), joined with + and -; a leading < or > takes the low or high byte.
//
// Both passes decide every instruction's size the same way: a zero-page
// operand needs its value known when it is first seen (constants are defined
// at the top), and a forward reference is always encoded as absolute. Pass 2
// keeps the size pass 1 chose, so labels never shift between passes.
// ---------------------------------------------------------------------------

class AsmError extends Error {}

const SYMBOL_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CONST_DEF_RE = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/;
const LABEL_DEF_RE = /^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/;

type Symbols = Map<string, number>;

/** Value of an expression, or undefined while one of its symbols is unknown. */
function evaluate(expr: string, symbols: Symbols, pc: number): number | undefined {
  let s = expr.trim();
  if (!s) throw new AsmError('Missing value');
  let part: 'lo' | 'hi' | null = null;
  if (s[0] === '<' || s[0] === '>') {
    part = s[0] === '<' ? 'lo' : 'hi';
    s = s.slice(1).trim();
  }

  let total = 0;
  let unknown = false;
  let sign = 1;
  let expectTerm = true;
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ' || ch === '\t') { i++; continue; }
    if (!expectTerm) {
      if (ch !== '+' && ch !== '-') throw new AsmError(`Unexpected "${ch}" in "${expr.trim()}"`);
      sign = ch === '-' ? -1 : 1;
      expectTerm = true;
      i++;
      continue;
    }
    if (ch === '-') { sign = -sign; i++; continue; }

    let value: number | undefined;
    if (ch === '$' || ch === '%') {
      const digits = ch === '$' ? /[0-9A-Fa-f]/ : /[01]/;
      let j = i + 1;
      while (j < s.length && digits.test(s[j])) j++;
      if (j === i + 1) throw new AsmError(`Bad number in "${expr.trim()}"`);
      value = Number.parseInt(s.slice(i + 1, j), ch === '$' ? 16 : 2);
      i = j;
    } else if (/\d/.test(ch)) {
      let j = i;
      while (j < s.length && /\d/.test(s[j])) j++;
      value = Number.parseInt(s.slice(i, j), 10);
      i = j;
    } else if (ch === '"' || ch === "'") {
      if (s[i + 2] !== ch) throw new AsmError(`A character literal holds one character: ${expr.trim()}`);
      value = s.codePointAt(i + 1) ?? 0;
      i += 3;
    } else if (ch === '*') {
      value = pc;
      i++;
    } else if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
      value = symbols.get(s.slice(i, j));
      if (value === undefined) unknown = true;
      i = j;
    } else {
      throw new AsmError(`Unexpected "${ch}" in "${expr.trim()}"`);
    }
    total += sign * (value ?? 0);
    sign = 1;
    expectTerm = false;
  }
  if (expectTerm) throw new AsmError(`Incomplete expression "${expr.trim()}"`);
  if (unknown) return undefined;
  if (part === 'lo') return total & 0xFF;
  if (part === 'hi') return (total >> 8) & 0xFF;
  return total;
}

/** Remove the comment (a ";" outside quotes) and surrounding blanks. */
function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === ';') return line.slice(0, i).trim();
  }
  return line.trim();
}

/** Split a comma-separated list, keeping commas inside quotes. */
function splitList(s: string): string[] {
  const items: string[] = [];
  let quote = '';
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === ',') { items.push(s.slice(start, i).trim()); start = i + 1; }
  }
  items.push(s.slice(start).trim());
  return items.filter((x) => x !== '');
}

type Statement =
  | { kind: 'none' }
  | { kind: 'const'; name: string; expr: string }
  | { kind: 'directive'; name: string; args: string }
  | { kind: 'instr'; mnemonic: string; operand: string };

interface ParsedLine { label?: string; stmt: Statement }

function parseLine(raw: string): ParsedLine {
  let line = stripComment(raw);
  if (!line) return { stmt: { kind: 'none' } };

  const c = CONST_DEF_RE.exec(line);
  if (c) return { stmt: { kind: 'const', name: c[1], expr: c[2] } };

  let label: string | undefined;
  const l = LABEL_DEF_RE.exec(line);
  if (l) {
    label = l[1];
    line = l[2].trim();
  } else {
    // A bare label: a first word that is neither an instruction nor a directive.
    const first = line.split(/\s+/)[0];
    if (SYMBOL_RE.test(first) && !MNEMONICS.has(first.toUpperCase())) {
      label = first;
      line = line.slice(first.length).trim();
    }
  }
  if (!line) return { label, stmt: { kind: 'none' } };

  const word = line.split(/\s+/)[0];
  const rest = line.slice(word.length).trim();
  if (word.startsWith('.')) return { label, stmt: { kind: 'directive', name: word.toUpperCase(), args: rest } };
  const mnemonic = word.toUpperCase();
  if (!MNEMONICS.has(mnemonic)) throw new AsmError(`Unknown instruction "${word}"`);
  return { label, stmt: { kind: 'instr', mnemonic, operand: rest } };
}

type OperandForm =
  | { form: 'none' }
  | { form: 'accumulator' }
  | { form: 'immediate' | 'indirect' | 'indirect_x' | 'indirect_y' | 'plain' | 'x' | 'y'; expr: string };

function parseOperandForm(op: string): OperandForm {
  const s = op.trim();
  if (!s) return { form: 'none' };
  if (/^A$/i.test(s)) return { form: 'accumulator' };
  if (s.startsWith('#')) return { form: 'immediate', expr: s.slice(1) };
  let m = /^\((.+),\s*X\s*\)$/i.exec(s);
  if (m) return { form: 'indirect_x', expr: m[1] };
  m = /^\((.+)\)\s*,\s*Y$/i.exec(s);
  if (m) return { form: 'indirect_y', expr: m[1] };
  m = /^\((.+)\)$/.exec(s);
  if (m) return { form: 'indirect', expr: m[1] };
  m = /^(.+?)\s*,\s*X$/i.exec(s);
  if (m) return { form: 'x', expr: m[1] };
  m = /^(.+?)\s*,\s*Y$/i.exec(s);
  if (m) return { form: 'y', expr: m[1] };
  return { form: 'plain', expr: s };
}

const ZP_ABS: Record<'plain' | 'x' | 'y', [AddressingMode, AddressingMode]> = {
  plain: ['zeropage', 'absolute'],
  x: ['zeropage_x', 'absolute_x'],
  y: ['zeropage_y', 'absolute_y'],
};

/**
 * Size of an instruction. `value` is the operand value if known; for
 * zero-page/absolute forms the choice made here (pass 1) is kept in pass 2.
 */
function instructionSize(mnemonic: string, form: OperandForm, value: number | undefined): number {
  const ops = OPCODES[mnemonic];
  if (ops.relative) return 2;
  switch (form.form) {
    case 'none':
    case 'accumulator':
      return 1;
    case 'immediate':
    case 'indirect_x':
    case 'indirect_y':
      return 2;
    case 'indirect':
      return 3;
    default: {
      const [zp, abs] = ZP_ABS[form.form];
      if (ops[zp] !== undefined && (ops[abs] === undefined || (value !== undefined && value >= 0 && value <= 0xFF))) return 2;
      return 3;
    }
  }
}

function encodeInstruction(mnemonic: string, form: OperandForm, value: number, pc: number, size: number): number[] {
  const ops = OPCODES[mnemonic];
  const need = (mode: AddressingMode) => {
    const op = ops[mode];
    if (op === undefined) throw new AsmError(`${mnemonic} has no ${mode.replace('_', ' ')} mode`);
    return op;
  };
  const byte = (v: number) => {
    if (v < -128 || v > 0xFF) throw new AsmError(`Value $${(v >>> 0).toString(16).toUpperCase()} does not fit in a byte`);
    return v & 0xFF;
  };

  if (ops.relative) {
    if (form.form !== 'plain') throw new AsmError(`${mnemonic} takes a label`);
    const offset = value - (pc + 2);
    if (offset < -128 || offset > 127) throw new AsmError(`Branch out of range (${offset} bytes); use JMP for far jumps`);
    return [ops.relative, offset & 0xFF];
  }
  switch (form.form) {
    case 'none':
      if (ops.implied !== undefined) return [ops.implied];
      if (ops.accumulator !== undefined) return [ops.accumulator];
      throw new AsmError(`${mnemonic} needs an operand`);
    case 'accumulator':
      return [need('accumulator')];
    case 'immediate':
      return [need('immediate'), byte(value)];
    case 'indirect_x':
      return [need('indirect_x'), byte(value)];
    case 'indirect_y':
      return [need('indirect_y'), byte(value)];
    case 'indirect':
      return [need('indirect'), value & 0xFF, (value >> 8) & 0xFF];
    default: {
      const [zp, abs] = ZP_ABS[form.form];
      if (size === 2) return [need(zp), byte(value)];
      if (value < 0 || value > 0xFFFF) throw new AsmError(`Address $${(value >>> 0).toString(16).toUpperCase()} is out of range`);
      return [need(abs), value & 0xFF, (value >> 8) & 0xFF];
    }
  }
}

/** Bytes of a .BYTE / .WORD / .ASCII(Z) directive (values may be unknown in pass 1). */
function dataBytes(name: string, args: string, symbols: Symbols, pc: number, final: boolean): number[] {
  const items = splitList(args);
  const value = (expr: string) => {
    const v = evaluate(expr, symbols, pc);
    if (v === undefined) {
      if (final) throw new AsmError(`Unknown symbol in "${expr}"`);
      return 0;
    }
    return v;
  };
  const string = (item: string) => {
    const q = item[0];
    if ((q !== '"' && q !== "'") || item.at(-1) !== q || item.length < 2) return undefined;
    return Array.from(item.slice(1, -1), (ch) => ch.codePointAt(0)! & 0xFF);
  };

  const out: number[] = [];
  switch (name) {
    case '.BYTE':
    case '.DB':
      for (const item of items) {
        const str = string(item);
        if (str && str.length !== 1) out.push(...str);
        else {
          const v = str ? str[0] : value(item);
          if (final && (v < -128 || v > 0xFF)) throw new AsmError(`.BYTE value ${item} does not fit in a byte`);
          out.push(v & 0xFF);
        }
      }
      return out;
    case '.WORD':
    case '.DW':
      for (const item of items) {
        const v = value(item);
        out.push(v & 0xFF, (v >> 8) & 0xFF);
      }
      return out;
    case '.ASCII':
    case '.TEXT':
    case '.ASCIIZ': {
      for (const item of items) {
        const str = string(item);
        if (!str) throw new AsmError(`${name} expects a quoted string`);
        out.push(...str);
      }
      if (name === '.ASCIIZ') out.push(0);
      return out;
    }
    default:
      throw new AsmError(`Unknown directive ${name}`);
  }
}

export const assemble = (source: string): AssembledOutput => {
  if (isMacro10Source(source)) return assembleMacro10Rom(source);

  const binary = new Uint8Array(0x8000).fill(0xEA); // unprogrammed ROM reads as NOP
  const written = new Uint8Array(0x8000);
  const mapping: Record<number, string> = {};
  const lineMapping: Record<number, number> = {};
  const symbols: Symbols = new Map();
  const lines = source.split('\n');
  const parsed: (ParsedLine | null)[] = [];
  const sizes: number[] = [];
  const errors: string[] = [];

  const fail = (i: number, e: unknown) => {
    if (!(e instanceof AsmError)) throw e;
    errors.push(`line ${i + 1}: ${e.message}`);
  };
  const defineLabel = (i: number, name: string, value: number) => {
    if (symbols.has(name) && symbols.get(name) !== value) throw new AsmError(`"${name}" is defined twice`);
    symbols.set(name, value);
    void i;
  };

  // PASS 1: symbols and sizes.
  let pc = ROM_BASE;
  for (let i = 0; i < lines.length; i++) {
    try {
      const p = parseLine(lines[i]);
      parsed[i] = p;
      const { stmt } = p;
      if (stmt.kind === 'const') {
        const v = evaluate(stmt.expr, symbols, pc);
        if (v === undefined) throw new AsmError(`"${stmt.name}" uses a symbol that is not defined above it`);
        symbols.set(stmt.name, v);
        continue;
      }
      if (p.label) defineLabel(i, p.label, pc);
      if (stmt.kind === 'directive') {
        if (stmt.name === '.ORG') {
          const v = evaluate(stmt.args, symbols, pc);
          if (v === undefined || v < 0 || v > 0xFFFF) throw new AsmError('.ORG needs a known address');
          pc = v;
          if (p.label) symbols.set(p.label, pc);
        } else if (stmt.name === '.RES' || stmt.name === '.DS') {
          const v = evaluate(stmt.args, symbols, pc);
          if (v === undefined || v < 0) throw new AsmError(`${stmt.name} needs a known size`);
          pc += v;
        } else {
          pc += dataBytes(stmt.name, stmt.args, symbols, pc, false).length;
        }
      } else if (stmt.kind === 'instr') {
        const form = parseOperandForm(stmt.operand);
        const value = 'expr' in form ? evaluate(form.expr, symbols, pc) : undefined;
        sizes[i] = instructionSize(stmt.mnemonic, form, value);
        pc += sizes[i];
      }
    } catch (e) {
      parsed[i] = null;
      fail(i, e);
    }
  }

  // PASS 2: code.
  pc = ROM_BASE;
  const emit = (i: number, bytes: number[]) => {
    for (const b of bytes) {
      if (pc < ROM_BASE || pc > 0xFFFF) {
        throw new AsmError(`$${pc.toString(16).toUpperCase().padStart(4, '0')} is outside the ROM ($8000-$FFFF); use .RES for RAM variables`);
      }
      if (written[pc - ROM_BASE]) {
        throw new AsmError(`$${pc.toString(16).toUpperCase().padStart(4, '0')} is already used by earlier code or data (check the .ORG addresses)`);
      }
      binary[pc - ROM_BASE] = b;
      written[pc - ROM_BASE] = 1;
      pc++;
    }
    void i;
  };
  for (let i = 0; i < lines.length && errors.length < 20; i++) {
    const p = parsed[i];
    if (!p) continue;
    try {
      const { stmt } = p;
      if (stmt.kind === 'const' || stmt.kind === 'none') continue;
      if (stmt.kind === 'directive') {
        if (stmt.name === '.ORG') pc = evaluate(stmt.args, symbols, pc)!;
        else if (stmt.name === '.RES' || stmt.name === '.DS') pc += evaluate(stmt.args, symbols, pc)!;
        else emit(i, dataBytes(stmt.name, stmt.args, symbols, pc, true));
        continue;
      }
      const form = parseOperandForm(stmt.operand);
      let value = 0;
      if ('expr' in form) {
        const v = evaluate(form.expr, symbols, pc);
        if (v === undefined) {
          const name = /[A-Za-z_][A-Za-z0-9_]*/.exec(form.expr.replace(/(["']).\1/g, ''))?.[0];
          throw new AsmError(`Unknown symbol "${name ?? form.expr}"`);
        }
        value = v;
      }
      const bytes = encodeInstruction(stmt.mnemonic, form, value, pc, sizes[i]);
      lineMapping[pc] = i;
      mapping[pc] = stripComment(lines[i]);
      emit(i, bytes);
    } catch (e) {
      fail(i, e);
    }
  }

  if (errors.length > 0) {
    const shown = errors.slice(0, 5).join('\n');
    const more = errors.length > 5 ? `\n(+${errors.length - 5} more)` : '';
    return { binary: new Uint8Array(0), mapping: {}, lineMapping: {}, error: `${shown}${more}` };
  }

  // Reset vector: the program's own, or the start of the ROM.
  if (!written[0x7FFC] && !written[0x7FFD]) {
    binary[0x7FFC] = 0x00;
    binary[0x7FFD] = 0x80;
  }

  return { binary, mapping, lineMapping };
};

/**
 * Build an Atari 2600 cartridge: the source is assembled like any program
 * (code at .ORG $F000, vectors at $FFFC) and the last 4 KB of the image,
 * $F000-$FFFF, become the cartridge ROM.
 */
export const assembleCartridge = (source: string): AssembledOutput => {
  const out = assemble(source);
  if (out.error) return out;
  const fail = (error: string): AssembledOutput => ({ binary: new Uint8Array(0), mapping: {}, lineMapping: {}, error });
  const binary = out.binary.slice(0x7000);
  const reset = binary[0xFFC] | (binary[0xFFD] << 8);
  if (reset < 0xF000) return fail('A cartridge needs its code at $F000-$FFFF and the reset vector at $FFFC');
  for (const pc of Object.keys(out.lineMapping)) {
    if (Number(pc) < 0xF000) {
      return fail(`Code at $${Number(pc).toString(16).toUpperCase()} is outside the 4 KB cartridge ($F000-$FFFF)`);
    }
  }
  return { ...out, binary };
};
