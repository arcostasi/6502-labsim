# 6502 Laboratory Simulator

An interactive, cycle-exact simulator of a **MOS 6502** computer, inspired by [Ben Eater's](https://eater.net/6502) breadboard kit. Write assembly in the browser, run it at 1 Hz or 1 MHz, and watch the buses, chips, LCD, serial terminal and two video systems react, or plug in an Atari 2600 cartridge.

![The lab running Pitfall! on the Atari 2600 video system](docs/images/pitfall.png)

<sub>*Pitfall!* (Activision, 1982) running on the TIA. Game ROMs are not included; load your own `.bin` with **LOAD ROM**.</sub>

## Features

- **6502 CPU**: all 256 opcodes with exact cycle counts (undocumented ones included), BCD mode, NMI/IRQ, and every bus access on its real cycle, which is what Atari 2600 beam racing needs.
- **Assembler in the editor**: Ben Eater-style syntax with constants, expressions (`<label`, `>label`, `label+1`) and `.ORG` `.BYTE` `.WORD` `.ASCIIZ` `.RES`, errors with line numbers, live highlighting of the executing line, and breakpoints (click a line number; a run halts there). A MACRO-10 assembler builds Microsoft BASIC from its 1978 source.
- **Peripherals on breakout boards**: 6522 VIA with LEDs, an HD44780 LCD, both timers and the IRQ flags (plus CA1 and NMI push buttons), 6551 ACIA serial terminal, MC6845 CRTC 80×25 text screen with a hardware cursor, scrolling and seven phosphor colours, and the Atari 2600 TIA + RIOT with joystick and sound.
- **Live bus view**: address and data LEDs, R/W, clock from single-step to 1 MHz (or the 2600's 1.19 MHz) and a cycle counter.
- **Test Runner**: 60+ validation suites (Klaus Dormann, Bruce Clark, Avery Lee, Lorenz) run in the browser with pass/fail/timeout per test.
- **Optional AI**: describe a program and generate it with Google Gemini.

## Memory map

| Address | Device |
|---|---|
| `$0000–$3FFF` | RAM (16 KB) |
| `$4000–$47FF` | 6845 video RAM (2 KB, 80×25 characters) |
| `$4800–$4801` | MC6845 CRTC registers |
| `$5000–$5003` | 6551 ACIA |
| `$6000–$600F` | 6522 VIA: Port B = LCD data and LEDs, Port A = LCD E/RW/RS (bits 0/1/2) |
| `$8000–$FFFF` | EEPROM (32 KB, read-only), your program; vectors at `$FFFA` (NMI), `$FFFC` (reset), `$FFFE` (IRQ) |

Loading an Atari 2600 cartridge switches the bus to the 2600's own address decoding.

## Examples

Pick one from the menu (they are grouped by device) or press **BLANK** to start your own program from [`blank.asm`](examples/asm/blank.asm). Sources are in [`examples/asm/`](examples/asm/), and every example is assembled and run by the test suite.

| Device | Examples |
|---|---|
| LCD | Hello, world! · Binary to decimal · Marquee |
| LEDs | Binary counter · Blink · Knight Rider scanner · Timer interrupts |
| Serial | Hello, serial! · Echo · Single-digit adder · Fibonacci · The stack, step by step · RAM self-test · Sieve of Eratosthenes · Memory monitor (Wozmon-style) |
| 6845 | Typewriter with hardware scroll · Conway's Game of Life · Snake |
| Classic | Microsoft BASIC 1.1 (1978) |
| Atari 2600 | 6502 LAB demo (SELECT steps through 7 screens: text, test card, sprites, raster bars, scroller, sound, joystick) · TIA test card. Both are built from source; make your own playfield text with `node tools/pf-text.mjs NAME "TEXT"` |

### Microsoft BASIC

[`examples/microsoft-basic/`](examples/microsoft-basic/) holds Microsoft's original [BASIC-M6502](https://github.com/microsoft/BASIC-M6502) source, kept unchanged with its license, plus a port for this machine. Choose **Microsoft BASIC 1.1 (1978)**, press **RUN**, click the 6845 screen and press Enter twice: BASIC answers `15871 BYTES FREE`. Details in [LAB.md](examples/microsoft-basic/LAB.md).

## Getting started

Requires **Node.js 22.12+** and a modern browser.

```bash
npm install
npm run dev        # development, live reload: http://localhost:3000
npm run start      # production build, no reload: http://localhost:8080
```

Several instances can run at once (for example `dev` and `start`, or two `dev`): if a port is busy the next free one is used, and the terminal shows the address.

```bash
npm run build      # production bundle in dist/ (npm run preview serves it)
npm test           # unit tests (Vitest)
npm run lint       # type check
```

**AI generation (optional):** copy `.env.example` to `.env.local` and set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`).

**Test Runner binaries:** the test sources are in [`tests/`](tests/); the `.bin` files are not versioned. See [tests/README.md](tests/README.md) to assemble them and for each suite's license.

## Built with

React 19, TypeScript 7, Vite 8, Tailwind CSS 4 and Vitest 5, with IBM Plex Mono and hand-drawn SVG icons. Chip notes are in [`docs/`](docs/).

## Contributing

Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT © 2026 Anderson Costa. See [LICENSE](LICENSE).
