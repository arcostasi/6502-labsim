// ============================================================================
// MACRO-10 subset assembler for 6502 code.
//
// Microsoft wrote BASIC for the 6502 on a PDP-10, assembling it with DEC's
// MACRO-10 and a universal file (M6502) that turned 6502 mnemonics into
// macros. That file was never published, so this module re-implements both:
// the parts of MACRO-10 that m6502.asm relies on, and the M6502 opcode set.
//
// MACRO-10 features:
//   - labels `A:`, `A::`, `A:!`; assignments `A=expr`, `A==expr`
//   - expressions: numbers in the current RADIX, ^O / ^D / ^B prefixes,
//     "c" character literals, `.` (location), <...> grouping, unary + -,
//     & and ! (and / or) binding tighter than * /, which bind tighter than + -
//   - DEFINE name (args),<body> macros, with IRPC and IFDIF inside bodies
//   - IFE / IFN / IF1 / IF2 / IFDEF / IFNDEF / IFDIF / IFIDN, REPEAT
//   - ORG, BLOCK, EXP, XWD, RADIX, END, COMMENT, PRINTX
//   - listing directives (TITLE, SUBTTL, PAGE, SEARCH, SALL, XLIST, LIST,
//     .XCREF, .CREF, PURGE) are accepted and ignored
//
// M6502 conventions (from how m6502.asm uses them):
//   - mnemonics take addressing-mode suffixes: LDAI = immediate, LDADY =
//     (zp),Y, LDADX = (zp,X), JMPD = JMP (ind); `LSR A,` is accumulator mode
//   - `OP addr` / `OP addr,X` / `OP addr,Y` pick zero page when the address
//     is already known and < 256, absolute otherwise (forward references are
//     always absolute, so both passes agree on every instruction's size)
//   - EXP and bare expressions emit one byte each; ADR(x) emits a 16-bit
//     little-endian word; XWD l,r emits the byte r; DC"TEXT" emits the text
//     with bit 7 set on its last character (reserved words, error messages)
//
// Two passes, like MACRO-10. Pass 2 reports a phase error if any label moves.
// ============================================================================

export interface Macro10Error {
  /** 0-based line in the source text. */
  line: number;
  message: string;
}

export interface Macro10Result {
  /** Full 64 KB memory image. */
  image: Uint8Array;
  /** 1 where the source emitted a byte. */
  written: Uint8Array;
  /** Final symbol table (upper-case names). */
  symbols: Map<string, number>;
  /** Address of each emitted instruction -> 0-based source line. */
  lineMap: Map<number, number>;
  errors: Macro10Error[];
  /** PRINTX output, in order. */
  messages: string[];
}

type Mode = 'imp' | 'acc' | 'imm' | 'zp' | 'zpx' | 'zpy' | 'abs' | 'absx' | 'absy' | 'ind' | 'indx' | 'indy' | 'rel';

