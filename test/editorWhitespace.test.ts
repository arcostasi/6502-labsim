import { describe, it, expect } from 'vitest';
import { highlight } from '../components/CodeEditor';

const ALL = { spaces: true, tabs: true };

// The backdrop's visible text, with the space markers turned back into spaces.
const visibleText = (html: string) =>
  html
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll('·', ' ')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

describe('editor whitespace markers', () => {
  const source = [
    'RESET:  LDX #$FF        ; init stack',
    '\tLDA\t#<MSG\t; low byte & more',
    'MSG:    .BYTE "HELLO, WORLD"',
    '',
    '    \t  \tRTS',
  ].join('\n');

  it('keep every character in place (the caret stays aligned)', () => {
    for (const ws of [ALL, { spaces: true, tabs: false }, { spaces: false, tabs: true }]) {
      expect(visibleText(highlight(source, ws))).toBe(source);
    }
  });

  it('mark spaces as dots and tabs with their own character', () => {
    const html = highlight(source, ALL);
    expect(html).toContain('<span class="ws-space">··</span>');
    expect(html).toContain('<span class="ws-tab">\t</span>');
    // Tags stay intact: markers never land inside markup.
    expect(html.match(/<span\b/g)?.length).toBe(html.match(/<\/span>/g)?.length);
    expect(html).not.toMatch(/<span[^>]*ws-space[^>]*ws-space/);
  });

  it('never mark line breaks', () => {
    const html = highlight(source, ALL);
    expect(html.split('\n')).toHaveLength(source.split('\n').length);
    expect(html).not.toMatch(/[¶↵]/);
  });

  it('add nothing when both markers are off', () => {
    const html = highlight(source, { spaces: false, tabs: false });
    expect(html).not.toContain('ws-');
    expect(html).not.toContain('·');
  });
});
