
import React from 'react';

interface LedProps {
  on: boolean;
  label?: string;
  color?: 'red' | 'green' | 'yellow' | 'cyan';
  small?: boolean;
}

const LED_ON: Record<NonNullable<LedProps['color']>, string> = {
  red: 'bg-red-500 shadow-[0_0_8px_#f00]',
  green: 'bg-green-500 shadow-[0_0_8px_#0f0]',
  yellow: 'bg-yellow-400 shadow-[0_0_8px_#fb0]',
  cyan: 'bg-cyan-400 shadow-[0_0_8px_#0ff]',
};

const LED_OFF: Record<NonNullable<LedProps['color']>, string> = {
  red: 'bg-red-900',
  green: 'bg-green-900',
  yellow: 'bg-yellow-900',
  cyan: 'bg-cyan-900',
};

export const Led: React.FC<LedProps> = ({ on, label, color = 'red', small }) => {
  const bgOn = LED_ON[color];
  const bgOff = LED_OFF[color];
  const size = small ? 'w-1.5 h-1.5' : 'w-2.5 h-2.5';

  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`rounded-full transition-all duration-100 border border-black/30 ${size} ${on ? bgOn : bgOff}`} />
      {label && <span className="text-[9px] font-mono text-neutral-400">{label}</span>}
    </div>
  );
};
