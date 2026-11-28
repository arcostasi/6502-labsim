# 6502 Laboratory Simulator

A fully interactive visual simulator of a **MOS 6502** computer, inspired by the [Ben Eater](https://eater.net/6502) breadboard kit.

Features a built-in 2-pass assembler, real-time bus visualization, emulation of multiple classic peripherals (VIA 6522, ACIA 6551, TIA/RIOT, MC6845 CRTC), an Atari 2600 mode, a comprehensive test runner for 6502 validation suites, and optional AI-assisted assembly code generation via Gemini.

---

## Features

### CPU & Assembler

- **Full MOS 6502 emulation** — all 56 standard opcodes across all 13 addressing modes, cycle-accurate bus timing (every one of the 256 opcodes has its exact cycle count, and internal/dummy cycles are spent in place so each read and write lands on its real cycle — essential for Atari 2600 beam racing), decimal (BCD) mode, hardware interrupts (NMI / IRQ / RESET), and known hardware quirks (page-crossing penalty, indirect-JMP bug, read-modify-write dummy writes).
- **Undocumented (illegal) opcodes** — ALR, ANC, ANE, ARR, DCP, ISC, LAS, LAX, LXA, RLA, RRA, SAX, SBX, SHA, SHX, SHY, SLO, SRE, TAS, XAA.
- **Built-in 2-pass assembler** — Ben Eater–style syntax: all official mnemonics, labels with or without a colon, constants (`PORTB = $6000`), expressions (`$hex`, `%binary`, decimal, `"c"`, symbols and `*`, joined with `+`/`-`; `<` and `>` take the low/high byte), and the directives `.ORG`, `.BYTE`, `.WORD`, `.ASCII`, `.ASCIIZ` and `.RES` (reserve RAM). Both passes size every instruction the same way, so named zero-page variables work, and errors report their line number in the editor.
- **MACRO-10 assembler** — sources written for DEC's MACRO-10 with the `M6502` opcode macros (`SEARCH M6502`) are assembled automatically: macros with `IRPC`/`IFDIF`, conditional assembly, `REPEAT`, radix control, six-character symbols, and the `LDAI` / `LDADY` / `JMPD` addressing-mode suffixes. This is how Microsoft BASIC is built from its 1978 source (see below).
- **Active-line highlighting** — the editor tracks the current PC and highlights the executing instruction in real time.

### Bus & Clock

- **Live bus visualization** — 16-bit address bus and 8-bit data bus shown as individual LED arrays with hex readout. R/W signal displayed with color coding.
- **Variable clock speed** — step-by-step, 1 Hz to 1 kHz, a real-time **1 MHz**, and the Atari 2600's 1.19 MHz. The fast modes advance by real CPU cycles (instructions take 2–7 each). Cycle counter included.
- **Pan & zoom canvas** — the PCB layout is on an infinite scrollable canvas; drag to pan, scroll to zoom, or use the on-screen controls. The two video systems (TIA and 6845 CRTC) sit side by side with the smaller modules below them, and the LCD and audio keyboard on the right. The board is fitted to the window on load; the fit button fits it again (for example after enlarging the CRTC screen). Panels stay sharp at any zoom: the board is re-rendered at each scale instead of stretching a cached bitmap. The background grid follows ProtoSim's schematic canvas (fine lines plus a major line every ten cells, same dark palette) and is drawn in screen space, so its lines are always 1 px sharp.
- **80s-inspired interface** — one design language across the tool (top bars, editor, buttons, Test Runner), modern but with a nod to 1980s instrument panels: dark smoked-glass surfaces, a synthwave accent line, lit glass keys and drop-downs, a bus monitor made of LED tiles, duotone vector icons (rounded strokes with a translucent fill, sharp at any zoom) and IBM Plex Mono throughout. The logo (also the favicon) is a 6502 in its DIP package with a clock signal across the die. The code editor has an amber terminal gutter with an arrow-shaped execution pointer on the running line, a file tab and optional space (·) and tab (→) markers (line breaks are never marked); the Test Runner reads like a diagnostic console (segment readouts, a block level meter, glass checkboxes, status LEDs and chips). The shared primitives live in `components/ui/Retro.tsx`.

### Peripherals

| Peripheral | Address | Description |
|---|---|---|
| **RAM** | `$0000–$3FFF` | 16 KB of general-purpose RAM |
| **CRTC Video RAM** | `$4000–$47FF` | 2 KB dedicated to the MC6845 |
| **MC6845 CRTC** | `$4800–$4801` | CRT controller (address/data registers) |
| **ACIA 6551** | `$5000–$5003` | Asynchronous serial interface |
| **VIA 6522** | `$6000–$600F` | Versatile interface adapter |
| **ROM** | `$8000–$FFFF` | 32 KB ROM / cartridge space |

#### VIA 6522
Port B is the LCD data bus and also drives the 8 LEDs; Port A bit 0 = E, bit 1 = RW, bit 2 = RS. (Ben Eater uses PA7/PA6/PA5; the protocol is the same.)
DDRA and DDRB are fully emulated. Both ports are visualized as physical breakout boards with LED indicators.

#### HD44780 LCD
2-line × 16-character LCD display driven by the VIA in 8-bit mode: instruction/data register selection, clear, home, set DDRAM address and cursor movement. With RW = 1 the LCD drives Port B, so the busy-flag wait (`lcd_wait`) works as on real hardware (commands finish instantly, so the flag is always clear).

#### ACIA 6551
Serial terminal with separate TX and RX FIFO buffers. Supports sending characters from the UI to the CPU and displaying CPU output in a scrollable terminal. IRQ line is emulated.

#### TIA + RIOT (Atari 2600 mode)
Load a `.bin` cartridge to switch into **Atari 2600 mode**:
- Full-resolution NTSC (262 scanlines) and PAL (312 scanlines) frame rendering on an HTML5 canvas at 60 fps.
- All TIA objects: two players (sprite), two missiles, one ball, and the playfield (PF0/PF1/PF2).
- HMOVE, VBLANK, WSYNC, collision detection, and color/difficulty/select/reset console switches.
- Hardware register write latencies (GRPx/ENAx/REFPx/VBLANK +1 color clock, PF0–PF2 +2) and object reset latencies (players +5, missiles/ball +4), so 48-pixel kernels (score digits, Activision logo) and mid-line playfield changes land on the right pixel.
- Two-player joystick input (keyboard-mapped).
- RIOT 6532 RAM (128 B) and interval timer fully emulated.
- **TIA audio** — a model of the two TIA sound channels (AUDF divider, 4/5/9-bit polynomial counters, div31/div3 prescalers — all 16 AUDC modes, including AUDC 0 as a 4-bit DAC for digitised sound), clocked at the real audio rate (two ticks per scanline, ~31.4 kHz). Every AUDC/AUDF/AUDV write is stamped with its emulated color clock and replayed by an **AudioWorklet** at that exact emulated time (~60 ms latency), box-filtered to the output rate with a DC blocker, so mid-frame register changes and sound effects match the hardware timing. Audio is **on by default**; because of the browser autoplay policy, sound starts on the first click or key press.
- **Piano keyboard** — play musical notes (C4–B4 + accidentals) directly into TIA audio channel 0; shows the corresponding AUDC/AUDF/AUDV register writes live.

#### MC6845 CRTC
Character-cell CRT controller (used in the BBC Micro, Amstrad CPC, etc.):
- Renders a text-mode display from 2 KB of VRAM at `$4000`. The 6845's 14-bit memory address wraps through it, so the start-address registers (R12/R13) scroll the display as on real hardware.
- Hardware cursor from R14/R15, with the R10/R11 shape and the 6845 blink modes (steady, off, 1/16 and 1/32 of the field rate).
- **SCALE** control (1×, 1.5×, 2×, 3×) like the Video System. 1× doubles each scanline (an 80×25 screen of 640×200 pixels shows as 640×400), and the panel grows with the screen.
- A monitor-style screen: bezel, curved glass, an **overscan** border around the picture (text never touches the edge), scanlines, and a phosphor glow.
- Seven phosphors of 1970s–80s monochrome monitors, chosen from the strip under the screen: **P1 Green**, **P39 Lime**, **P3 Amber**, **Orange Plasma**, **P4 White**, **Paper White** and **P4 Gray**.
- **Keyboard**: click the screen and type. Keys go to the 6551 ACIA receiver, where programs (Microsoft BASIC, for instance) read them.
- Configurable character clock frequency (MHz) and timing readout.
- Register editor for R0–R15.
- Terminal tab: write text straight into VRAM, without a program.

### ROM & Cartridge Loading

- **EEPROM ROM**: load any raw `.bin` file into `$8000–$FFFF` (32 KB max). The CPU resets and starts from the new reset vector.
- **Atari 2600 cartridge**: auto-detected; switches the bus to Atari address-decoding mode (TIA + RIOT).

### Assembly Examples

A **Blank** starter (`blank.asm`, also on the **BLANK** button next to the program picker) for your own programs, seventeen ready-to-run programs, Microsoft BASIC and an Atari 2600 cartridge. Their sources live in [`examples/asm/`](examples/asm/); the picker groups them by the device they use, shows what each one does, and sets the clock it is written for. Every example is assembled and run by the test suite.

| Group | Example | What it shows |
|---|---|---|
| New program | **Blank** | A header to fill in, the memory map, the lab's addresses as constants and a ready CPU set-up |
| LCD | **Hello, world!** | Ben Eater's first program: HD44780 set-up through the VIA, one character at a time |
| LCD | **Binary to decimal** | Ben Eater's divide-by-10 routine: a 16-bit counter in decimal above its binary form |
| LCD | **Marquee** | A message scrolling across line 1 (set DDRAM address, busy-flag wait) |
| LEDs | **Binary counter** | 0–255 on Port B: watch the carries ripple |
| LEDs | **Blink** | All LEDs on and off with a delay loop |
| LEDs | **Knight Rider scanner** | One light sweeping with ASL/LSR |
| Serial | **Hello, serial!** | ACIA set-up and polled transmission |
| Serial | **Echo** | Keys sent straight back |
| Serial | **Single-digit adder** | ASCII ↔ binary conversion |
| Serial | **Fibonacci numbers** | The sequence up to the largest 8-bit value |
| Serial | **The stack, step by step** | SP after every push and pull |
| Serial | **RAM self-test** | Pattern test of zero page |
| Serial | **Sieve of Eratosthenes** | BYTE magazine's 1981 benchmark: the 172 primes below 1024 |
| Serial | **Memory monitor (Wozmon-style)** | Examine, dump, store and run memory from the terminal |
| 6845 | **Typewriter with hardware scroll** | The 6845 cursor (R14/R15) and scrolling by start address (R12/R13) |
| 6845 | **Conway's Game of Life** | Gosper's glider gun on the 80×25 screen |
| 6845 | **Snake** | A game steered with W A S D through the ACIA |
| Classic | **Microsoft BASIC 1.1 (1978)** | Microsoft's original BASIC-M6502 source, assembled inside the lab, running on the 6845 screen |
| Atari 2600 | **Color bars cartridge** | A prebuilt cartridge for the TIA |

### Microsoft BASIC

[`examples/microsoft-basic/`](examples/microsoft-basic/) holds Microsoft's BASIC for the 6502, version 1.1 (1978), from [github.com/microsoft/BASIC-M6502](https://github.com/microsoft/BASIC-M6502). Microsoft's `m6502.asm`, `LICENSE` and `README.md` are kept unchanged. `m6502-lab.asm` adds a target for this machine; every addition is marked `[LAB]` and listed in `m6502-lab.patch`.

- Choose **Microsoft BASIC 1.1 (1978)**. The source is assembled by the MACRO-10 assembler, loaded into the EEPROM, and the clock is set to 1 MHz.
- Press **RUN**, click the CRTC screen, and press Enter at `MEMORY SIZE?` and `TERMINAL WIDTH?`. BASIC reports `15871 BYTES FREE` and `OK`.
- Output goes to the 6845 screen, with the hardware cursor following the text, and a copy goes to the ACIA serial terminal. You can type in either.

See [`examples/microsoft-basic/LAB.md`](examples/microsoft-basic/LAB.md) for the memory map, the lab target, how the MACRO-10 source is assembled, and the license.

### Test Runner

A built-in batch test runner (accessible via the **Test Runner** button) loads and executes 6502 validation binaries headlessly:

- 60+ test cases grouped by category: Functional, Decimal, Suite, Avery, Timing, Illegal Opcodes (Lorenz).
- Each test reports: **pass** (PC reached the success address), **fail** (wrong outcome), **timeout** (cycle limit exceeded), elapsed time, and total cycle count.
- Supports Klaus Dormann's functional test, Bruce Clark's decimal test, Avery Lee's Altirra suite, the Lorenz illegal-opcode suite, and more.
- See [tests/README.md](tests/README.md) for full attribution and instructions on assembling the binaries.

### AI Code Generation (Optional)

The editor includes an AI prompt bar powered by the **Google Gemini API**. Type a natural-language description and press **GEN** to generate 6502 assembly automatically. Requires a valid `GEMINI_API_KEY` in `.env.local`. The integration is a dependency-free call to the Gemini REST endpoint using the native `fetch` API — no SDK is bundled.

---

## Stack

- [React 19](https://react.dev) + [TypeScript 7](https://www.typescriptlang.org)
- [Vite 8](https://vite.dev) (Rolldown bundler)
- [Tailwind CSS v4](https://tailwindcss.com) via the official `@tailwindcss/vite` plugin (no PostCSS config)
- [Vitest 5](https://vitest.dev) for unit tests
- Hand-drawn duotone SVG icons (`components/ui/Icons.tsx`, no icon library)
- [IBM Plex Mono](https://fontsource.org/fonts/ibm-plex-mono) via `@fontsource/ibm-plex-mono` (self-hosted, OFL)
- Google Gemini via the REST API (native `fetch`, no SDK dependency)

---

## Project Structure

```
6502-labsim/
├── components/          # React UI components
│   ├── visualizers/     # Per-chip breakout boards (CPU, VIA, TIA, ACIA, CRTC …)
│   └── ui/              # Primitives: Led, Switch, RegisterDisplay, Icons, Retro (checkbox, LED counter …)
├── services/            # Emulation core
│   ├── cpu6502.ts       # MOS 6502 CPU
│   ├── assembler.ts     # 2-pass assembler (routes MACRO-10 sources)
│   ├── macro10.ts       # MACRO-10 + M6502 assembler (Microsoft BASIC)
│   ├── bus.ts           # System bus & memory map
│   ├── via.ts           # VIA 6522
│   ├── acia.ts          # ACIA 6551
│   ├── tia.ts           # TIA (Atari 2600)
│   ├── crtRenderer.ts   # CRT presentation (WebGL2 / Canvas 2D)
│   ├── tiaRegisters.ts  # TIA register definitions
│   ├── tiaSound.ts      # TIA sound generator (polys, dividers, AUDC modes)
│   ├── tiaAudio.ts      # Web Audio output (AudioContext + worklet node)
│   ├── tiaAudio.worklet.ts # AudioWorklet: replays timed register writes
│   ├── riot.ts          # RIOT 6532
│   ├── crtc6845.ts      # MC6845 CRTC
│   ├── geminiService.ts # AI code generation
│   └── computer.ts      # Top-level machine orchestration
├── hooks/
│   ├── useComputer.ts   # Main simulation state & controls
│   └── usePanZoom.ts    # Canvas pan/zoom interaction
├── docs/                # Technical documentation per chip
├── test/                # Vitest tests (TIA, CPU timing, BASIC, every example, UI helpers)
├── tests/               # 6502 test sources (.s/.asm) and listings
│   └── lorenz/          # Lorenz illegal-opcode suite
├── examples/
│   ├── asm/             # Source of every built-in example (.asm)
│   └── microsoft-basic/ # Microsoft BASIC-M6502 source, its LICENSE, and the lab port
├── examples.ts          # Example catalogue: names, groups, descriptions, clocks
├── types.ts             # Shared TypeScript types & memory constants
├── App.tsx              # Root application component
└── index.tsx            # React entry point
```

---

## Requirements

- **Node.js 22.12+** (or 24+) — required by Vitest 5 and Vite 8
- A modern browser (Chrome / Edge / Firefox — Web Audio API with AudioWorklet required for TIA audio)

---

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. (Optional) Configure Gemini AI

Copy `.env.example` to `.env.local` and fill in your API key:

```bash
cp .env.example .env.local
```

```dotenv
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-pro
```

The AI prompt bar is hidden / non-functional when no key is present.

### 3. Start the dev server

```bash
npm run dev
# → http://localhost:3000
```

---

## Build

```bash
# Production bundle
npm run build

# Preview the production build locally
npm run preview
```

Output is written to `dist/`. React/ReactDOM go to a `vendor-react` chunk (Rolldown `codeSplitting`), and the Microsoft BASIC source is loaded on demand as its own chunk.

---

## Tests

The **Test Runner** (in-app button) expects compiled `.bin` files placed in the `tests/` directory. Vite serves this directory as the public root during development.

Test sources (`.s` / `.asm`) are versioned. Binaries are **not** — compile them yourself:

```bash
# Example: Klaus Dormann functional test (ca65)
cl65 -t none -o tests/6502_functional_test.bin tests/6502_functional_test.ca65

# Example: Avery / Lorenz suites (MADS)
mads -o:tests/avery.bin tests/avery.s
mads -o:tests/lorenz/alrb.bin tests/lorenz/alrb.asm
```

See [tests/README.md](tests/README.md) for full attribution, licensing information for each test suite, and detailed assembly instructions.

### Unit tests (CPU, TIA, Microsoft BASIC)

Deterministic unit tests for the emulation core live in `test/` and run with [Vitest](https://vitest.dev):

```bash
npm test          # run once
npm run test:watch
npm run lint      # type-check with tsc
```

The CPU suite (`cpuTiming.test.ts`) checks, for all 256 opcodes, that the peripherals receive exactly the cycles each instruction reports and that every store lands on its hardware cycle (e.g. `STA RESP0,X` on cycle 4). The TIA suite (`tia.test.ts`) locks the TIA timing and raw raster behaviour — 228 color clocks per line, 76 CPU cycles per line, the 3:1 color-clock/CPU ratio, WSYNC/VSYNC/VBLANK, variable frame height, mid-line register changes, object strobes (RESP/RESM/RESBL), HMOVE/HMCLR, reflection, NUSIZ copies, vertical delay, priority, score mode, collisions (including occluded objects that still collide), register write latencies, and WSYNC at the line boundary. `tiaSound.test.ts` checks the period of every AUDC mode, the polynomial counters and the AUDV DAC mode. When `tests/roms/pitfall.bin` is present, `pitfallAlignment.test.ts` also checks Harry's position, the pit ladder, that the forest band renders mirror-symmetric, and that frames stay at 262 lines while Harry stands and jumps. Assertions compare the **raw** raster (TIA color codes), never the post-processed CRT image.

`msbasic.test.ts` assembles Microsoft's unmodified `m6502.asm` for the Apple II, Commodore PET and KIM-1 targets with no errors. It then boots the lab build of BASIC on the emulated machine and drives it through the ACIA: memory sizing, arithmetic, floating point, strings, `RUN`/`LIST`, scrolling of the 80×25 screen with the 6845 cursor, Ctrl-C, `CONT`, and type-ahead.

### CRT presentation

Video presentation is fully decoupled from the emulation core (`services/crtRenderer.ts`). The renderer consumes the TIA raw raster (one color code per visible clock) plus the palette LUT and applies, on the GPU when available: palette lookup, an optional fast composite pass (off by default — it adds a 1-pixel halo beside sharp edges), a beam/scanline profile computed in **source-line space** (stable at any canvas size), phosphor persistence (exponential decay in linear RGB), and gamma. It uses **WebGL2** with a **Canvas 2D fallback**, and sizes the backing buffer by `devicePixelRatio`. No CRT effect ever alters emulation state.

---

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

---

## License

MIT © 2026 Anderson Costa. See [LICENSE](LICENSE).
