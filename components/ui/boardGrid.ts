// ============================================================================
// Board grid, in the style of ProtoSim's schematic canvas: fine lines every
// cell and brighter major lines every ten cells, very subtle on a near-black
// background.
//
// It is drawn in SCREEN space — a CSS background on the untransformed viewport
// that follows the pan/zoom — instead of living inside the scaled layer, so the
// lines stay exactly 1 px sharp at any zoom, like a canvas redrawn each frame.
// ============================================================================

import type { CSSProperties } from 'react';

/**
 * Board units per fine cell. ProtoSim's cell is 20 px at its default zoom of
 * 1; the board is usually fitted at ~0.45–0.6, so 40 units gives about the
 * same 17–24 px on screen.
 */
export const GRID_CELL = 40;
/** Fine cells per major cell (as in ProtoSim). */
export const GRID_MAJOR_EVERY = 10;
/** ProtoSim's dark canvas palette (canvas, canvasGridFine, canvasGridCoarse). */
export const GRID_COLORS = {
  background: '#0c0e0f',
  fine: '#111314',
  major: '#1a1d1f',
} as const;
/** Below this on-screen spacing the fine grid is hidden (it would turn to noise). */
export const MIN_FINE_PX = 6;

export interface PanZoomView {
  x: number;
  y: number;
  scale: number;
}

/**
 * Where board point (0, 0) lands on screen for a layer the size of the
 * viewport transformed as `translate(x, y) scale(s)` around its centre:
 * screen = centre + (p - centre) * s + (x, y).
 */
export function gridOrigin(view: PanZoomView, width: number, height: number): { x: number; y: number } {
  return {
    x: (width / 2) * (1 - view.scale) + view.x,
    y: (height / 2) * (1 - view.scale) + view.y,
  };
}

/** Background properties that draw the grid for this view on a viewport of `width` x `height`. */
export function boardGridStyle(view: PanZoomView, width: number, height: number): CSSProperties {
  const origin = gridOrigin(view, width, height);
  const fine = GRID_CELL * view.scale;
  const major = fine * GRID_MAJOR_EVERY;
  const lines = (color: string, size: number) => [
    { image: `linear-gradient(to right, ${color} 1px, transparent 1px)`, size },
    { image: `linear-gradient(to bottom, ${color} 1px, transparent 1px)`, size },
  ];
  // Major lines on top of the fine ones.
  const layers = [...lines(GRID_COLORS.major, major), ...(fine >= MIN_FINE_PX ? lines(GRID_COLORS.fine, fine) : [])];
  const at = `${origin.x.toFixed(2)}px ${origin.y.toFixed(2)}px`;
  return {
    backgroundColor: GRID_COLORS.background,
    backgroundImage: layers.map((l) => l.image).join(', '),
    backgroundSize: layers.map((l) => `${l.size.toFixed(3)}px ${l.size.toFixed(3)}px`).join(', '),
    backgroundPosition: layers.map(() => at).join(', '),
  };
}
