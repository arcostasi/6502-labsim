import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Icon, ICON_NAMES, Check, Settings } from '../components/ui/Icons';

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe('vector icons', () => {
  it('render as 24x24 stroked SVGs with some content', () => {
    for (const name of ICON_NAMES) {
      const svg = render(createElement(Icon, { name }));
      expect(svg, name).toMatch(/^<svg[^>]*viewBox="0 0 24 24"/);
      expect(svg, name).toContain('stroke="currentColor"');
      expect(svg, name).toMatch(/<(path|circle|rect)\b/);
    }
  });

  it('have well-formed path data (no NaN or stray characters)', () => {
    for (const name of ICON_NAMES) {
      const svg = render(createElement(Icon, { name }));
      for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) {
        expect(d, name).not.toMatch(/NaN|undefined/);
        expect(d, name).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/);
      }
    }
  });

  it('honour size, stroke width overrides and titles', () => {
    const svg = render(createElement(Check, { size: 12, title: 'done' }));
    expect(svg).toContain('width="12"');
    expect(svg).toContain('stroke-width="2.6"');
    expect(svg).toContain('<title>done</title>');
    expect(svg).toContain('role="img"');
    expect(render(createElement(Settings, { strokeWidth: 1 }))).toContain('stroke-width="1"');
  });
});
