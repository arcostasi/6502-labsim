// ============================================================================
// Icon set: modern vector icons with an 80s accent.
//
// 24x24 grid, rounded 1.75 px strokes in currentColor, and a translucent
// "duotone" fill on the main shape — a nod to backlit panels and neon glass
// without the pixelation. Pure SVG, so icons stay sharp at any zoom.
//
// The exported components keep the names of the Lucide icons they replaced
// and accept the same `size` / `className` props.
// ============================================================================

import React from 'react';

/** Outline only. */
const L: React.FC<{ d: string }> = ({ d }) => <path d={d} />;
/** Main shape: translucent fill plus outline. */
const A: React.FC<{ d: string }> = ({ d }) => <path d={d} fill="currentColor" fillOpacity={0.18} />;
const Circle: React.FC<{ cx: number; cy: number; r: number; kind?: 'line' | 'accent' | 'solid' | 'faint' }> = ({ cx, cy, r, kind = 'line' }) => {
  if (kind === 'solid') return <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;
  if (kind === 'accent') return <circle cx={cx} cy={cy} r={r} fill="currentColor" fillOpacity={0.18} />;
  if (kind === 'faint') return <circle cx={cx} cy={cy} r={r} strokeOpacity={0.25} />;
  return <circle cx={cx} cy={cy} r={r} />;
};
const Rect: React.FC<{ x: number; y: number; w: number; h: number; rx?: number; accent?: boolean }> = ({ x, y, w, h, rx = 2, accent }) => (
  <rect x={x} y={y} width={w} height={h} rx={rx} fill={accent ? 'currentColor' : 'none'} fillOpacity={accent ? 0.18 : undefined} />
);

