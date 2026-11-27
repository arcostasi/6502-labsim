import { describe, it, expect } from 'vitest';
import { CPU6502, OPCODE_CYCLES, type BusInterface } from '../services/cpu6502';

// ---------------------------------------------------------------------------
// Cycle-level bus timing of the CPU core.
//
// In Atari 2600 mode the TIA/RIOT are advanced by the CPU's per-cycle hook, so
// two things must hold for the picture to be right:
//   1. the hook receives exactly as many cycles as the instruction takes, and
//   2. every bus access happens on its real cycle (a store to RESP0,X on cycle
//      4, not 3 — one cycle early is 3 color clocks = 3 pixels to the left).
// ---------------------------------------------------------------------------

interface Access { cycle: number; type: 'r' | 'w'; addr: number; val: number }

function makeCpu() {
  const mem = new Uint8Array(0x10000);
  const log: Access[] = [];
  let cycle = 0;
  const bus: BusInterface = {
    read(addr) { log.push({ cycle, type: 'r', addr, val: mem[addr] }); return mem[addr]; },
    write(addr, val) { log.push({ cycle, type: 'w', addr, val }); mem[addr] = val; },
  };
  const cpu = new CPU6502(bus);
  cpu.setCycleHook((n) => { cycle += n; });
  const run = (bytes: number[], setup?: (r: CPU6502['registers']) => void) => {
    mem.fill(0);
    mem.set(bytes, 0x0400);
    log.length = 0;
    cycle = 0;
    cpu.registers.pc = 0x0400;
    cpu.registers.sp = 0xFD;
    cpu.registers.x = 0; cpu.registers.y = 0; cpu.registers.a = 0;
    setup?.(cpu.registers);
    const returned = cpu.clock();
    return { returned, hooked: cycle, log: [...log] };
  };
  return { cpu, mem, run };
}

const writes = (log: Access[]) => log.filter(a => a.type === 'w');

describe('CPU6502 cycle accounting', () => {
  it('lists a base cycle count for all 256 opcodes', () => {
    expect(OPCODE_CYCLES).toHaveLength(256);
    for (const c of OPCODE_CYCLES) expect(c).toBeGreaterThanOrEqual(2);
  });

  it('feeds the peripherals exactly the cycles each opcode reports (no page cross)', () => {
    const { run } = makeCpu();
    for (let op = 0; op < 256; op++) {
      // Operands $10 $02 point at zero page / $0210, far from any page edge.
      const { returned, hooked } = run([op, 0x10, 0x02]);
      expect({ op: op.toString(16), hooked }).toEqual({ op: op.toString(16), hooked: returned });
      // Branches add cycles only when taken; with flags clear half of them are.
      const isBranch = (op & 0x1F) === 0x10;
      if (!isBranch) expect({ op: op.toString(16), returned }).toEqual({ op: op.toString(16), returned: OPCODE_CYCLES[op] });
    }
  });

  it('feeds the peripherals exactly the cycles each opcode reports (page crossed)', () => {
    const { run } = makeCpu();
    for (let op = 0; op < 256; op++) {
      const { returned, hooked } = run([op, 0xF0, 0x02], (r) => { r.x = 0xFF; r.y = 0xFF; });
      expect({ op: op.toString(16), hooked }).toEqual({ op: op.toString(16), hooked: returned });
    }
  });
});

describe('CPU6502 bus access timing (cycle of the store)', () => {
  // Cycle numbers are 1-based: the hook ticks once before every access, so an
  // access on cycle N is logged with cycle === N.
  const cases: Array<[string, number[], number]> = [
    ['STA zp', [0x85, 0x10], 3],
    ['STA zp,X', [0x95, 0x10], 4],
    ['STY zp,X', [0x94, 0x10], 4],
    ['STX zp,Y', [0x96, 0x10], 4],
    ['STA abs', [0x8D, 0x10, 0x02], 4],
    ['STA abs,X', [0x9D, 0x10, 0x02], 5],
    ['STA abs,Y', [0x99, 0x10, 0x02], 5],
    ['STA (zp,X)', [0x81, 0x10], 6],
    ['STA (zp),Y', [0x91, 0x10], 6],
    ['SAX zp,Y', [0x97, 0x10], 4],
    ['PHA', [0x48], 3],
    ['PHP', [0x08], 3],
  ];
  for (const [name, bytes, cycle] of cases) {
    it(`${name} writes on cycle ${cycle}`, () => {
      const { run } = makeCpu();
      const w = writes(run(bytes).log);
      expect(w).toHaveLength(1);
      expect(w[0].cycle).toBe(cycle);
    });
  }

  it('read-modify-write does a dummy write of the old value, then the result on the last cycle', () => {
    const { run } = makeCpu();
    const zp = run([0xE6, 0x10]);            // INC zp: 5 cycles
    expect(writes(zp.log).map(a => a.cycle)).toEqual([4, 5]);
    const zpx = run([0x16, 0x10]);           // ASL zp,X: 6 cycles
    expect(writes(zpx.log).map(a => a.cycle)).toEqual([5, 6]);
    const absx = run([0xFE, 0x10, 0x02]);    // INC abs,X: 7 cycles
    expect(writes(absx.log).map(a => a.cycle)).toEqual([6, 7]);
  });

  it('JSR pushes the return address on cycles 4 and 5 and still jumps correctly', () => {
    const { run, cpu, mem } = makeCpu();
    const r = run([0x20, 0x34, 0x12]);
    expect(writes(r.log).map(a => a.cycle)).toEqual([4, 5]);
    expect(cpu.registers.pc).toBe(0x1234);
    // Return address - 1 = $0402 (the high operand byte), pushed high first.
    expect(mem[0x01FD]).toBe(0x04);
    expect(mem[0x01FC]).toBe(0x02);
  });

  it('indexed loads only pay (and spend) the extra cycle on a page cross', () => {
    const { run } = makeCpu();
    const same = run([0xBD, 0x10, 0x02], (r) => { r.x = 1; });
    expect(same.returned).toBe(4);
    expect(same.log.at(-1)!.cycle).toBe(4);
    const cross = run([0xBD, 0xFF, 0x02], (r) => { r.x = 1; });
    expect(cross.returned).toBe(5);
    expect(cross.log.at(-1)!.cycle).toBe(5);
  });
});