// prettier-ignore
const OPS: Record<string, Partial<Record<Mode, number>>> = {
  ADC: { imm: 0x69, zp: 0x65, zpx: 0x75, abs: 0x6D, absx: 0x7D, absy: 0x79, indx: 0x61, indy: 0x71 },
  AND: { imm: 0x29, zp: 0x25, zpx: 0x35, abs: 0x2D, absx: 0x3D, absy: 0x39, indx: 0x21, indy: 0x31 },
  ASL: { acc: 0x0A, zp: 0x06, zpx: 0x16, abs: 0x0E, absx: 0x1E },
  BCC: { rel: 0x90 }, BCS: { rel: 0xB0 }, BEQ: { rel: 0xF0 }, BMI: { rel: 0x30 },
  BNE: { rel: 0xD0 }, BPL: { rel: 0x10 }, BVC: { rel: 0x50 }, BVS: { rel: 0x70 },
  BIT: { zp: 0x24, abs: 0x2C },
  BRK: { imp: 0x00 }, CLC: { imp: 0x18 }, CLD: { imp: 0xD8 }, CLI: { imp: 0x58 }, CLV: { imp: 0xB8 },
  CMP: { imm: 0xC9, zp: 0xC5, zpx: 0xD5, abs: 0xCD, absx: 0xDD, absy: 0xD9, indx: 0xC1, indy: 0xD1 },
  CPX: { imm: 0xE0, zp: 0xE4, abs: 0xEC },
  CPY: { imm: 0xC0, zp: 0xC4, abs: 0xCC },
  DEC: { zp: 0xC6, zpx: 0xD6, abs: 0xCE, absx: 0xDE },
  DEX: { imp: 0xCA }, DEY: { imp: 0x88 },
  EOR: { imm: 0x49, zp: 0x45, zpx: 0x55, abs: 0x4D, absx: 0x5D, absy: 0x59, indx: 0x41, indy: 0x51 },
  INC: { zp: 0xE6, zpx: 0xF6, abs: 0xEE, absx: 0xFE },
  INX: { imp: 0xE8 }, INY: { imp: 0xC8 },
  JMP: { abs: 0x4C, ind: 0x6C },
  JSR: { abs: 0x20 },
  LDA: { imm: 0xA9, zp: 0xA5, zpx: 0xB5, abs: 0xAD, absx: 0xBD, absy: 0xB9, indx: 0xA1, indy: 0xB1 },
  LDX: { imm: 0xA2, zp: 0xA6, zpy: 0xB6, abs: 0xAE, absy: 0xBE },
  LDY: { imm: 0xA0, zp: 0xA4, zpx: 0xB4, abs: 0xAC, absx: 0xBC },
  LSR: { acc: 0x4A, zp: 0x46, zpx: 0x56, abs: 0x4E, absx: 0x5E },
  NOP: { imp: 0xEA },
  ORA: { imm: 0x09, zp: 0x05, zpx: 0x15, abs: 0x0D, absx: 0x1D, absy: 0x19, indx: 0x01, indy: 0x11 },
  PHA: { imp: 0x48 }, PHP: { imp: 0x08 }, PLA: { imp: 0x68 }, PLP: { imp: 0x28 },
  ROL: { acc: 0x2A, zp: 0x26, zpx: 0x36, abs: 0x2E, absx: 0x3E },
  ROR: { acc: 0x6A, zp: 0x66, zpx: 0x76, abs: 0x6E, absx: 0x7E },
  RTI: { imp: 0x40 }, RTS: { imp: 0x60 },
  SBC: { imm: 0xE9, zp: 0xE5, zpx: 0xF5, abs: 0xED, absx: 0xFD, absy: 0xF9, indx: 0xE1, indy: 0xF1 },
  SEC: { imp: 0x38 }, SED: { imp: 0xF8 }, SEI: { imp: 0x78 },
  STA: { zp: 0x85, zpx: 0x95, abs: 0x8D, absx: 0x9D, absy: 0x99, indx: 0x81, indy: 0x91 },
  STX: { zp: 0x86, zpy: 0x96, abs: 0x8E },
  STY: { zp: 0x84, zpx: 0x94, abs: 0x8C },
  TAX: { imp: 0xAA }, TAY: { imp: 0xA8 }, TSX: { imp: 0xBA },
  TXA: { imp: 0x8A }, TXS: { imp: 0x9A }, TYA: { imp: 0x98 },
};

/** Resolve a mnemonic (with M6502 suffix) to its base opcode set and forced mode. */
function resolveOp(name: string): { ops: Partial<Record<Mode, number>>; forced?: Mode } | null {
  if (OPS[name]) return { ops: OPS[name] };
  if (name.length === 4 && name.endsWith('I') && OPS[name.slice(0, 3)]?.imm !== undefined) {
    return { ops: OPS[name.slice(0, 3)], forced: 'imm' };
  }
  if (name.length === 5 && name.endsWith('DY') && OPS[name.slice(0, 3)]?.indy !== undefined) {
    return { ops: OPS[name.slice(0, 3)], forced: 'indy' };
  }
  if (name.length === 5 && name.endsWith('DX') && OPS[name.slice(0, 3)]?.indx !== undefined) {
    return { ops: OPS[name.slice(0, 3)], forced: 'indx' };
  }
  if (name === 'JMPD') return { ops: OPS.JMP, forced: 'ind' };
  return null;
}

