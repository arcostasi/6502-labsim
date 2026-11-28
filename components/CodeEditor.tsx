
import React, { useRef, useEffect, useState, useMemo } from 'react';

/** Which whitespace the editor marks (line breaks are never marked). */
export interface WhitespaceMarks {
  spaces: boolean;
  tabs: boolean;
}

interface CodeEditorProps {
  value: string;
  onChange: (val: string) => void;
  activeLine?: number;
  readOnly?: boolean;
  whitespace?: WhitespaceMarks;
  /** Source lines (0-based) holding a breakpoint. */
  breakpoints?: ReadonlySet<number>;
  /** Called with the line whose number was clicked in the gutter. */
  onToggleBreakpoint?: (line: number) => void;
}

const LINE_HEIGHT = 21; // px, matches leading-5.25
const PAD_TOP = 16;     // px, matches pt-4 / p-4

// Mnemonics, including the MACRO-10 / M6502 addressing-mode suffixes used by
// Microsoft BASIC's source (LDAI = immediate, LDADY = (zp),Y, JMPD = indirect).
const MNEMONIC_RE = /\b(?:ADC|AND|ASL|BCC|BCS|BEQ|BIT|BMI|BNE|BPL|BRK|BVC|BVS|CLC|CLD|CLI|CLV|CMP|CPX|CPY|DEC|DEX|DEY|EOR|INC|INX|INY|JMP|JSR|LDA|LDX|LDY|LSR|NOP|ORA|PHA|PHP|PLA|PLP|ROL|ROR|RTI|RTS|SBC|SEC|SED|SEI|STA|STX|STY|TAX|TAY|TSX|TXA|TXS|TYA)(?:I|DY|DX|D)?\b/gi;

