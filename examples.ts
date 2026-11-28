import { ClockSpeed } from './types';

// Each example's source lives in examples/asm/ (plain 6502 assembly, the
// syntax described in services/assembler.ts) and is bundled as text.
import blank from './examples/asm/blank.asm?raw';
import lcdHello from './examples/asm/lcd-hello.asm?raw';
import lcdDecimal from './examples/asm/lcd-decimal.asm?raw';
import lcdMarquee from './examples/asm/lcd-marquee.asm?raw';
import ledCounter from './examples/asm/led-counter.asm?raw';
import ledBlink from './examples/asm/led-blink.asm?raw';
import ledScanner from './examples/asm/led-scanner.asm?raw';
import viaTimerIrq from './examples/asm/via-timer-irq.asm?raw';
import serialHello from './examples/asm/serial-hello.asm?raw';
import serialEcho from './examples/asm/serial-echo.asm?raw';
import serialAdder from './examples/asm/serial-adder.asm?raw';
import serialFibonacci from './examples/asm/serial-fibonacci.asm?raw';
import serialStack from './examples/asm/serial-stack.asm?raw';
import serialRamTest from './examples/asm/serial-ram-test.asm?raw';
import serialSieve from './examples/asm/serial-sieve.asm?raw';
import serialMonitor from './examples/asm/serial-monitor.asm?raw';
import crtcTypewriter from './examples/asm/crtc-typewriter.asm?raw';
import crtcLife from './examples/asm/crtc-life.asm?raw';
import crtcSnake from './examples/asm/crtc-snake.asm?raw';
import atariTestcard from './examples/asm/atari-testcard.asm?raw';
import atariDemo from './examples/asm/atari-demo.asm?raw';

export interface CodeExample {
  id: string;
  name: string;
  /** Which part of the lab it runs on; the example picker groups by it. */
  group: ExampleGroup;
  /** One or two sentences: what it does, what it teaches, how to interact. */
  description: string;
  code: string;
  /** Source file name shown in the editor tab. */
  file?: string;
  /**
   * 'code' (default): a program for the lab computer. 'cart': Atari 2600
   * cartridge source, assembled and plugged into the cartridge slot. 'rom':
   * a prebuilt cartridge image fetched from romPath.
   */
  type?: 'code' | 'rom' | 'cart';
  romPath?: string;
  /** Large sources are fetched on demand instead of living in this bundle. */
  loadCode?: () => Promise<string>;
  /** Clock the example needs (defaults to 10 Hz, good for watching the bus). */
  clockSpeed?: ClockSpeed;
}

export const EXAMPLE_GROUPS = [
  'New program',
  'LCD · HD44780 on the 6522 VIA',
  'LEDs · 6522 VIA Port B',
  'Serial · 6551 ACIA terminal',
  'Video · 6845 CRTC',
  'Classic software',
  'Atari 2600 · TIA',
] as const;
export type ExampleGroup = (typeof EXAMPLE_GROUPS)[number];

// Sources keep LF line endings even if a checkout converted them.
const src = (text: string) => text.replace(/\r\n/g, '\n');

