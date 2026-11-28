import React from 'react';
import { Chip } from '../Chip';
import { Led } from '../ui/Led';

interface ViaBreakoutProps {
  portA: number;
  portB: number;
  ddrA: number;
  ddrB: number;
  /** Timer 1 counter. */
  t1?: number;
  /** Interrupt flags (bit 7 = /IRQ asserted) and enable register. */
  ifr?: number;
  ier?: number;
  irq?: boolean;
  /** Push button wired to CA1 (pressed = low). */
  onCA1?: (level: boolean) => void;
  /** Push button wired to the CPU's /NMI. */
  onNmi?: () => void;
}

const hex = (v: number, digits: number) => v.toString(16).toUpperCase().padStart(digits, '0');

// IFR / IER bit names, bit 6 down to bit 0.
const IRQ_SOURCES = ['T1', 'T2', 'CB1', 'CB2', 'SR', 'CA1', 'CA2'] as const;

/** A momentary push button: held while the pointer is down on it. */
const PushButton: React.FC<{ label: string; title: string; onPress: () => void; onRelease?: () => void }> = ({ label, title, onPress, onRelease }) => (
  <button
    type="button"
    title={title}
    className="flex flex-col items-center gap-1 select-none"
    onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); onPress(); }}
    onPointerUp={() => onRelease?.()}
    onPointerCancel={() => onRelease?.()}
    onMouseDown={(e) => e.stopPropagation()}
  >
    <span className="h-5 w-5 rounded-full border border-black/60 bg-linear-to-b from-red-500 to-red-800 shadow-[0_2px_0_#3a0a0a,inset_0_1px_0_rgba(255,255,255,0.35)] active:translate-y-px active:shadow-[0_1px_0_#3a0a0a,inset_0_1px_0_rgba(255,255,255,0.2)]" />
    <span className="text-[8px] font-mono font-bold text-neutral-400">{label}</span>
  </button>
);

export const ViaBreakout: React.FC<ViaBreakoutProps> = ({ portA, portB, t1 = 0, ifr = 0, ier = 0, irq = false, onCA1, onNmi }) => {
  const getBits = (val: number) => Array.from({length: 8}, (_,i) => (val >> i) & 1);

  return (
    <div className="visualizer-panel relative bg-[#202025] p-4 rounded-xl shadow-2xl border border-neutral-700 flex flex-col items-center cursor-default min-w-[280px] w-[280px]">
       <div className="absolute top-2 left-3 text-[10px] font-bold text-neutral-600 tracking-widest uppercase">VIA I/O</div>

       <div className="flex gap-4 md:gap-8 items-center mt-4">

          {/* Port A LEDS */}
          <div className="flex flex-col items-end gap-1">
             <span className="text-[9px] font-bold text-neutral-500 mb-1">PORT A (CTRL)</span>
             {getBits(portA).reverse().map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                   <span className="text-[8px] font-mono text-neutral-500">PA{7-i}</span>
                   <Led on={!!b} color="yellow" small />
                </div>
             ))}
          </div>

          <Chip name="W65C22" pins={40} className="h-48 w-16 md:w-20" />

          {/* Port B LEDS */}
          <div className="flex flex-col items-start gap-1">
             <span className="text-[9px] font-bold text-neutral-500 mb-1">PORT B (DATA)</span>
             {getBits(portB).reverse().map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                   <Led on={!!b} color="green" small />
                   <span className="text-[8px] font-mono text-neutral-500">PB{7-i}</span>
                </div>
             ))}
          </div>
       </div>

       {/* Timers & interrupts */}
       <div className="mt-4 w-full rounded bg-black/30 p-2 font-mono">
          <div className="flex items-center justify-between text-[9px]">
             <span className="font-bold text-neutral-500">T1</span>
             <span className="tabular-nums text-cyan-300">${hex(t1, 4)}</span>
             <span className="font-bold text-neutral-500">IRQ</span>
             <Led on={irq} color="red" small />
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1 text-center" title="Interrupt sources: flag (top LED) and enable (bottom LED)">
             {IRQ_SOURCES.map((name, i) => {
                const bit = 0x40 >> i;
                return (
                   <div key={name} className="flex flex-col items-center gap-0.5">
                      <span className="text-[7px] text-neutral-500">{name}</span>
                      <Led on={(ifr & bit) !== 0} color="yellow" small />
                      <Led on={(ier & bit) !== 0} color="cyan" small />
                   </div>
                );
             })}
          </div>
       </div>

       {(onCA1 || onNmi) && (
          <div className="mt-3 flex w-full items-center justify-around">
             {onCA1 && (
                <PushButton
                   label="CA1 · IRQ"
                   title="Push button on the VIA's CA1 input (falling edge on press)"
                   onPress={() => onCA1(false)}
                   onRelease={() => onCA1(true)}
                />
             )}
             {onNmi && (
                <PushButton label="NMI" title="Push button on the CPU's /NMI input" onPress={onNmi} />
             )}
          </div>
       )}
    </div>
  );
};