const escapeHtml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Simple syntax highlighting (HTML for the backdrop behind the textarea).
// Each line is split at its comment BEFORE escaping: otherwise the ";" of an
// escaped "&lt;" would be taken for a comment, and every <, > or & would shift
// the coloured text one character away from the caret.
function highlightLine(line: string): string {
  let quote = false;
  let commentAt = -1;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quote = !quote;
    else if (line[i] === ';' && !quote) { commentAt = i; break; }
  }
  const code = commentAt >= 0 ? line.slice(0, commentAt) : line;
  const comment = commentAt >= 0 ? line.slice(commentAt) : '';
  const html = escapeHtml(code)
    .replaceAll(MNEMONIC_RE, '<span class="text-blue-400 font-bold">$&</span>')
    .replaceAll(/\b([A-Z][A-Z0-9_]*):/gi, '<span class="text-yellow-500 font-bold">$1:</span>')
    .replaceAll(/(\$[0-9A-F]{1,4}|%[01]{8}|#\d+|\^O[0-7]+)/gi, '<span class="text-purple-400">$1</span>')
    .replaceAll(/\.ORG/gi, '<span class="text-pink-500 font-bold">.ORG</span>');
  return comment ? `${html}<span class="text-green-600 italic">${escapeHtml(comment)}</span>` : html;
}

// Whitespace markers go into the TEXT parts of the highlighted HTML, never
// inside tags. A run of spaces becomes as many middle dots (same advance in a
// monospace font, so nothing moves); a tab keeps its own character, so tab
// stops are unchanged, and CSS draws an arrow across it (.ws-tab).
// Spaces are done first: the tab span's own markup contains a space.
function markWhitespace(html: string, ws: WhitespaceMarks): string {
  if (!ws.spaces && !ws.tabs) return html;
  return html
    .split(/(<[^>]*>)/)
    .map((part, i) => {
      if (i % 2 === 1) return part; // a tag
      let out = part;
      if (ws.spaces) out = out.replaceAll(/ +/g, (run) => `<span class="ws-space">${'·'.repeat(run.length)}</span>`);
      if (ws.tabs) out = out.replaceAll('\t', '<span class="ws-tab">\t</span>');
      return out;
    })
    .join('');
}

export function highlight(text: string, ws: WhitespaceMarks = { spaces: false, tabs: false }): string {
  return text.split('\n').map((line) => markWhitespace(highlightLine(line), ws)).join('\n');
}

const NO_MARKS: WhitespaceMarks = { spaces: false, tabs: false };

const CodeEditorBase: React.FC<CodeEditorProps> = ({ value, onChange, activeLine, readOnly, whitespace = NO_MARKS, breakpoints, onToggleBreakpoint }) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const handleScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    setScrollTop(ta.scrollTop);
    if (backdropRef.current) {
      backdropRef.current.scrollTop = ta.scrollTop;
      backdropRef.current.scrollLeft = ta.scrollLeft;
    }
  };

  // Highlighting and the line-number column are memoised: the running CPU
  // moves the active line many times a second and must not rebuild either
  // (Microsoft BASIC's source alone is ~7,000 lines).
  const { spaces, tabs } = whitespace;
  const highlighted = useMemo(() => highlight(value, { spaces, tabs }) + '<br/>', [value, spaces, tabs]);
  const lineCount = useMemo(() => value.split('\n').length, [value]);
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, i) => (
      <div key={i} className="h-5.25 pr-2 flex items-center justify-end">{i + 1}</div>
    )),
    [lineCount],
  );

  const hasActive = activeLine !== undefined && activeLine !== -1;

  // Gutter click -> the line under the pointer.
  const handleGutterClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onToggleBreakpoint) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const line = Math.floor((e.clientY - rect.top - PAD_TOP + scrollTop) / LINE_HEIGHT);
    if (line >= 0 && line < lineCount) onToggleBreakpoint(line);
  };

  // Breakpoint dots scroll with the line numbers (the gutter clips them).
  const breakpointMarks = breakpoints && breakpoints.size > 0
    ? [...breakpoints].filter((line) => line < lineCount).map((line) => (
      <div
        key={line}
        className="pointer-events-none absolute left-1.5 h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.8)]"
        style={{ top: PAD_TOP + line * LINE_HEIGHT - scrollTop + (LINE_HEIGHT - 10) / 2 }}
      />
    ))
    : null;

  // Auto-scroll to keep the active line centred.
  useEffect(() => {
    if (hasActive && textareaRef.current) {
      const scrollPos = (activeLine! * LINE_HEIGHT) - (textareaRef.current.clientHeight / 2) + (LINE_HEIGHT / 2);
      textareaRef.current.scrollTo({ top: scrollPos, behavior: 'smooth' });
    }
  }, [activeLine, hasActive]);

  return (
    <div className="relative w-full h-full flex bg-[#0e1114] overflow-hidden font-mono">
      {/* Line Numbers & Execution Indicator: an amber terminal margin */}
      <div
        className={`relative w-14 shrink-0 bg-[#0b0d10] text-amber-700/70 text-right border-r border-white/[0.06] pt-4 pb-4 select-none overflow-hidden text-[12px] font-medium tracking-wide ${onToggleBreakpoint ? 'cursor-pointer' : ''}`}
        onClick={handleGutterClick}
        title={onToggleBreakpoint ? 'Click a line number to set or clear a breakpoint' : undefined}
      >
        <div style={{ transform: `translateY(-${scrollTop}px)` }}>
          {lineNumbers}
        </div>
        {breakpointMarks}
        {/* Execution pointer: an amber arrow tag over the line number, its tip
            pointing at the code. The glow sits on the wrapper because a
            filter on the clipped shape itself would be clipped away. */}
        {hasActive && (
          <div
            className="pointer-events-none absolute left-1 right-0 drop-shadow-[0_0_7px_rgba(251,191,36,0.55)]"
            style={{ top: 16 + activeLine! * LINE_HEIGHT - scrollTop, height: LINE_HEIGHT }}
          >
            <div
              className="flex h-full items-center justify-end pr-2.5 text-[12px] font-bold tabular-nums text-[#241703]"
              style={{
                background: 'linear-gradient(90deg, #f59e0b, #fcd34d)',
                clipPath: 'polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)',
                borderRadius: '4px 0 0 4px',
              }}
            >
              {activeLine! + 1}
            </div>
          </div>
        )}
      </div>

      {/* Editor Container */}
      <div className="relative flex-1 h-full">

        {/* Screen texture: faint scanlines and darker edges. It sits BEHIND
            the text, so the code itself stays perfectly crisp. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `repeating-linear-gradient(0deg, transparent 0 2px, rgba(0,0,0,0.18) 2px 3px),
              radial-gradient(ellipse at 50% 40%, transparent 60%, rgba(0,0,0,0.4) 100%)`,
          }}
        />

        {/* Background Layer (Active Line Highlight) */}
        <div className="absolute inset-0 pt-4 pb-4 pointer-events-none overflow-hidden">
          {hasActive && (
            <div
              className="w-full"
              style={{
                height: `${LINE_HEIGHT}px`,
                // Moves in step with the gutter tag (no transition), so the
                // arrow always points exactly at this band.
                transform: `translateY(${activeLine! * LINE_HEIGHT - scrollTop}px)`,
                background: 'linear-gradient(90deg, rgba(251,191,36,0.24), rgba(251,191,36,0.09) 40%, rgba(251,191,36,0.03))',
                boxShadow: 'inset 0 1px 0 rgba(251,191,36,0.4), inset 0 -1px 0 rgba(251,191,36,0.4), 0 0 18px rgba(251,191,36,0.10)',
              }}
            />
          )}
        </div>

        {/* Highlight Backdrop (lines never wrap, so they stay aligned with the numbers). */}
        <div
          ref={backdropRef}
          className="absolute inset-0 p-4 font-mono text-sm leading-5.25 whitespace-pre pointer-events-none text-gray-300 overflow-hidden"
          style={{ tabSize: 8 }}
          dangerouslySetInnerHTML={{ __html: highlighted }}
        ></div>

        {/* Real Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => !readOnly && onChange(e.target.value)}
          onScroll={handleScroll}
          spellCheck={false}
          readOnly={readOnly}
          wrap="off"
          className={`retro-scroll absolute inset-0 w-full h-full p-4 font-mono text-sm leading-5.25 bg-transparent text-gray-300 resize-none outline-none whitespace-pre ${readOnly ? 'cursor-not-allowed opacity-80' : ''}`}
          style={{ color: 'transparent', caretColor: '#fbbf24', tabSize: 8 }}
        />
      </div>
    </div>
  );
};

// Memoised: while the CPU spins on one line nothing here needs to change.
export const CodeEditor = React.memo(CodeEditorBase);