/** A gear outline with `teeth` teeth, generated so the teeth are even. */
function gearPath(teeth: number, outer: number, inner: number, cx = 12, cy = 12): string {
  const pts: string[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step - Math.PI / 2;
    const corners = [
      [inner, a - step * 0.5], [inner, a - step * 0.22],
      [outer, a - step * 0.14], [outer, a + step * 0.14],
      [inner, a + step * 0.22],
    ];
    for (const [r, t] of corners) pts.push(`${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}
const GEAR = gearPath(8, 9.5, 7.2);

/**
 * The 6502 Laboratory mark: a 6502 in its DIP package (pins, the notch on
 * the left) with a clock signal running across the die — the CPU on the
 * bench, under the scope. `fill`/`stroke` default to currentColor.
 */
const LabChipShape: React.FC<{ paint?: string }> = ({ paint = 'currentColor' }) => (
  <>
    <path d="M5 7h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1.25a1.75 1.75 0 0 0 0-3.5V9a2 2 0 0 1 2-2z" fill={paint} fillOpacity={0.18} stroke={paint} />
    <path d="M6 3.5V7M10 3.5V7M14 3.5V7M18 3.5V7M6 17v3.5M10 17v3.5M14 17v3.5M18 17v3.5" stroke={paint} />
    <path d="M6.5 14H9v-4h3v4h3v-4h2.5" stroke={paint} />
  </>
);

const ICONS = {
  cpu: (
    <>
      <Rect x={5} y={5} w={14} h={14} rx={2.5} accent />
      <Rect x={9} y={9} w={6} h={6} rx={1} />
      <L d="M9 2v3M12 2v3M15 2v3M9 19v3M12 19v3M15 19v3M2 9h3M2 12h3M2 15h3M19 9h3M19 12h3M19 15h3" />
    </>
  ),
  bot: (
    <>
      <Rect x={4} y={8} w={16} h={12} rx={3} accent />
      <L d="M12 4.5V8M2 13v3M22 13v3M9.5 16.5h5" />
      <Circle cx={12} cy={3.5} r={1} kind="solid" />
      <Circle cx={9} cy={12.5} r={1.3} kind="solid" />
      <Circle cx={15} cy={12.5} r={1.3} kind="solid" />
    </>
  ),
  bug: (
    <>
      <A d="M12 8.5c2.8 0 5 2.4 5 5.5v1.5c0 3-2.2 5.5-5 5.5s-5-2.5-5-5.5V14c0-3.1 2.2-5.5 5-5.5z" />
      <L d="M9 9a3 3 0 0 1 6 0M9.5 6.5 7.5 4M14.5 6.5l2-2.5M12 9v12M7 13H3M7 17H3.5M17 13h4M17 17h3.5M7.5 20 5.5 21.5M16.5 20l2 1.5" />
    </>
  ),
  zoomIn: (
    <>
      <Circle cx={11} cy={11} r={7} kind="accent" />
      <L d="m16.2 16.2 4.8 4.8M11 8v6M8 11h6" />
    </>
  ),
  zoomOut: (
    <>
      <Circle cx={11} cy={11} r={7} kind="accent" />
      <L d="m16.2 16.2 4.8 4.8M8 11h6" />
    </>
  ),
  fit: (
    <>
      <L d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
      <Rect x={8} y={8} w={8} h={8} rx={1.5} accent />
    </>
  ),
  fullscreen: (
    <L d="M4 9V4h5M4 4l5.5 5.5M20 9V4h-5M20 4l-5.5 5.5M4 15v5h5M4 20l5.5-5.5M20 15v5h-5M20 20l-5.5-5.5" />
  ),
  move: (
    <L d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
  ),
  grip: (
    <>
      <Circle cx={9} cy={6} r={1.3} kind="solid" />
      <Circle cx={15} cy={6} r={1.3} kind="solid" />
      <Circle cx={9} cy={12} r={1.3} kind="solid" />
      <Circle cx={15} cy={12} r={1.3} kind="solid" />
      <Circle cx={9} cy={18} r={1.3} kind="solid" />
      <Circle cx={15} cy={18} r={1.3} kind="solid" />
    </>
  ),
  fileCode: (
    <>
      <A d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <L d="M14 3v5h5M10 12l-2 2.5 2 2.5M14 12l2 2.5-2 2.5" />
    </>
  ),
  flask: (
    <>
      <A d="M7.4 14.5h9.2l2.6 4.5a1.5 1.5 0 0 1-1.3 2.3H6.1A1.5 1.5 0 0 1 4.8 19z" />
      <L d="M9 3h6M10 3v6.2L4.8 19a1.5 1.5 0 0 0 1.3 2.3h11.8a1.5 1.5 0 0 0 1.3-2.3L14 9.2V3" />
      <Circle cx={10.5} cy={17.5} r={0.9} kind="solid" />
      <Circle cx={13.8} cy={16.4} r={0.7} kind="solid" />
    </>
  ),
  play: <A d="M7 5.2v13.6a1.2 1.2 0 0 0 1.8 1l11-6.8a1.2 1.2 0 0 0 0-2L8.8 4.2A1.2 1.2 0 0 0 7 5.2z" />,
  pause: (
    <>
      <Rect x={6} y={4.5} w={4} h={15} rx={1.2} accent />
      <Rect x={14} y={4.5} w={4} h={15} rx={1.2} accent />
    </>
  ),
  step: (
    <>
      <A d="M5 5.8v12.4a1.2 1.2 0 0 0 1.8 1l9.6-6.2a1.2 1.2 0 0 0 0-2L6.8 4.8A1.2 1.2 0 0 0 5 5.8z" />
      <L d="M19.5 5v14" />
    </>
  ),
  stop: <Rect x={5} y={5} w={14} h={14} rx={2.5} accent />,
  reset: (
    <>
      <L d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" />
      <L d="M4.5 4.5V9H9" />
    </>
  ),
  trash: (
    <>
      <A d="M6 7l1 12.2A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.8L18 7z" />
      <L d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M10 11v6M14 11v6" />
    </>
  ),
  arrowRight: <L d="M4 12h15M13 6l6 6-6 6" />,
  sun: (
    <>
      <Circle cx={12} cy={12} r={4} kind="accent" />
      <L d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  checkCircle: (
    <>
      <Circle cx={12} cy={12} r={9} kind="accent" />
      <L d="m8 12.4 2.8 2.8L16.2 9.6" />
    </>
  ),
  xCircle: (
    <>
      <Circle cx={12} cy={12} r={9} kind="accent" />
      <L d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} kind="accent" />
      <L d="M12 7v5l3.5 2" />
    </>
  ),
  spinner: (
    <>
      <Circle cx={12} cy={12} r={8.5} kind="faint" />
      <L d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" />
    </>
  ),
  chevronDown: <L d="m6 9 6 6 6-6" />,
  chevronRight: <L d="m9 6 6 6-6 6" />,
  terminal: (
    <>
      <Rect x={3} y={4} w={18} h={16} rx={2.5} accent />
      <L d="m7 9.5 3 2.5-3 2.5M12.5 15H17" />
    </>
  ),
  send: (
    <>
      <A d="M21 3 14.5 21l-4.2-7.3L3 9.5z" />
      <L d="M21 3 10.3 13.7" />
    </>
  ),
  keyboard: (
    <>
      <Rect x={2.5} y={6} w={19} h={12} rx={2} accent />
      <L d="M6.5 9.5h.01M10 9.5h.01M13.5 9.5h.01M17 9.5h.01M8.2 12.5h.01M11.7 12.5h.01M15.2 12.5h.01M8 15.2h8" />
    </>
  ),
  monitor: (
    <>
      <Rect x={2.5} y={3.5} w={19} h={13} rx={2} accent />
      <L d="M12 16.5V20M8 20.5h8" />
    </>
  ),
  monitorDot: (
    <>
      <Rect x={2.5} y={3.5} w={19} h={13} rx={2} accent />
      <L d="M12 16.5V20M8 20.5h8" />
      <Circle cx={12} cy={10} r={2} kind="solid" />
    </>
  ),
  settings: (
    <>
      <A d={GEAR} />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  type: <L d="M5 7V4.5h14V7M12 4.5v15M9 19.5h6" />,
  upload: (
    <>
      <L d="M12 15V3.5M7 8.5l5-5 5 5" />
      <A d="M4 14.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3.5" />
    </>
  ),
  hardDrive: (
    <>
      <A d="M4.5 12 7 5.6A2 2 0 0 1 8.9 4.3h6.2A2 2 0 0 1 17 5.6l2.5 6.4M2.5 14a2 2 0 0 1 2-2h15a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2z" />
      <L d="M6 16h6" />
      <Circle cx={17.5} cy={16} r={1.1} kind="solid" />
    </>
  ),
  music: (
    <>
      <L d="M9 18V5.5l11-2V16" />
      <Circle cx={6} cy={18} r={3} kind="accent" />
      <Circle cx={17} cy={16} r={3} kind="accent" />
    </>
  ),
  volume: (
    <>
      <A d="M11 5 6.5 9H3.5v6h3l4.5 4z" />
      <L d="M15.5 8.8a4.5 4.5 0 0 1 0 6.4M18.4 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  volumeOff: (
    <>
      <A d="M11 5 6.5 9H3.5v6h3l4.5 4z" />
      <L d="m16 9.5 5 5M21 9.5l-5 5" />
    </>
  ),
  check: <L d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <L d="M6 6l12 12M18 6 6 18" />,
  filePlus: (
    <>
      <A d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <L d="M14 3v5h5M12 11.5v6M9 14.5h6" />
    </>
  ),
  lab: <LabChipShape />,
  space: <L d="M4 9.5v5h16v-5" />,
  tab: <L d="M3 12h13M12 7.5l4.5 4.5-4.5 4.5M20.5 6v12" />,
} satisfies Record<string, React.ReactNode>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export interface IconProps {
  size?: number;
  className?: string;
  title?: string;
  style?: React.CSSProperties;
  strokeWidth?: number;
}

export const Icon: React.FC<IconProps & { name: IconName }> = ({ name, size = 16, className, title, style, strokeWidth = 1.75 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ flexShrink: 0, ...style }}
    role={title ? 'img' : undefined}
    aria-hidden={title ? undefined : true}
  >
    {title && <title>{title}</title>}
    {ICONS[name]}
  </svg>
);

const icon = (name: IconName, defaults?: Partial<IconProps>) => {
  const C: React.FC<IconProps> = (props) => <Icon name={name} {...defaults} {...props} />;
  C.displayName = `Icon(${name})`;
  return C;
};

// Names match the Lucide icons they replace.
export const ArrowRight = icon('arrowRight');
export const Bot = icon('bot');
export const Bug = icon('bug');
export const Check = icon('check', { strokeWidth: 2.6 });
export const CheckCircle2 = icon('checkCircle');
export const ChevronDown = icon('chevronDown', { strokeWidth: 2.2 });
export const ChevronRight = icon('chevronRight', { strokeWidth: 2.2 });
export const Clock = icon('clock');
export const Cpu = icon('cpu');
export const FileCode = icon('fileCode');
export const FilePlus = icon('filePlus');
export const FlaskConical = icon('flask');
export const Fullscreen = icon('fullscreen');
export const GripVertical = icon('grip');
export const HardDrive = icon('hardDrive');
export const Keyboard = icon('keyboard');
export const Loader2 = icon('spinner', { strokeWidth: 2.2 });
export const Maximize = icon('fit');
export const Monitor = icon('monitor');
export const MonitorDot = icon('monitorDot');
export const Move = icon('move');
export const Music = icon('music');
export const Pause = icon('pause');
export const Play = icon('play');
export const RotateCcw = icon('reset');
export const Send = icon('send');
export const Settings = icon('settings');
export const Square = icon('stop');
export const StepForward = icon('step');
export const Sun = icon('sun');
export const Terminal = icon('terminal');
export const Trash2 = icon('trash');
export const Type = icon('type');
export const Upload = icon('upload');
export const Volume2 = icon('volume');
export const X = icon('close', { strokeWidth: 2 });
export const LabChip = icon('lab');
export const SpaceMark = icon('space', { strokeWidth: 2 });
export const TabMark = icon('tab', { strokeWidth: 2 });

/** The 6502 Laboratory logo: the lab chip drawn in the synthwave gradient. */
export const LabLogo: React.FC<{ size?: number; className?: string; title?: string }> = ({ size = 24, className, title }) => {
  const id = `lab-logo-${React.useId().replace(/:/g, '')}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ flexShrink: 0 }}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id={id} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#67e8f9" />
          <stop offset="0.5" stopColor="#a5b4fc" />
          <stop offset="1" stopColor="#f0abfc" />
        </linearGradient>
      </defs>
      <LabChipShape paint={`url(#${id})`} />
    </svg>
  );
};
export const VolumeX = icon('volumeOff');
export const XCircle = icon('xCircle');
export const ZoomIn = icon('zoomIn');
export const ZoomOut = icon('zoomOut');