const IGNORED = new Set(['TITLE', 'SUBTTL', 'PAGE', 'SEARCH', 'SALL', 'XALL', 'LALL', 'XLIST', 'LIST', '.XCREF', '.CREF', 'PURGE', 'NOSYM']);

// MACRO-10 keeps symbols in SIXBIT, one 36-bit word: only the first six
// characters are significant (m6502.asm references RESTORE for label RESTOR).
const sixbit = (name: string) => name.toUpperCase().slice(0, 6);

const isSymStart = (c: string) => /[A-Za-z.$%]/.test(c);
const isSymChar = (c: string) => /[A-Za-z0-9.$%]/.test(c);
const isBlank = (c: string) => c === ' ' || c === '\t' || c === '\f' || c === '\r';

interface MacroDef { params: string[]; body: string }

class AsmError extends Error {}

/** Index of the `>` matching the `<` at `open`, or -1. */
function matchBracket(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === '<') depth++;
    else if (c === '>') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Statement text up to the end of line, without the comment. */
function lineContent(text: string, pos: number, to = text.length): { content: string; next: number } {
  let i = pos;
  let quote = false;
  let commentAt = -1;
  for (; i < to && text[i] !== '\n'; i++) {
    const c = text[i];
    if (c === '"') quote = !quote;
    else if (c === ';' && !quote && commentAt < 0) commentAt = i;
  }
  const end = commentAt >= 0 ? commentAt : i;
  return { content: text.slice(pos, end), next: i < to ? i + 1 : i };
}

