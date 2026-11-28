#!/usr/bin/env node
// ---------------------------------------------------------------------------
// Atari 2600 playfield text for the lab's assembler.
//
//   node tools/pf-text.mjs NAME "TEXT" [NAME "TEXT" ...]
//
// Prints, for each message, a label and 30 bytes: 5 font rows x 6 playfield
// writes (PF0, PF1, PF2 for the left half, then again for the right half),
// the layout the demo cartridge's DRAWTEXT kernel expects. A message holds up
// to 10 characters of a 3x5 font (each takes 4 playfield pixels: 3 + a gap)
// and is centred. Characters: A-Z 0-9 space ! * + - . / : > ? = < ' # %
// ---------------------------------------------------------------------------

const FONT = {
  ' ': ['...', '...', '...', '...', '...'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  N: ['##.', '#.#', '#.#', '#.#', '#.#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  Q: ['.#.', '#.#', '#.#', '##.', '.##'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  0: ['###', '#.#', '#.#', '#.#', '###'],
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '##.', '..#', '##.'],
  6: ['.##', '#..', '###', '#.#', '###'],
  7: ['###', '..#', '.#.', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '##.'],
  '!': ['.#.', '.#.', '.#.', '...', '.#.'],
  '*': ['...', '#.#', '.#.', '#.#', '...'],
  '+': ['...', '.#.', '###', '.#.', '...'],
  '-': ['...', '...', '###', '...', '...'],
  '.': ['...', '...', '...', '...', '.#.'],
  '/': ['..#', '..#', '.#.', '#..', '#..'],
  ':': ['...', '.#.', '...', '.#.', '...'],
  '>': ['#..', '.#.', '..#', '.#.', '#..'],
  '<': ['..#', '.#.', '#..', '.#.', '..#'],
  '?': ['##.', '..#', '.#.', '...', '.#.'],
  '=': ['...', '###', '...', '###', '...'],
  "'": ['.#.', '.#.', '...', '...', '...'],
  '#': ['#.#', '###', '#.#', '###', '#.#'],
  '%': ['#.#', '..#', '.#.', '#..', '#.#'],
};

const hex = (v) => '$' + v.toString(16).toUpperCase().padStart(2, '0');

/** The 6 playfield bytes for one 40-pixel row. */
function rowBytes(pixels) {
  const out = [];
  for (const half of [0, 20]) {
    let pf0 = 0, pf1 = 0, pf2 = 0;
    for (let p = 0; p < 20; p++) {
      if (!pixels[half + p]) continue;
      if (p < 4) pf0 |= 0x10 << p;            // PF0: bits 4-7, left to right
      else if (p < 12) pf1 |= 0x80 >> (p - 4); // PF1: bits 7-0
      else pf2 |= 0x01 << (p - 12);            // PF2: bits 0-7
    }
    out.push(pf0, pf1, pf2);
  }
  return out;
}

export function textBytes(text) {
  const t = text.toUpperCase();
  if (t.length > 10) throw new Error(`"${text}" is longer than 10 characters`);
  const pad = Math.floor((10 - t.length) / 2);
  const chars = (' '.repeat(pad) + t).padEnd(10, ' ');
  const rows = [];
  for (let r = 0; r < 5; r++) {
    const pixels = new Array(40).fill(false);
    [...chars].forEach((ch, i) => {
      const glyph = FONT[ch];
      if (!glyph) throw new Error(`No glyph for "${ch}" in "${text}"`);
      for (let c = 0; c < 3; c++) pixels[i * 4 + c] = glyph[r][c] === '#';
    });
    rows.push(rowBytes(pixels));
  }
  return rows;
}

/** Assembly source (label + .BYTE rows) for one message. */
export function textAsm(name, text) {
  const lines = [`${name}:${' '.repeat(Math.max(1, 14 - name.length))}; "${text.toUpperCase()}"`];
  for (const row of textBytes(text)) lines.push(`  .BYTE ${row.map(hex).join(', ')}`);
  return lines.join('\n');
}

// Command line (skipped when the module is imported).
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.length % 2 !== 0) {
    console.error('usage: node tools/pf-text.mjs NAME "TEXT" [NAME "TEXT" ...]');
    process.exit(1);
  }
  for (let i = 0; i < args.length; i += 2) console.log(textAsm(args[i], args[i + 1]));
}
