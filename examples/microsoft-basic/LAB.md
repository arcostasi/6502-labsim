# Microsoft BASIC M6502 1.1 in the 6502 Lab

This folder holds Microsoft's original 1978 source for **BASIC for the 6502**,
as published by Microsoft at
[github.com/microsoft/BASIC-M6502](https://github.com/microsoft/BASIC-M6502),
and a port of it to this laboratory's machine. The interpreter is **built from
that source inside the simulator** and runs on the **MC6845 CRTC** screen.

| File | What it is |
|---|---|
| `m6502.asm` | Microsoft's source, **unchanged** (upstream commit `7460af2`, CRLF line endings kept). |
| `LICENSE` | Microsoft's MIT license for the source, **unchanged**. |
| `README.md` | Microsoft's README, **unchanged**. |
| `m6502-lab.asm` | The source with a new target for the lab (`REALIO=6`). Every added line is marked `[LAB]`. |
| `m6502-lab.patch` | Unified diff from `m6502.asm` to `m6502-lab.asm`: 310 lines added, 1 changed. |
| `LAB.md` | This document. |

`.gitattributes` at the project root keeps these files byte-for-byte, so
`m6502.asm`, `LICENSE` and `README.md` can be compared directly with upstream.

---

## Running it

1. In the example selector, pick **Microsoft BASIC 1.1 (1978)**. The source is
   loaded into the editor and assembled by the lab's MACRO-10 assembler, and
   the 32 KB EEPROM image is loaded at `$8000`. The clock is set to **1 MHz**.
2. Press **RUN**. `MEMORY SIZE?` appears on the 6845 CRTC screen.
3. **Click the CRTC screen** and type. Keys go to the 6551 ACIA, where BASIC
   reads them. The ACIA serial terminal works as a second terminal: it shows
   a copy of the output, and you can type there too.
4. Press **Enter** at `MEMORY SIZE?` (BASIC sizes RAM itself, up to `$3FFF`)
   and at `TERMINAL WIDTH?` (80 columns). BASIC answers with
   `15871 BYTES FREE`, its banner and `OK`.

```basic
10 FOR I=1 TO 10
20 PRINT I, I*I, SQR(I)
30 NEXT
RUN
```

Things that work as they did in 1978:

- Keywords are upper case only. Lower-case letters are folded to upper case
  as you type.
- **Backspace** erases the last character. BASIC itself uses `_` for that and
  `@` to cancel the whole line, the teletype conventions of the time.
- **Ctrl-C** stops a running program (`BREAK IN 20`). `CONT` resumes it.
- Answer `A` to `MEMORY SIZE?` to see the authors' credit.
- `GET A$` waits for one key. There is no `LOAD`/`SAVE`: the source only
  provides those for the KIM-1 cassette and the Commodore PET.

---

## The lab target (`REALIO=6`)

Microsoft's source builds for several machines, selected by `REALIO`
(`4` = Apple II, `3` = Commodore PET, `2` = OSI, `1` = KIM-1, `0` = the PDP-10
simulator). Each one supplies the same few machine-dependent pieces; the port
adds a sixth target with these pieces written for this simulator.

### Memory map

| Range | Use |
|---|---|
| `$0000-$00FF` | Page zero: BASIC's variables, the `CHRGET` routine, and 4 bytes for the screen driver (`$E0-$E3`). |
| `$0100-$01FF` | Stack. |
| `$0200-$3FFF` | BASIC program, variables and strings (15,871 bytes free). |
| `$4000-$47FF` | Video RAM scanned by the 6845. Memory sizing stops here. |
| `$4800-$4801` | MC6845 CRTC address and data registers. |
| `$5000-$5003` | 6551 ACIA (keyboard in, copy of the output out). |
| `$8000-$A1F3` | BASIC and the lab I/O routines in the EEPROM (about 8.5 KB). |
| `$FFFA-$FFFF` | NMI, RESET and IRQ vectors. |

### What the port adds

1. `REALIO=6` and its configuration block: ROM at `$8000`, programs from
   `$0200`, 80 columns, `ROR` available.
2. `LABPTR`, `LABCX` and `LABKEY` in page zero for the screen driver.
3. `INCHR` reads a key through `LABIN`: wait for the ACIA, fold to upper
   case, echo it, and turn Backspace/Delete into BASIC's `_`.
4. `ISCNTC`, called between statements, polls the ACIA for Ctrl-C. Any other
   key is kept in `LABKEY` for the next `INCHR`, so typing ahead while a
   program runs loses nothing. The OSI version throws those keys away.
5. Memory sizing stops at `$4000`, so video RAM and I/O are never mistaken
   for free memory.
6. The banner `6502 LAB BASIC V1.1` and a `PRINTX 6502 LAB` build message.
7. The I/O section, placed just before `LASTWR`:
   - `LABRST`, the reset entry: programs the ACIA, loads the 6845 registers
     (80×25, 8-line characters, blinking underline cursor), clears the screen
     and jumps to Microsoft's `INIT`.
   - `OUTCH`: a small terminal on the 6845 (printable characters, CR, LF,
     Backspace, scrolling). It moves the **6845 hardware cursor** (R14/R15)
     with the text and sends every character to the ACIA as well. It keeps
     A, X and Y, as `OUTDO` requires.
   - `CZGETL` for `GET`.
8. The 6502 vectors at `$FFFA`.

Microsoft's own code is not modified: only one line changes, `REALIO=4` to
`REALIO=6`. To review the port, read `m6502-lab.patch`, or regenerate it with:

```sh
git diff --no-index examples/microsoft-basic/m6502.asm examples/microsoft-basic/m6502-lab.asm
```

---

## How the source is assembled

Microsoft developed BASIC on a PDP-10 with DEC's **MACRO-10** assembler. The
6502 instructions were MACRO-10 macros, kept in a separate file (`SEARCH
M6502`) that was not published. The lab's assembler,
[`services/macro10.ts`](../../services/macro10.ts), implements both: the
MACRO-10 features the source uses and the 6502 instruction set as `M6502`
defined it. `assemble()` uses it automatically for any source containing
`SEARCH M6502`.

MACRO-10 features:

- `DEFINE` macros with arguments, including `IRPC` and `IFDIF` in macro bodies
  (`DT"TEXT"` is built that way).
- Conditional assembly: `IFE`, `IFN`, `IF1`, `IF2`, `IFDEF`, `IFNDEF`,
  `IFDIF`, `IFIDN`. Bodies are `<...>` blocks that can span many lines.
- `REPEAT`, `ORG`, `BLOCK`, `EXP`, `XWD`, `RADIX`, `END`, `COMMENT`,
  `PRINTX`. Listing directives (`TITLE`, `SUBTTL`, `PAGE`, ...) are accepted
  and ignored.
- Expressions in the current radix with `^O`, `^D`, `^B` prefixes, `"c"`
  characters, `.` for the location counter and `<...>` grouping. `&` and `!`
  (and, or) bind tighter than `*` and `/`, which bind tighter than `+` and `-`.
- Only the **first six characters** of a symbol count: the source uses
  `RESTORE` for the label `RESTOR`.
- In `RADIX 8`, the digits 8 and 9 keep their face value. The math package's
  `8*ADDPRC+230` relies on this.

`M6502` conventions:

- Addressing modes are suffixes: `LDAI` is immediate, `LDADY` is `(zp),Y`,
  `LDADX` is `(zp,X)`, `JMPD` is `JMP (ind)`. `LSR A,` is accumulator mode.
- `LDA addr`, `LDA addr,X` and so on use zero page when the address is
  already known and below 256. Forward references are always absolute, so
  both passes agree on every instruction's size.
- `EXP` and bare expressions emit bytes, `ADR(x)` emits a little-endian word,
  `XWD l,r` emits the byte `r`, and `DC"TEXT"` emits the text with bit 7 set
  on its last character (the reserved-word list and the error messages).

Two passes, as in MACRO-10. Pass 2 reports a phase error if any label moved,
and the editor's active-line highlight follows the CPU through the source.

### Checks against the original

Microsoft's unmodified `m6502.asm` assembles with **no errors** for the Apple
II (`$0800`, 8,308 bytes, RAM at `$2A00`), the Commodore PET (`$C000`) and the
KIM-1 (`$2000`). The OSI configuration (`REALIO=2`) does not build from the
published file, because it never defines `CZGETL`, which `GET` needs. That
gap is in the 1978 source, not in the assembler.

`test/msbasic.test.ts` runs the lab build on the emulated machine. It checks:

- start-up and memory sizing up to `$4000`;
- arithmetic, floating point (`SQR(2)` = `1.41421356`) and string functions;
- program entry, `RUN` and `LIST`;
- scrolling the 80×25 screen, and the 6845 cursor registers following the text;
- Ctrl-C and type-ahead;
- the copy of the output on the ACIA.

---

## License

`m6502.asm`, `LICENSE` and `README.md` are Microsoft's, under the MIT license
in `LICENSE` (Copyright © Microsoft Corporation). The `[LAB]` additions in
`m6502-lab.asm`, `m6502-lab.patch` and this document are part of the 6502
Laboratory Simulator, also under the MIT license (see the project's
`LICENSE`).