/** Split on commas at bracket/paren depth 0, outside quotes. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = false;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') quote = !quote;
    else if (quote) continue;
    else if (c === '<' || c === '(') depth++;
    else if (c === '>' || c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const symRe = (name: string) => new RegExp(`(?<![A-Za-z0-9.$%])${escapeRe(name)}(?![A-Za-z0-9.$%])`, 'gi');

export class Macro10Assembler {
  private readonly source: string;
  private readonly lineStarts: number[] = [0];

  private pass = 1;
  private loc = 0;
  private stmtLoc = 0;
  private radix = 10;
  private ended = false;
  private curLine = 0;
  private macros = new Map<string, MacroDef>();
  private symbols = new Map<string, number>();
  private labelPass1 = new Map<string, number>();
  private definedThisPass = new Set<string>();
  private labelsThisPass = new Set<string>();
  private gensym = 0;

  private image = new Uint8Array(0x10000);
  private written = new Uint8Array(0x10000);
  private lineMap = new Map<number, number>();
  private errors: Macro10Error[] = [];
  private messages: string[] = [];

  constructor(source: string) {
    this.source = source.replace(/\r\n?/g, '\n');
    for (let i = 0; i < this.source.length; i++) {
      if (this.source[i] === '\n') this.lineStarts.push(i + 1);
    }
  }

  assemble(): Macro10Result {
    for (this.pass = 1; this.pass <= 2; this.pass++) {
      this.loc = 0;
      this.radix = 10;
      this.ended = false;
      this.macros.clear();
      this.definedThisPass.clear();
      this.labelsThisPass.clear();
      this.gensym = 0;
      this.processText(this.source, 0, 0);
      // Pass 1 errors are mostly forward references; pass 2 re-reports every
      // real problem with final symbol values, so only its errors are kept.
      if (this.pass === 1) this.errors = [];
    }
    return {
      image: this.image,
      written: this.written,
      symbols: new Map(this.symbols),
      lineMap: this.lineMap,
      errors: this.errors,
      messages: this.messages,
    };
  }

  // --------------------------------------------------------------------------
  // Text processing
  // --------------------------------------------------------------------------

  private lineOf(absPos: number): number {
    let lo = 0;
    let hi = this.lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.lineStarts[mid] <= absPos) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /**
   * Process `text`. When `base` is non-null, `text` is the whole source and
   * positions map to source lines; otherwise every statement is attributed to
   * `fixedLine` (macro expansions belong to the line that invoked them).
   */
  private processText(text: string, base: number | null, fixedLine: number, from = 0, to = text.length) {
    let pos = from;
    while (pos < to && !this.ended) {
      this.curLine = base !== null ? this.lineOf(base + pos) : fixedLine;
      try {
        pos = this.statement(text, pos, to, base, fixedLine);
      } catch (e) {
        if (!(e instanceof AsmError)) throw e;
        this.error(e.message);
        pos = lineContent(text, pos, to).next;
      }
    }
  }

  private skipBlanks(text: string, pos: number, to: number): number {
    while (pos < to && isBlank(text[pos])) pos++;
    return pos;
  }

  private readSym(text: string, pos: number): { name: string; next: number } {
    let i = pos;
    while (i < text.length && isSymChar(text[i])) i++;
    return { name: text.slice(pos, i).toUpperCase(), next: i };
  }

  /** Expect `<body>` at pos (after optional blanks); returns body range. */
  private bracketBody(text: string, pos: number, to: number): { start: number; end: number; next: number } {
    pos = this.skipBlanks(text, pos, to);
    if (text[pos] !== '<') throw new AsmError('Expected "<"');
    const close = matchBracket(text, pos);
    if (close < 0 || close >= to) throw new AsmError('Unbalanced "<"');
    return { start: pos + 1, end: close, next: close + 1 };
  }

  /** Text from pos up to a top-level comma (for conditional expressions). */
  private untilComma(text: string, pos: number, to: number): { expr: string; next: number } {
    let depth = 0;
    let quote = false;
    for (let i = pos; i < to; i++) {
      const c = text[i];
      if (c === '"') quote = !quote;
      else if (quote) continue;
      else if (c === '<') depth++;
      else if (c === '>') depth--;
      else if (c === ',' && depth === 0) return { expr: text.slice(pos, i), next: i + 1 };
      else if (c === '\n' || c === ';') break;
    }
    throw new AsmError('Expected ","');
  }

  // eslint-disable-next-line sonarjs/cognitive-complexity
  private statement(text: string, pos: number, to: number, base: number | null, fixedLine: number): number {
    pos = this.skipBlanks(text, pos, to);
    if (pos >= to) return to;
    if (text[pos] === '\n') return pos + 1;
    if (text[pos] === ';') return lineContent(text, pos, to).next;
    this.stmtLoc = this.loc;

    // Labels (possibly several) and assignments.
    for (;;) {
      if (!isSymStart(text[pos])) break;
      const { name, next } = this.readSym(text, pos);
      if (text[next] === ':') {
        let p = next + 1;
        if (text[p] === ':') p++;
        if (text[p] === '!') p++;
        this.defineLabel(sixbit(name));
        pos = this.skipBlanks(text, p, to);
        if (pos >= to) return to;
        if (text[pos] === '\n') return pos + 1;
        if (text[pos] === ';') return lineContent(text, pos, to).next;
        continue;
      }
      const afterName = this.skipBlanks(text, next, to);
      if (text[afterName] === '=') {
        let p = afterName + 1;
        if (text[p] === '=') p++;
        if (text[p] === ':') p++;
        const { content, next: nl } = lineContent(text, p, to);
        this.assign(sixbit(name), this.evaluate(content).value);
        return Math.min(nl, to);
      }
      break;
    }

    // Keyword.
    if (isSymStart(text[pos])) {
      const { name, next } = this.readSym(text, pos);
      const after = next;

      switch (name) {
        case 'IFE': case 'IFN': case 'IFG': case 'IFL': case 'IFGE': case 'IFLE': {
          const { expr, next: p } = this.untilComma(text, after, to);
          const v = this.evaluate(expr).value;
          const body = this.bracketBody(text, p, to);
          const take = name === 'IFE' ? v === 0 : name === 'IFN' ? v !== 0
            : name === 'IFG' ? v > 0 : name === 'IFL' ? v < 0 : name === 'IFGE' ? v >= 0 : v <= 0;
          if (take) this.processText(text, base, fixedLine, body.start, body.end);
          return body.next;
        }
        case 'IF1': case 'IF2': {
          let p = this.skipBlanks(text, after, to);
          if (text[p] === ',') p++;
          const body = this.bracketBody(text, p, to);
          if ((name === 'IF1') === (this.pass === 1)) this.processText(text, base, fixedLine, body.start, body.end);
          return body.next;
        }
        case 'IFDEF': case 'IFNDEF': {
          const { expr, next: p } = this.untilComma(text, after, to);
          const sym = sixbit(expr.trim());
          const body = this.bracketBody(text, p, to);
          const defined = this.symbols.has(sym) && (this.pass === 2 || this.definedThisPass.has(sym));
          if ((name === 'IFDEF') === defined) this.processText(text, base, fixedLine, body.start, body.end);
          return body.next;
        }
        case 'IFDIF': case 'IFIDN': {
          const a = this.bracketBody(text, after, to);
          const b = this.bracketBody(text, a.next, to);
          let p = this.skipBlanks(text, b.next, to);
          if (text[p] !== ',') throw new AsmError('Expected ","');
          p++;
          const body = this.bracketBody(text, p, to);
          const same = text.slice(a.start, a.end) === text.slice(b.start, b.end);
          if ((name === 'IFIDN') === same) this.processText(text, base, fixedLine, body.start, body.end);
          return body.next;
        }
        case 'REPEAT': {
          const { expr, next: p } = this.untilComma(text, after, to);
          const n = this.evaluate(expr).value;
          const body = this.bracketBody(text, p, to);
          for (let i = 0; i < n; i++) this.processText(text, base, fixedLine, body.start, body.end);
          return body.next;
        }
        case 'DEFINE': {
          let p = this.skipBlanks(text, after, to);
          const def = this.readSym(text, p);
          p = this.skipBlanks(text, def.next, to);
          let params: string[] = [];
          if (text[p] === '(') {
            const close = text.indexOf(')', p);
            params = text.slice(p + 1, close).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
            p = this.skipBlanks(text, close + 1, to);
          }
          if (text[p] === ',') p++;
          const body = this.bracketBody(text, p, to);
          this.macros.set(sixbit(def.name), { params, body: text.slice(body.start, body.end) });
          return body.next;
        }
        case 'COMMENT': {
          const p = this.skipBlanks(text, after, to);
          const delim = text[p];
          const close = text.indexOf(delim, p + 1);
          if (close < 0) throw new AsmError('Unterminated COMMENT');
          return lineContent(text, close + 1, to).next;
        }
      }

      // Everything else is a one-line statement.
      const { content, next: nl } = lineContent(text, after, to);
      const rest = content;
      const nextPos = Math.min(nl, to);

      const macro = this.macros.get(sixbit(name));
      if (macro) {
        const expansion = this.expandMacro(macro, rest);
        this.processText(expansion, null, this.curLine);
        return nextPos;
      }
      if (IGNORED.has(name)) return nextPos;
      switch (name) {
        case 'PRINTX': if (this.pass === 1) this.messages.push(rest.trim()); return nextPos;
        case 'RADIX': this.radix = parseInt(rest.trim(), 10); return nextPos;
        case 'END': this.ended = true; return nextPos;
        case 'ORG': this.loc = this.evaluate(rest).value & 0xFFFF; return nextPos;
        case 'BLOCK': this.loc = (this.loc + this.evaluate(rest).value) & 0xFFFF; return nextPos;
        case 'EXP':
          for (const e of splitTop(rest)) if (e.trim()) this.emit(this.evaluate(e).value);
          return nextPos;
        case 'XWD': {
          const parts = splitTop(rest);
          if (parts.length !== 2) throw new AsmError('XWD needs two halves');
          this.emit(this.evaluate(parts[1]).value);
          return nextPos;
        }
        case 'ADR': {
          const v = this.evaluate(stripParens(rest)).value;
          this.emit(v & 0xFF);
          this.emit((v >> 8) & 0xFF);
          return nextPos;
        }
        case 'DC': {
          const str = parseString(stripParens(rest));
          for (let i = 0; i < str.length; i++) {
            const c = str.charCodeAt(i) & 0x7F;
            this.emit(i === str.length - 1 ? c | 0x80 : c);
          }
          return nextPos;
        }
      }
      const op = resolveOp(name);
      if (op) {
        this.instruction(name, op.ops, op.forced, rest);
        return nextPos;
      }
      // An unknown leading symbol: the line is an expression list (data).
      this.dataLine(lineContent(text, pos, to).content);
      return nextPos;
    }

    // Data line starting with a number, "c", <expr>, sign or `.`.
    const { content, next: nl } = lineContent(text, pos, to);
    this.dataLine(content);
    return Math.min(nl, to);
  }

  private dataLine(content: string) {
    for (const e of splitTop(content)) if (e.trim()) this.emit(this.evaluate(e).value);
  }

  // --------------------------------------------------------------------------
  // Macros
  // --------------------------------------------------------------------------

  private expandMacro(def: MacroDef, argText: string): string {
    const args = parseMacroArgs(argText);
    const values = new Map<string, string>();
    def.params.forEach((p, i) => {
      let v = args[i] ?? '';
      if (!v && p.startsWith('%')) v = `..${(++this.gensym).toString().padStart(4, '0')}`;
      values.set(p, v);
    });

    // IRPC dummy,<body> repeats body once per character of the argument.
    // Expanded first, so the generated text is not substituted again.
    const out: string[] = [];
    const body = def.body;
    const irpcRe = /IRPC\s+([A-Za-z0-9.$%]+)\s*,\s*</gi;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = irpcRe.exec(body))) {
      const dummy = m[1].toUpperCase();
      const open = m.index + m[0].length - 1;
      const close = matchBracket(body, open);
      if (close < 0 || !values.has(dummy)) continue;
      out.push(this.substitute(body.slice(last, m.index), values));
      const inner = body.slice(open + 1, close);
      const chars = values.get(dummy)!;
      for (const ch of chars) out.push(inner.replace(symRe(dummy), ch) + '\n');
      last = close + 1;
      irpcRe.lastIndex = last;
    }
    out.push(this.substitute(body.slice(last), values));
    return out.join('');
  }

  private substitute(text: string, values: Map<string, string>): string {
    let t = text;
    for (const [name, value] of values) t = t.replace(symRe(name), () => value);
    return t;
  }

  // --------------------------------------------------------------------------
  // Symbols and output
  // --------------------------------------------------------------------------

  private defineLabel(name: string) {
    const value = this.stmtLoc = this.loc;
    if (this.labelsThisPass.has(name) && this.symbols.get(name) !== value) {
      this.error(`Multiply defined label ${name}`);
    }
    if (this.pass === 1) this.labelPass1.set(name, value);
    else if (this.labelPass1.has(name) && this.labelPass1.get(name) !== value) {
      this.error(`Phase error: ${name} moved from $${hex(this.labelPass1.get(name)!)} to $${hex(value)}`);
    }
    this.labelsThisPass.add(name);
    this.assign(name, value);
  }

  private assign(name: string, value: number) {
    this.symbols.set(name, value);
    this.definedThisPass.add(name);
  }

  private emit(value: number) {
    if (this.pass === 2) {
      this.image[this.loc] = value & 0xFF;
      this.written[this.loc] = 1;
    }
    this.loc = (this.loc + 1) & 0xFFFF;
  }

  private error(message: string) {
    if (this.errors.length < 200) this.errors.push({ line: this.curLine, message });
  }

  // --------------------------------------------------------------------------
  // Instructions
  // --------------------------------------------------------------------------

  // eslint-disable-next-line sonarjs/cognitive-complexity
  private instruction(name: string, ops: Partial<Record<Mode, number>>, forced: Mode | undefined, operandText: string) {
    let operand = operandText.trim().replace(/,+\s*$/, '').trim();
    const at = this.loc;
    const opcodeAt = (mode: Mode): number => {
      const code = ops[mode];
      if (code === undefined) throw new AsmError(`${name} has no ${mode} mode`);
      return code;
    };
    if (this.pass === 2) this.lineMap.set(at, this.curLine);

    if (forced === 'imm') {
      this.emit(opcodeAt('imm'));
      this.emit(this.evaluate(operand).value);
      return;
    }
    if (forced === 'indy' || forced === 'indx') {
      this.emit(opcodeAt(forced));
      this.emit(this.evaluate(operand).value);
      return;
    }
    if (forced === 'ind') {
      const v = this.evaluate(operand).value;
      this.emit(opcodeAt('ind'));
      this.emit(v);
      this.emit(v >> 8);
      return;
    }
    if (ops.rel !== undefined) {
      const { value } = this.evaluate(operand);
      const offset = value - (at + 2);
      if (this.pass === 2 && (offset < -128 || offset > 127)) {
        throw new AsmError(`Branch out of range (${offset})`);
      }
      this.emit(ops.rel);
      this.emit(offset & 0xFF);
      return;
    }
    if (operand === '' || (operand.toUpperCase() === 'A' && ops.acc !== undefined)) {
      if (ops.acc !== undefined) { this.emit(ops.acc); return; }
      this.emit(opcodeAt('imp'));
      return;
    }

    let index: 'X' | 'Y' | null = null;
    const idx = /^(.*?),\s*([XY])$/i.exec(operand);
    if (idx && splitTop(operand).length === 2) {
      operand = idx[1];
      index = idx[2].toUpperCase() as 'X' | 'Y';
    }
    const { value, forward } = this.evaluate(operand);
    const zpMode: Mode = index === 'X' ? 'zpx' : index === 'Y' ? 'zpy' : 'zp';
    const absMode: Mode = index === 'X' ? 'absx' : index === 'Y' ? 'absy' : 'abs';
    if (!forward && value >= 0 && value < 0x100 && ops[zpMode] !== undefined) {
      this.emit(ops[zpMode]!);
      this.emit(value);
      return;
    }
    this.emit(opcodeAt(absMode));
    this.emit(value);
    this.emit(value >> 8);
  }

  // --------------------------------------------------------------------------
  // Expressions
  // --------------------------------------------------------------------------

  /** Evaluate an expression; `forward` is true if it used a symbol not yet defined in this pass. */
  evaluate(text: string): { value: number; forward: boolean } {
    const p = new ExprParser(text, this);
    const value = p.parse();
    return { value: value | 0, forward: p.forward };
  }

  lookup(name: string): { value: number; forward: boolean } {
    const known = this.symbols.has(name);
    const forward = !this.definedThisPass.has(name);
    if (!known) {
      if (this.pass === 2) throw new AsmError(`Undefined symbol ${name}`);
      this.errors.push({ line: this.curLine, message: `Undefined symbol ${name}` });
      return { value: 0, forward: true };
    }
    return { value: this.symbols.get(name)!, forward };
  }

  get location(): number { return this.stmtLoc; }
  get currentRadix(): number { return this.radix; }
}

