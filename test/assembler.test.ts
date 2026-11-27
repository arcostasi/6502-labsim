import { describe, it, expect } from 'vitest';
import { assemble } from '../services/assembler';

const rom = (src: string) => {
  const out = assemble(src);
  expect(out.error).toBeUndefined();
  return (addr: number, n = 1) => Array.from(out.binary.subarray(addr - 0x8000, addr - 0x8000 + n));
};

describe('Ben Eater-style assembler', () => {
  it('sizes named zero-page operands the same in both passes', () => {
    // Before the fix pass 1 counted 3 bytes and pass 2 emitted 2, so every
    // label after a zero-page variable pointed one byte too far.
    const at = rom(`
PTR = $10
.ORG $8000
  STA PTR          ; 85 10
  LDA PTR,X        ; B5 10
  JMP NEXT         ; 4C 07 80
NEXT:
  LSR A            ; 4A (accumulator form takes one byte)
  JMP NEXT`);
    expect(at(0x8000, 11)).toEqual([0x85, 0x10, 0xB5, 0x10, 0x4C, 0x07, 0x80, 0x4A, 0x4C, 0x07, 0x80]);
  });

  it('keeps forward references absolute even when they turn out small', () => {
    // LATER is unknown when pass 1 sizes the LDA, so it stays absolute.
    const at = rom('.ORG $8000\n  LDA LATER\n  RTS\nLATER = $05\n');
    expect(at(0x8000, 4)).toEqual([0xAD, 0x05, 0x00, 0x60]);
    expect(assemble('.ORG $8000\n  LDA NOWHERE\n').error).toMatch(/line 2: Unknown symbol "NOWHERE"/);
  });

  it('evaluates expressions: < > + - characters and *', () => {
    const at = rom(`
MSG_AT = $8100
.ORG $8000
  LDA #<MSG_AT     ; A9 00
  LDX #>MSG_AT     ; A2 81
  LDY #"A"-10+1    ; A0 38
  CMP #"="         ; C9 3D (an "=" inside a literal is not a constant)
  STA MSG_AT+2,X   ; 9D 02 81
HERE:
  JMP *            ; 4C 0D 80`);
    expect(at(0x8000, 16)).toEqual([0xA9, 0x00, 0xA2, 0x81, 0xA0, 0x38, 0xC9, 0x3D, 0x9D, 0x02, 0x81, 0x4C, 0x0B, 0x80, 0xEA, 0xEA]);
  });

  it('assembles data directives and lets the program set its vectors', () => {
    const at = rom(`
.ORG $8000
START:
  JMP START
TEXT:
  .ASCIIZ "Hi; there"
  .BYTE "ab", $0D, %101, 7, ">"
  .WORD $1234, TEXT
.ORG $FFFC
  .WORD START, START`);
    expect(at(0x8003, 10)).toEqual([..."Hi; there"].map((c) => c.charCodeAt(0)).concat(0));
    expect(at(0x800D, 6)).toEqual([0x61, 0x62, 0x0D, 0x05, 0x07, 0x3E]);
    expect(at(0x8013, 4)).toEqual([0x34, 0x12, 0x03, 0x80]);
    expect(at(0xFFFC, 2)).toEqual([0x00, 0x80]);
  });

  it('reserves RAM with .RES without emitting anything', () => {
    const at = rom(`
.ORG $0200
COUNT: .RES 2
FLAGS: .RES 1
.ORG $8000
  INC COUNT+1      ; EE 01 02
  LDA FLAGS        ; AD 02 02`);
    expect(at(0x8000, 6)).toEqual([0xEE, 0x01, 0x02, 0xAD, 0x02, 0x02]);
  });

  it('defaults the reset vector to $8000', () => {
    const at = rom('.ORG $8000\n  NOP\n');
    expect(at(0xFFFC, 2)).toEqual([0x00, 0x80]);
  });

  it('reports errors with their line numbers', () => {
    expect(assemble('.ORG $8000\n  LDAA #1\n').error).toMatch(/line 2: Unknown instruction/);
    expect(assemble('.ORG $8000\nLOOP:\n  NOP\n' + '  NOP\n'.repeat(130) + '  BNE LOOP\n').error).toMatch(/line 134: Branch out of range/);
    expect(assemble('.ORG $8000\n  LDA #$1FF\n').error).toMatch(/line 2: .*does not fit in a byte/);
    expect(assemble('.ORG $8000\n  STX $10,X\n').error).toMatch(/line 2: STX has no/);
    expect(assemble('.ORG $0300\n  NOP\n').error).toMatch(/outside the ROM/);
    expect(assemble('.ORG $8000\n  .FOO 1\n').error).toMatch(/Unknown directive \.FOO/);
  });
});
