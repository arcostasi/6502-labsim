import { describe, it, expect } from 'vitest';
import { boardGridStyle, gridOrigin, GRID_CELL, GRID_MAJOR_EVERY, MIN_FINE_PX } from '../components/ui/boardGrid';

// Where the CSS transform `translate(x,y) scale(s)` (origin: centre) puts a
// board point, computed independently as a matrix product.
function project(p: { x: number; y: number }, view: { x: number; y: number; scale: number }, w: number, h: number) {
  const cx = w / 2, cy = h / 2;
  return { x: cx + view.x + view.scale * (p.x - cx), y: cy + view.y + view.scale * (p.y - cy) };
}

describe('board grid', () => {
  const W = 1200, H = 800;

  it('keeps grid lines glued to board points while panning and zooming', () => {
    for (const view of [{ x: 0, y: 0, scale: 1 }, { x: 160, y: 55, scale: 0.7 }, { x: -340, y: 90, scale: 1.8 }]) {
      const o = gridOrigin(view, W, H);
      const step = GRID_CELL * view.scale;
      for (const k of [-3, 0, 7, 25]) {
        const board = { x: k * GRID_CELL, y: k * GRID_CELL };
        const screen = project(board, view, W, H);
        expect(o.x + k * step).toBeCloseTo(screen.x, 6);
        expect(o.y + k * step).toBeCloseTo(screen.y, 6);
      }
    }
  });

  it('draws fine and major layers, dropping the fine one when too dense', () => {
    const near = boardGridStyle({ x: 0, y: 0, scale: 1 }, W, H);
    expect(String(near.backgroundImage).match(/linear-gradient/g)).toHaveLength(4);
    expect(String(near.backgroundSize)).toContain(`${(GRID_CELL * GRID_MAJOR_EVERY).toFixed(3)}px`);

    const far = boardGridStyle({ x: 0, y: 0, scale: (MIN_FINE_PX - 1) / GRID_CELL }, W, H);
    expect(String(far.backgroundImage).match(/linear-gradient/g)).toHaveLength(2);
  });
});