const hex = (v: number) => v.toString(16).toUpperCase().padStart(4, '0');

function stripParens(s: string): string {
  const t = s.trim();
  if (t.startsWith('(') && t.endsWith(')')) return t.slice(1, -1);
  return t;
}

function parseString(s: string): string {
  const t = s.trim();
  if (!t.startsWith('"')) throw new AsmError('Expected a quoted string');
  const close = t.indexOf('"', 1);
  if (close < 0) throw new AsmError('Unterminated string');
  return t.slice(1, close);
}

function parseMacroArgs(text: string): string[] {
  let t = text.replace(/^[ \t]+/, '');
  if (t === '') return [];
  if (t.startsWith('"')) {
    // DT"TEXT" / DCI"WORD": the whole quoted string is the single argument.
    const close = t.indexOf('"', 1);
    return [t.slice(0, close + 1)];
  }
  if (t.startsWith('(')) {
    let depth = 0;
    for (let i = 0; i < t.length; i++) {
      if (t[i] === '(') depth++;
      else if (t[i] === ')' && --depth === 0) { t = t.slice(1, i); break; }
    }
  }
  return splitTop(t).map(a => {
    const s = a.trim();
    if (s.startsWith('<') && matchBracket(s, 0) === s.length - 1) return s.slice(1, -1);
    return s;
  });
}

