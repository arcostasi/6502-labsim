// ============================================================================
// Retro UI primitives: 1980s instrument panels — indicator LEDs, segment
// readouts, level meters, lit keys and smoked glass — with a clean modern
// finish (thin borders, soft glows, crisp text). Plain CSS, so they stay
// sharp at any zoom.
// ============================================================================

import React from 'react';
import { Check, ChevronDown } from './Icons';

export type RetroTone = 'green' | 'red' | 'amber' | 'cyan' | 'blue' | 'magenta' | 'neutral';

// Tone -> bright colour and its RGB channels (for translucent tints).
const TONES: Record<RetroTone, { on: string; rgb: string }> = {
  green: { on: '#4ade80', rgb: '74 222 128' },
  red: { on: '#f87171', rgb: '248 113 113' },
  amber: { on: '#fbbf24', rgb: '251 191 36' },
  cyan: { on: '#22d3ee', rgb: '34 211 238' },
  blue: { on: '#60a5fa', rgb: '96 165 250' },
  magenta: { on: '#e879f9', rgb: '232 121 249' },
  neutral: { on: '#d4d4d4', rgb: '212 212 212' },
};

/** The tone's colour, optionally as a translucent tint (`alpha` 0..1). */
export const toneColor = (tone: RetroTone, alpha?: number): string =>
  alpha === undefined ? TONES[tone].on : `rgb(${TONES[tone].rgb} / ${alpha})`;

/** Synthwave accent: cyan → violet → magenta → amber. */
export const SYNTH_GRADIENT = 'linear-gradient(90deg, #22d3ee 0%, #818cf8 35%, #e879f9 65%, #fbbf24 100%)';

/**
 * Shell surfaces, shared by the tool UI (top bars, editor, dialogs):
 * `base` is the deepest background, `panel` the raised bars on top of it.
 */
export const SHELL = { base: '#0b0d10', panel: '#0f1216', raised: '#12161b' } as const;

/** Soft cyan / magenta light falling on a shell surface (a background-image). */
export const SHELL_GLOW = [
  'radial-gradient(ellipse 80% 45% at 15% 0%, rgba(34,211,238,0.10), transparent 70%)',
  'radial-gradient(ellipse 60% 40% at 100% 100%, rgba(232,121,249,0.07), transparent 70%)',
].join(', ');

/** Thin glowing accent line in the synthwave gradient. */
export const NeonRule: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`h-[2px] w-full shrink-0 ${className}`}
    style={{ background: SYNTH_GRADIENT, boxShadow: '0 0 12px rgba(167, 139, 250, 0.45)' }}
  />
);

/** Smoked-glass checkbox with a lit check mark when ticked. */
export const RetroCheckbox: React.FC<{
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  tone?: RetroTone;
  label: string;
}> = ({ checked, onChange, disabled, tone = 'green', label }) => (
  <label className={`group relative inline-flex shrink-0 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
    <input
      type="checkbox"
      className="peer sr-only"
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      aria-label={label}
    />
    <span
      className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-[background,border-color,box-shadow] duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-300/70 peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-black"
      style={{
        background: checked
          ? `linear-gradient(180deg, ${toneColor(tone, 0.38)}, ${toneColor(tone, 0.14)})`
          : 'linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0.02))',
        borderColor: checked ? toneColor(tone, 0.85) : 'rgba(255,255,255,0.16)',
        boxShadow: checked
          ? `0 0 0 3px ${toneColor(tone, 0.10)}, 0 0 12px ${toneColor(tone, 0.35)}, inset 0 1px 0 rgba(255,255,255,0.22)`
          : 'inset 0 1px 0 rgba(255,255,255,0.08), inset 0 -1px 0 rgba(0,0,0,0.35)',
      }}
    >
      {checked && <Check size={12} style={{ color: '#f0fdf4' }} />}
    </span>
  </label>
);

/** A round indicator LED; `blink` for activity. */
export const StatusLed: React.FC<{ tone: RetroTone; on: boolean; blink?: boolean; title?: string }> = ({ tone, on, blink, title }) => (
  <span
    title={title}
    className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${blink ? 'animate-pulse' : ''}`}
    style={{
      background: on
        ? `radial-gradient(circle at 35% 30%, #ffffffcc 0 18%, ${toneColor(tone)} 55%, ${toneColor(tone, 0.75)})`
        : 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.14), rgba(255,255,255,0.04) 70%)',
      boxShadow: on
        ? `0 0 0 1px ${toneColor(tone, 0.6)}, 0 0 10px ${toneColor(tone, 0.55)}`
        : '0 0 0 1px rgba(255,255,255,0.12), inset 0 1px 2px rgba(0,0,0,0.6)',
    }}
  />
);

