
import React, { useRef, useEffect, useState, useMemo } from 'react';
import { ArrowRight } from 'lucide-react';

interface CodeEditorProps {
  value: string;
  onChange: (val: string) => void;
  activeLine?: number;
  readOnly?: boolean;
}

const LINE_HEIGHT = 21; // px, matches leading-5.25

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

function highlight(text: string): string {
  return text.split('\n').map(highlightLine).join('\n');
}

export const CodeEditor: React.FC<CodeEditorProps> = ({ value, onChange, activeLine, readOnly }) => {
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
  const highlighted = useMemo(() => highlight(value) + '<br/>', [value]);
  const lineCount = useMemo(() => value.split('\n').length, [value]);
  const lineNumbers = useMemo(
    () => Array.from({ length: lineCount }, (_, i) => (
      <div key={i} className="h-5.25 pr-2 flex items-center justify-end">{i + 1}</div>
    )),
    [lineCount],
  );

  const hasActive = activeLine !== undefined && activeLine !== -1;

  // Auto-scroll to keep the active line centred.
  useEffect(() => {
    if (hasActive && textareaRef.current) {
      const scrollPos = (activeLine! * LINE_HEIGHT) - (textareaRef.current.clientHeight / 2) + (LINE_HEIGHT / 2);
      textareaRef.current.scrollTo({ top: scrollPos, behavior: 'smooth' });
    }
  }, [activeLine, hasActive]);

  return (
    <div className="relative w-full h-full flex bg-[#1e1e1e] overflow-hidden font-mono">
      {/* Line Numbers & Execution Indicator */}
      <div className="relative w-12 shrink-0 bg-[#252526] text-neutral-500 text-xs text-right border-r border-neutral-700 pt-4 pb-4 select-none overflow-hidden">
        <div style={{ transform: `translateY(-${scrollTop}px)` }}>
          {lineNumbers}
        </div>
        {hasActive && (
          <div
            className="absolute left-0 right-0 h-5.25 pr-2 flex items-center justify-end text-yellow-400 font-bold bg-[#252526]"
            style={{ top: 16 + activeLine! * LINE_HEIGHT - scrollTop }}
          >
            <ArrowRight size={10} className="absolute left-1 text-yellow-500" />
            {activeLine! + 1}
          </div>
        )}
      </div>

      {/* Editor Container */}
      <div className="relative flex-1 h-full">

        {/* Background Layer (Active Line Highlight) */}
        <div className="absolute inset-0 pt-4 pb-4 pointer-events-none overflow-hidden">
          {hasActive && (
            <div
              className="w-full bg-[#252526] border-l-2 border-yellow-500/50"
              style={{
                height: `${LINE_HEIGHT}px`,
                transform: `translateY(${activeLine! * LINE_HEIGHT - scrollTop}px)`,
                transition: 'transform 0.05s linear'
              }}
            />
          )}
        </div>

        {/* Highlight Backdrop (lines never wrap, so they stay aligned with the numbers) */}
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
          className={`absolute inset-0 w-full h-full p-4 font-mono text-sm leading-5.25 bg-transparent text-gray-300 resize-none outline-none caret-white whitespace-pre ${readOnly ? 'cursor-not-allowed opacity-80' : ''}`}
          style={{ color: 'transparent', caretColor: 'white', tabSize: 8 }}
        />
      </div>
    </div>
  );
};