class ExprParser {
  private pos = 0;
  forward = false;
  constructor(private readonly s: string, private readonly asm: Macro10Assembler) {}

  parse(): number {
    const v = this.sum();
    this.blank();
    if (this.pos < this.s.length) throw new AsmError(`Bad expression "${this.s.trim()}"`);
    return v;
  }

  private blank() { while (this.pos < this.s.length && isBlank(this.s[this.pos])) this.pos++; }
  private peek() { this.blank(); return this.s[this.pos]; }

  private sum(): number {
    let v = this.product();
    for (;;) {
      const c = this.peek();
      if (c === '+') { this.pos++; v += this.product(); }
      else if (c === '-') { this.pos++; v -= this.product(); }
      else return v;
    }
  }

  private product(): number {
    let v = this.logical();
    for (;;) {
      const c = this.peek();
      if (c === '*') { this.pos++; v *= this.logical(); }
      else if (c === '/') {
        this.pos++;
        const d = this.logical();
        if (d === 0) throw new AsmError('Division by zero');
        v = Math.trunc(v / d);
      } else return v;
    }
  }

  private logical(): number {
    let v = this.unary();
    for (;;) {
      const c = this.peek();
      if (c === '&') { this.pos++; v &= this.unary(); }
      else if (c === '!') { this.pos++; v |= this.unary(); }
      else return v;
    }
  }