/**
 * Segment-readout counter: a labelled instrument tile with lit digits over
 * faint unlit "8"s and a glowing underline in the tone's colour.
 */
export const LedCounter: React.FC<{ value: number; digits?: number; tone: RetroTone; label: string }> = ({ value, digits = 3, tone, label }) => {
  const text = String(Math.max(0, value)).padStart(digits, ' ').slice(-digits);
  return (
    <div className="relative min-w-[92px] overflow-hidden rounded-lg border border-white/[0.07] bg-black/45 px-3 pb-2 pt-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_4px_14px_rgba(0,0,0,0.35)]">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-400">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: toneColor(tone), boxShadow: `0 0 6px ${toneColor(tone, 0.8)}` }} />
        {label}
      </div>
      <div className="relative mt-1 text-[26px] font-semibold leading-none tabular-nums tracking-[0.04em]">
        <span style={{ color: toneColor(tone, 0.08) }}>{'8'.repeat(digits)}</span>
        <span
          className="absolute inset-0 whitespace-pre"
          style={{ color: toneColor(tone), textShadow: `0 0 10px ${toneColor(tone, 0.35)}` }}
        >
          {text}
        </span>
      </div>
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[2px]"
        style={{ background: `linear-gradient(90deg, transparent, ${toneColor(tone, 0.9)}, transparent)` }}
      />
    </div>
  );
};

/** Progress as a row of discrete lit blocks, like an 80s level meter. */
export const SegmentBar: React.FC<{ value: number; segments?: number; tone: RetroTone }> = ({ value, segments = 48, tone }) => {
  const lit = Math.round(Math.max(0, Math.min(1, value)) * segments);
  return (
    <div
      className="flex gap-[3px] rounded-lg border border-white/[0.07] bg-black/45 p-1.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.6)]"
      role="progressbar"
      aria-valuenow={Math.round(value * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: segments }, (_, i) => {
        const on = i < lit;
        return (
          <span
            key={i}
            className="h-2 flex-1 rounded-[2px] transition-[background,box-shadow] duration-200"
            style={{
              background: on ? `linear-gradient(180deg, ${toneColor(tone)}, ${toneColor(tone, 0.7)})` : toneColor(tone, 0.08),
              boxShadow: on ? `0 0 6px ${toneColor(tone, 0.45)}` : 'none',
            }}
          />
        );
      })}
    </div>
  );
};