export const CODE_EXAMPLES: CodeExample[] = [
  // ---- Blank ----------------------------------------------------------------
  {
    id: 'blank',
    name: 'Blank',
    group: 'New program',
    description: "A starter for your own program: a header to fill in, the memory map, the lab's addresses as constants and the CPU set up, with MAIN waiting for your code.",
    code: src(blank),
    file: 'blank.asm',
  },

  // ---- LCD ------------------------------------------------------------------
  {
    id: 'lcd-hello',
    name: 'Hello, world!',
    group: 'LCD · HD44780 on the 6522 VIA',
    description: "Ben Eater's first breadboard program: set up the HD44780 through the 6522 VIA (Port B = data, Port A = E/RW/RS) and write the greeting one character at a time.",
    code: src(lcdHello),
    file: 'lcd-hello.asm',
    clockSpeed: ClockSpeed.FAST,
  },
  {
    id: 'lcd-decimal',
    name: 'Binary to decimal',
    group: 'LCD · HD44780 on the 6522 VIA',
    description: 'From Ben Eater\'s series: the 6502 cannot divide, so a 16-bit counter is turned into decimal digits by shift-and-subtract division by 10, shown above its binary form.',
    code: src(lcdDecimal),
    file: 'lcd-decimal.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'lcd-marquee',
    name: 'Marquee',
    group: 'LCD · HD44780 on the 6522 VIA',
    description: 'A message longer than the display scrolls across line 1 like a shop sign, using "set DDRAM address" and the busy-flag wait; line 2 stays still.',
    code: src(lcdMarquee),
    file: 'lcd-marquee.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },

  // ---- LEDs -----------------------------------------------------------------
  {
    id: 'counter',
    name: 'Binary counter',
    group: 'LEDs · 6522 VIA Port B',
    description: 'Counts 0-255 on the eight Port B LEDs, so you can watch each carry ripple from bit to bit.',
    code: src(ledCounter),
    file: 'led-counter.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'via-blink',
    name: 'Blink',
    group: 'LEDs · 6522 VIA Port B',
    description: "The hardware \"hello world\": all eight LEDs on, wait, off, wait. Timing comes from a nested countdown loop.",
    code: src(ledBlink),
    file: 'led-blink.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'knight-rider',
    name: 'Knight Rider scanner',
    group: 'LEDs · 6522 VIA Port B',
    description: "One light sweeps back and forth across Port B with ASL and LSR, like KITT's scanner.",
    code: src(ledScanner),
    file: 'led-scanner.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'via-timer-irq',
    name: 'Timer interrupts',
    group: 'LEDs · 6522 VIA Port B',
    description: "Timer 1 runs free and interrupts 20 times a second; the IRQ handler counts seconds in binary on Port B. CA1 · IRQ clears the count, NMI pauses it.",
    code: src(viaTimerIrq),
    file: 'via-timer-irq.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },

  // ---- Serial ---------------------------------------------------------------
  {
    id: 'serial-hello',
    name: 'Hello, serial!',
    group: 'Serial · 6551 ACIA terminal',
    description: 'Sets up the 6551 ACIA (19200 baud, 8-N-1) and sends a greeting to the terminal, waiting for the transmitter to be empty before each byte.',
    code: src(serialHello),
    file: 'serial-hello.asm',
    clockSpeed: ClockSpeed.ULTRA,
  },
  {
    id: 'serial-echo',
    name: 'Echo',
    group: 'Serial · 6551 ACIA terminal',
    description: 'The smallest interactive program: waits for the receive flag and sends every key straight back. Type in the ACIA terminal.',
    code: src(serialEcho),
    file: 'serial-echo.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'calculator',
    name: 'Single-digit adder',
    group: 'Serial · 6551 ACIA terminal',
    description: 'Type two digits in the ACIA terminal and get their sum: ASCII to binary, add, and back to ASCII.',
    code: src(serialAdder),
    file: 'serial-adder.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'fibonacci',
    name: 'Fibonacci numbers',
    group: 'Serial · 6551 ACIA terminal',
    description: 'Adds its way through the sequence until the next number no longer fits in a byte, printing each one in decimal.',
    code: src(serialFibonacci),
    file: 'serial-fibonacci.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'stack-demo',
    name: 'The stack, step by step',
    group: 'Serial · 6551 ACIA terminal',
    description: 'Pushes three values and pulls them back, printing the stack pointer after each step: watch page $01 fill and empty in last-in, first-out order.',
    code: src(serialStack),
    file: 'serial-stack.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'memory-test',
    name: 'RAM self-test',
    group: 'Serial · 6551 ACIA terminal',
    description: 'A power-on self-test: writes $AA, $55, $FF and $00 across zero page, reads each back and reports OK or FAIL.',
    code: src(serialRamTest),
    file: 'serial-ram-test.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'sieve',
    name: 'Sieve of Eratosthenes',
    group: 'Serial · 6551 ACIA terminal',
    description: 'The prime sieve BYTE magazine used in 1981 to compare computers: crosses out multiples in a 1 KB table and prints all 172 primes below 1024.',
    code: src(serialSieve),
    file: 'serial-sieve.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'monitor',
    name: 'Memory monitor (Wozmon-style)',
    group: 'Serial · 6551 ACIA terminal',
    description: 'A tiny monitor in the spirit of the Apple-1\'s Wozmon, which Ben Eater runs over serial: type 8000 to read, 8000.801F to dump, 0300: A9 41 to store, 0300 R to run.',
    code: src(serialMonitor),
    file: 'serial-monitor.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },

  // ---- 6845 -----------------------------------------------------------------
  {
    id: 'crtc-typewriter',
    name: 'Typewriter with hardware scroll',
    group: 'Video · 6845 CRTC',
    description: 'Click the 6845 screen and type. The blinking block is the 6845\'s own cursor (R14/R15), and at the bottom the screen scrolls by moving the start address (R12/R13), not by copying.',
    code: src(crtcTypewriter),
    file: 'crtc-typewriter.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'crtc-life',
    name: "Conway's Game of Life",
    group: 'Video · 6845 CRTC',
    description: "The 1970 cellular automaton on the 80x25 screen, started from Gosper's glider gun, which fires a new glider every 30 generations.",
    code: src(crtcLife),
    file: 'crtc-life.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
  {
    id: 'crtc-snake',
    name: 'Snake',
    group: 'Video · 6845 CRTC',
    description: 'Click the 6845 screen and steer with W A S D: eat the * to grow, avoid the walls and your tail. The snake is a queue of screen addresses.',
    code: src(crtcSnake),
    file: 'crtc-snake.asm',
    clockSpeed: ClockSpeed.MHZ1,
  },
];

// Microsoft BASIC M6502 1.1 (1978), built from Microsoft's MACRO-10 source by
// the lab's MACRO-10 assembler. See examples/microsoft-basic/LAB.md.
export const SOURCE_EXAMPLES: CodeExample[] = [
  {
    id: 'ms-basic',
    name: 'Microsoft BASIC 1.1 (1978)',
    group: 'Classic software',
    description: "Microsoft's original BASIC for the 6502, assembled here from its 1978 source. Click the 6845 screen and type, for example PRINT 2+2 or 10 FOR I=1 TO 10.",
    code: '',
    file: 'm6502-lab.asm',
    loadCode: () => import('./examples/microsoft-basic/m6502-lab.asm?raw').then(m => m.default),
    clockSpeed: ClockSpeed.MHZ1,
  },
];

// Atari 2600 cartridges built from source by the lab assembler (no ROM
// images to ship). LOAD ROM on the EEPROM/CART board takes your own .bin.
export const CART_EXAMPLES: CodeExample[] = [
  {
    id: 'atari-demo',
    name: '6502 LAB demo (SELECT: 7 screens)',
    group: 'Atari 2600 · TIA',
    description: 'A demo cartridge written for the lab: press SELECT for the next screen (RESET: title). Big playfield text, test card, bouncing sprites, raster bars, a credits scroller, music with VU meters (fire mutes) and a joystick / console switch tester.',
    code: src(atariDemo),
    file: 'atari-demo.asm',
    type: 'cart',
  },
  {
    id: 'atari-testcard',
    name: 'TIA test card',
    group: 'Atari 2600 · TIA',
    description: 'A cartridge written for the lab to check the 2600 video system: all 128 colours, players with copies and reflection, missiles, ball, playfield in score mode, collisions and the RIOT timer. Joystick steers, fire beeps, RESET restarts.',
    code: src(atariTestcard),
    file: 'atari-testcard.asm',
    type: 'cart',
  },
];

export const ALL_EXAMPLES: CodeExample[] = [...CODE_EXAMPLES, ...SOURCE_EXAMPLES, ...CART_EXAMPLES];

export const DEFAULT_EXAMPLE_ID = 'lcd-hello';

/** The empty starter loaded by the BLANK button. */
export const BLANK_EXAMPLE_ID = 'blank';