  private unary(): number {
    const c = this.peek();
    if (c === '-') { this.pos++; return -this.unary(); }
    if (c === '+') { this.pos++; return this.unary(); }
    return this.primary();
  }

  // eslint-disable-next-line sonarjs/cognitive-complexity
  private primary(): number {
    const s = this.s;
    const c = this.peek();
    if (c === undefined) throw new AsmError('Missing operand');
    if (c === '<') {
      this.pos++;
      const v = this.sum();
      if (this.peek() !== '>') throw new AsmError('Expected ">"');
      this.pos++;
      return v;
    }
    if (c === '"') {
      const close = s.indexOf('"', this.pos + 1);
      if (close < 0) throw new AsmError('Unterminated character literal');
      let v = 0;
      for (const ch of s.slice(this.pos + 1, close)) v = v * 128 + (ch.charCodeAt(0) & 0x7F);
      this.pos = close + 1;
      return v;
    }
    if (c === '^') {
      const kind = s[this.pos + 1]?.toUpperCase();
      const radix = kind === 'O' ? 8 : kind === 'D' ? 10 : kind === 'B' ? 2 : 0;
      if (!radix) throw new AsmError(`Unknown radix prefix ^${kind}`);
      this.pos += 2;
      return this.number(radix);
    }
    if (/[0-9]/.test(c)) return this.number(this.asm.currentRadix);
    if (c === '.' && !isSymChar(s[this.pos + 1] ?? ' ')) {
      this.pos++;
      return this.asm.location;
    }
    if (isSymStart(c)) {
      let i = this.pos;
      while (i < s.length && isSymChar(s[i])) i++;
      const name = sixbit(s.slice(this.pos, i));
      this.pos = i;
      if (s.startsWith('##', this.pos)) this.pos += 2; // external marker
      const r = this.asm.lookup(name);
      if (r.forward) this.forward = true;
      return r.value;
    }
    throw new AsmError(`Unexpected "${c}" in expression`);
  }

  private number(radix: number): number {
    const s = this.s;
    let i = this.pos;
    while (i < s.length && /[0-9]/.test(s[i])) i++;
    const digits = s.slice(this.pos, i);
    if (!digits) throw new AsmError('Expected digits');
    this.pos = i;
    // Like MACRO-10, digits 8 and 9 are tolerated in octal and simply weigh
    // their face value (`8*ADDPRC+230` under RADIX 8 is 8*ADDPRC + 152).
    let v = 0;
    for (const d of digits) v = v * radix + (d.charCodeAt(0) - 48);
    return v;
  }
}

/** True for sources written for MACRO-10 + M6502 (Microsoft's m6502.asm style). */
export function isMacro10Source(source: string): boolean {
  return /^\s*SEARCH\s+M6502\b/im.test(source);
}

export function assembleMacro10(source: string): Macro10Result {
  return new Macro10Assembler(source).assemble();
}