/** Glass key colours for a tone (neutral = smoked glass, no glow). */
const keyStyle = (tone: RetroTone, lit = true): React.CSSProperties => {
  if (tone === 'neutral' || !lit) {
    return {
      color: '#e5e5e5',
      borderColor: 'rgba(255,255,255,0.13)',
      background: 'linear-gradient(180deg, rgba(255,255,255,0.09), rgba(255,255,255,0.03))',
      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 1px 0 rgba(0,0,0,0.6)',
    };
  }
  return {
    color: toneColor(tone),
    borderColor: toneColor(tone, 0.55),
    background: `linear-gradient(180deg, ${toneColor(tone, 0.24)}, ${toneColor(tone, 0.09)})`,
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), 0 1px 0 rgba(0,0,0,0.6), 0 4px 16px ${toneColor(tone, 0.2)}`,
  };
};

const KEY_BASE = 'inline-flex shrink-0 items-center justify-center rounded-lg border font-mono font-semibold uppercase leading-none transition-[filter,transform,background,color,border-color] duration-100 enabled:cursor-pointer enabled:hover:brightness-125 enabled:active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 disabled:cursor-not-allowed disabled:opacity-40';

/** A lit panel key: tinted glass with a thin coloured edge and soft glow. */
export const RetroButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: RetroTone; size?: 'sm' | 'md' }> = ({
  tone = 'neutral', size = 'md', className = '', style, children, ...rest
}) => (
  <button
    type="button"
    {...rest}
    className={`${KEY_BASE} ${size === 'sm' ? 'gap-1.5 px-2.5 py-[7px] text-[11px] tracking-[0.1em]' : 'gap-2 px-4 py-2 text-[12px] tracking-[0.1em]'} ${className}`}
    style={{ ...keyStyle(tone), ...style }}
  >
    {children}
  </button>
);

/**
 * Square icon key. `glass` has a visible edge (top bars); `ghost` only shows
 * on hover (floating toolbars). `active` lights it in its tone.
 */
export const IconButton: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: RetroTone;
  active?: boolean;
  variant?: 'glass' | 'ghost';
  size?: 'xs' | 'sm' | 'md';
}> = ({ tone = 'cyan', active = false, variant = 'glass', size = 'md', className = '', style, children, ...rest }) => {
  const dims = size === 'xs' ? 'h-6 w-6 rounded-md!' : size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  const look = active
    ? keyStyle(tone)
    : variant === 'ghost'
      ? undefined
      : { ...keyStyle('neutral'), color: '#a3a3a3' };
  return (
    <button
      type="button"
      {...rest}
      className={`${KEY_BASE} ${dims} ${!active && variant === 'ghost' ? 'border-transparent text-neutral-400 hover:border-white/10 hover:bg-white/[0.06] hover:text-neutral-100' : ''} ${!active && variant === 'glass' ? 'hover:text-neutral-100!' : ''} ${className}`}
      style={{ ...look, ...style }}
    >
      {children}
    </button>
  );
};

/** Smoked-glass drop-down with an optional leading icon, in a tone colour. */
export const RetroSelect: React.FC<React.SelectHTMLAttributes<HTMLSelectElement> & {
  tone?: RetroTone;
  icon?: React.ReactNode;
  wrapperClassName?: string;
}> = ({ tone = 'neutral', icon, wrapperClassName = '', className = '', children, ...rest }) => (
  <div className={`relative flex min-w-0 items-center ${wrapperClassName}`}>
    {icon && (
      <span className="pointer-events-none absolute left-2.5 flex" style={{ color: toneColor(tone === 'neutral' ? 'cyan' : tone) }}>
        {icon}
      </span>
    )}
    <select
      {...rest}
      className={`retro-select w-full min-w-0 cursor-pointer appearance-none truncate rounded-lg border border-white/10 bg-linear-to-b from-white/[0.07] to-white/[0.02] py-[7px] pr-7 font-mono text-[12px] font-medium leading-none outline-none transition-[border-color,box-shadow] hover:border-white/20 focus-visible:border-cyan-300/60 focus-visible:ring-2 focus-visible:ring-cyan-300/25 disabled:cursor-not-allowed disabled:opacity-50 ${icon ? 'pl-7' : 'pl-3'} ${className}`}
      style={{ color: tone === 'neutral' ? '#e5e5e5' : toneColor(tone), boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)' }}
    >
      {children}
    </select>
    <ChevronDown size={12} className="pointer-events-none absolute right-2.5 text-neutral-400" />
  </div>
);

/** A tiny caption with a lit dot, as on an instrument tile. */
export const TileLabel: React.FC<{ tone: RetroTone; children: React.ReactNode }> = ({ tone, children }) => (
  <span className="flex items-center gap-1.5 text-[9px] font-semibold uppercase leading-none tracking-[0.18em] text-neutral-500">
    <span className="h-1.5 w-1.5 rounded-full" style={{ background: toneColor(tone), boxShadow: `0 0 6px ${toneColor(tone, 0.8)}` }} />
    {children}
  </span>
);

/** A row of bit LEDs, MSB first, grouped in nibbles. */
export const BitLeds: React.FC<{ value: number; bits: number; tone: RetroTone }> = ({ value, bits, tone }) => (
  <span className="flex items-center gap-[3px]" aria-hidden="true">
    {Array.from({ length: bits }, (_, i) => {
      const bit = bits - 1 - i;
      const on = (value >> bit) & 1;
      return (
        <span
          key={bit}
          className={`h-2 w-2 rounded-full ${i > 0 && i % 4 === 0 ? 'ml-1.5' : ''}`}
          style={{
            background: on ? `radial-gradient(circle at 35% 30%, #ffffffaa 0 15%, ${toneColor(tone)} 55%)` : toneColor(tone, 0.12),
            boxShadow: on ? `0 0 6px ${toneColor(tone, 0.7)}` : `inset 0 0 0 1px ${toneColor(tone, 0.1)}`,
          }}
        />
      );
    })}
  </span>
);
