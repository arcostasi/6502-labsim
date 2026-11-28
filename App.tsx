
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { generateAssemblyCode } from './services/geminiService';
import { LcdDisplay } from './components/LcdDisplay';
import { CodeEditor, type WhitespaceMarks } from './components/CodeEditor';
import { CpuBreakout, ViaBreakout, RomBreakout, TiaBreakout, ClockBreakout, AciaBreakout, TiaAudioKeyboard, Crtc6845Board } from './components/Visualizers';
import { useComputer, usePanZoom } from './hooks';
import { LabLogo, Bot, Bug, ZoomIn, ZoomOut, Maximize, Fullscreen, Move, GripVertical, FileCode, FilePlus, FlaskConical, Play, Pause, StepForward, RotateCcw, Trash2, Loader2, Clock, Terminal, Send, HardDrive, SpaceMark, TabMark } from './components/ui/Icons';
import { NeonRule, RetroButton, IconButton, RetroSelect, StatusLed, TileLabel, BitLeds, toneColor, SHELL, SHELL_GLOW } from './components/ui/Retro';
import { TestRunner } from './components/TestRunner';
import { EXAMPLE_GROUPS, BLANK_EXAMPLE_ID } from './examples';
import { boardGridStyle } from './components/ui/boardGrid';
import { ClockSpeed } from './types';

const EDITOR_MIN_WIDTH = 350;
const EDITOR_MAX_WIDTH = 800;
const EDITOR_STORAGE_KEY = '6502-editor-width';
const WHITESPACE_STORAGE_KEY = '6502-editor-whitespace';

// Bus monitor tiles in the board's top bar.
const BUS_TILE = 'flex h-11 flex-col justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-black/40 px-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]';
const BUS_VALUE = 'text-[14px] font-semibold leading-none tabular-nums tracking-[0.04em]';

const App: React.FC = () => {
  const {
    state,
    isRunning,
    clockSpeed,
    error,
    loadedRomName,
    romHasSource,
    sourceCode,
    lineMapping,
    selectedExampleId,
    examples,
    computerRef,
    setSourceCode,
    setClockSpeed,
    handleReset,
    handleRun,
    handleStep,
    handleLoadRom,
    handleEjectRom,
    toggleTiaFormat,
    toggleTiaScanlineLimit,
    toggleTiaAudio,
    handleConsoleInput,
    handleJoystick,
    loadExample,
    sendSerialChar,
    clearAciaTxBuffer,
    audioEnabled,
    breakpoints,
    toggleBreakpoint,
    setViaCA1,
    triggerNmi,
  } = useComputer();

  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  // The board (all panels): the view is fitted to it on load and by the reset button.
  const [boardEl, setBoardEl] = useState<HTMLDivElement | null>(null);

  const {
    view,
    isDragging,
    handleWheel,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    resetView,
    zoomIn,
    zoomOut,
  } = usePanZoom(undefined, viewportEl, boardEl);

  // Board grid (ProtoSim style): needs the viewport size, since the layer is
  // scaled around the viewport's centre.
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!viewportEl) return;
    const ro = new ResizeObserver(([entry]) => {
      setViewportSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    ro.observe(viewportEl);
    return () => ro.disconnect();
  }, [viewportEl]);
  const gridStyle = useMemo(
    () => boardGridStyle(view, viewportSize.width, viewportSize.height),
    [view, viewportSize],
  );

  // Fit the whole board once it has been laid out (panel sizes settle after
  // the first render). The flag is set inside the timer so StrictMode's
  // double-run effect cannot skip the fit.
  const initialFitDone = useRef(false);
  useEffect(() => {
    if (!viewportEl || !boardEl || initialFitDone.current) return;
    const id = setTimeout(() => {
      initialFitDone.current = true;
      resetView();
    }, 150);
    return () => clearTimeout(id);
  }, [viewportEl, boardEl, resetView]);

  // Full screen for the whole lab. The state follows the browser, so leaving
  // with Esc is reflected too; after any change the board is fitted again.
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
      setTimeout(resetView, 120);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [resetView]);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }, []);

  const [aiPrompt, setAiPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [showTestRunner, setShowTestRunner] = useState(false);

  // Editor whitespace markers (spaces / tabs), remembered across sessions.
  const [whitespace, setWhitespace] = useState<WhitespaceMarks>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(WHITESPACE_STORAGE_KEY) ?? 'null');
      if (saved && typeof saved === 'object') return { spaces: saved.spaces === true, tabs: saved.tabs === true };
    } catch { /* storage unavailable or corrupt: use the defaults */ }
    return { spaces: true, tabs: true };
  });
  useEffect(() => {
    try { localStorage.setItem(WHITESPACE_STORAGE_KEY, JSON.stringify(whitespace)); } catch { /* not persisted */ }
  }, [whitespace]);
  const toggleWhitespace = useCallback((key: keyof WhitespaceMarks) => {
    setWhitespace((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  // Splitter state
  const [editorWidth, setEditorWidth] = useState(() => {
    const saved = localStorage.getItem(EDITOR_STORAGE_KEY);
    return saved ? Math.min(Math.max(Number(saved), EDITOR_MIN_WIDTH), EDITOR_MAX_WIDTH) : 450;
  });
  const isResizing = useRef(false);
  // Keep a ref so the splitter mouseup handler can save without re-registering listeners
  const editorWidthRef = useRef(editorWidth);
  useEffect(() => { editorWidthRef.current = editorWidth; }, [editorWidth]);

  const handleSplitterMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  // Stable effect: no dependency on editorWidth, reads via ref to avoid
  // tearing down/re-attaching document listeners on every drag pixel.
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      const newWidth = Math.min(Math.max(e.clientX, EDITOR_MIN_WIDTH), EDITOR_MAX_WIDTH);
      setEditorWidth(newWidth);
    };

    const handleMouseUp = () => {
      if (isResizing.current) {
        isResizing.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        localStorage.setItem(EDITOR_STORAGE_KEY, String(editorWidthRef.current));
      }
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  useEffect(() => {
    if (!viewportEl) return;

    // The hook now accepts native events directly — no casting needed.
    viewportEl.addEventListener('wheel', handleWheel, { passive: true });
    viewportEl.addEventListener('mousedown', handleMouseDown);
    viewportEl.addEventListener('mousemove', handleMouseMove);
    viewportEl.addEventListener('mouseup', handleMouseUp);
    viewportEl.addEventListener('mouseleave', handleMouseUp);

    return () => {
      viewportEl.removeEventListener('wheel', handleWheel);
      viewportEl.removeEventListener('mousedown', handleMouseDown);
      viewportEl.removeEventListener('mousemove', handleMouseMove);
      viewportEl.removeEventListener('mouseup', handleMouseUp);
      viewportEl.removeEventListener('mouseleave', handleMouseUp);
    };
  }, [viewportEl, handleWheel, handleMouseDown, handleMouseMove, handleMouseUp]);

  const handleAi = async () => {
    if (!aiPrompt) return;
    setIsGenerating(true);
    const code = await generateAssemblyCode(aiPrompt);
    setSourceCode(code);
    setIsGenerating(false);
  };

  const sourceLines = useMemo(() => sourceCode.split('\n').length, [sourceCode]);
  const selectedExample = examples.find((ex) => ex.id === selectedExampleId);

  // BLANK: start a new program from blank.asm, asking first if the code in
  // the editor has been changed (it would be replaced).
  const newBlankProgram = () => {
    const edited = !loadedRomName && !!selectedExample?.code && sourceCode !== selectedExample.code;
    if (edited && !window.confirm('Replace the code in the editor with a blank program?')) return;
    loadExample(BLANK_EXAMPLE_ID);
  };

  // Stable handlers for the memoised TIA panel (inline lambdas would make it
  // re-render on every state sync).
  const colorMode = state?.tia.config.colorMode;
  const difficulty0 = state?.tia.config.difficulty0;
  const difficulty1 = state?.tia.config.difficulty1;
  const onToggleColor = useCallback(() => handleConsoleInput('COLOR', colorMode !== 'COLOR'), [handleConsoleInput, colorMode]);
  const onToggleDiff0 = useCallback(() => handleConsoleInput('DIFF0', difficulty0 !== 'A'), [handleConsoleInput, difficulty0]);
  const onToggleDiff1 = useCallback(() => handleConsoleInput('DIFF1', difficulty1 !== 'A'), [handleConsoleInput, difficulty1]);
  const onConsoleReset = useCallback((p: boolean) => handleConsoleInput('RESET', p), [handleConsoleInput]);
  const onConsoleSelect = useCallback((p: boolean) => handleConsoleInput('SELECT', p), [handleConsoleInput]);

  let activeLine = -1;
  // A cartridge loaded from a .bin has an empty line map; one built from
  // source shows its executing line like any program.
  if (state && lineMapping[state.cpu.pc] !== undefined) {
    activeLine = lineMapping[state.cpu.pc];
  }

  if (!state) {
    return (
      <div className="flex h-screen items-center justify-center gap-3 font-mono text-[12px] font-semibold uppercase tracking-[0.2em] text-neutral-400" style={{ background: SHELL.base }}>
        <Loader2 size={16} className="animate-spin text-cyan-300" />
        Initializing system…
      </div>
    );
  }

  const busy = isRunning || !!loadedRomName;

  return (
    <div className="flex h-screen flex-col overflow-hidden text-neutral-200" style={{ background: SHELL.base }}>
      <NeonRule />

      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">

      {/* Editor & Controls (Left) */}
      <div
        className="z-30 flex w-full shrink-0 flex-col border-r border-white/[0.06] font-mono shadow-[8px_0_30px_rgba(0,0,0,0.35)]"
        style={{ width: editorWidth, background: SHELL.panel, backgroundImage: SHELL_GLOW }}
      >

        {/* Header */}
        <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] px-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/30 bg-linear-to-b from-cyan-400/20 to-cyan-400/5 text-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.18),inset_0_1px_0_rgba(255,255,255,0.12)]">
              <LabLogo size={26} title="6502 Laboratory" />
            </div>
            <div className="flex min-w-0 flex-col gap-1 leading-none">
              <h1 className="truncate bg-linear-to-r from-cyan-200 via-indigo-200 to-fuchsia-300 bg-clip-text text-[15px] font-bold uppercase tracking-[0.08em] text-transparent">
                6502 Laboratory
              </h1>
              <span className="truncate text-[9px] font-medium uppercase tracking-[0.22em] text-neutral-500">Simulator · cycle-exact core</span>
            </div>
          </div>
          <RetroButton tone="magenta" size="sm" onClick={() => setShowTestRunner(true)} title="Open Test Runner">
            <FlaskConical size={14} />
            Test Runner
          </RetroButton>
        </div>

        {/* Program selector */}
        <div className="border-b border-white/[0.06] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <RetroSelect
              tone="neutral"
              icon={<FileCode size={14} />}
              wrapperClassName="flex-1"
              value={selectedExampleId}
              onChange={(e) => loadExample(e.target.value)}
              disabled={isRunning}
              aria-label="Example program"
            >
              {EXAMPLE_GROUPS.map((group) => {
                const items = examples.filter((ex) => ex.group === group);
                return items.length > 0 && (
                  <optgroup key={group} label={group}>
                    {items.map((ex) => (
                      <option key={ex.id} value={ex.id} title={ex.description}>
                        {ex.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </RetroSelect>
            <RetroButton tone="cyan" size="sm" onClick={newBlankProgram} disabled={isRunning} title="New program from blank.asm">
              <FilePlus size={13} />
              Blank
            </RetroButton>
            {loadedRomName && (
              <IconButton tone="red" active onClick={handleEjectRom} title="Eject ROM cartridge" aria-label="Eject ROM cartridge">
                <Trash2 size={15} />
              </IconButton>
            )}
          </div>
          {selectedExample && (
            <p className="mt-2 text-[11px] leading-snug text-neutral-400">
              <span className="font-semibold text-cyan-300/90">{selectedExample.group}</span>
              <span className="text-neutral-600"> · </span>
              {selectedExample.description}
            </p>
          )}
        </div>

        {/* Execution Controls */}
        <div className="flex items-center gap-2 border-b border-white/[0.06] bg-black/20 px-4 py-2.5">
          <RetroButton tone={isRunning ? 'red' : 'green'} size="sm" onClick={handleRun} title={isRunning ? 'Halt' : 'Run'} className="min-w-[70px]">
            {isRunning ? <Pause size={13} /> : <Play size={13} />}
            {isRunning ? 'Halt' : 'Run'}
          </RetroButton>
          <RetroButton tone="blue" size="sm" onClick={handleStep} disabled={isRunning} title="Step one instruction">
            <StepForward size={13} />
            Step
          </RetroButton>
          <RetroButton size="sm" onClick={handleReset} title="Reset">
            <RotateCcw size={13} />
            Rst
          </RetroButton>

          <div className="mx-0.5 h-6 w-px bg-white/10" />

          <RetroSelect
            tone="amber"
            icon={<Clock size={14} />}
            wrapperClassName="flex-1"
            className="font-semibold"
            value={clockSpeed}
            onChange={(e) => setClockSpeed(Number(e.target.value) as ClockSpeed)}
            aria-label="Clock speed"
          >
            <option value={ClockSpeed.MANUAL}>MANUAL (Step)</option>
            <option value={ClockSpeed.SLOW}>1 Hz (Slow)</option>
            <option value={ClockSpeed.MEDIUM}>10 Hz (Medium)</option>
            <option value={ClockSpeed.FAST}>100 Hz (Fast)</option>
            <option value={ClockSpeed.ULTRA}>1 kHz (Ultra)</option>
            <option value={ClockSpeed.MHZ1}>1 MHz (Real-time)</option>
            <option value={ClockSpeed.ATARI_2600}>1.19 MHz (Atari 2600)</option>
          </RetroSelect>
        </div>

        {/* Editor tab strip */}
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-white/[0.06] px-4 text-[11px]" style={{ background: SHELL.base }}>
          <span className="flex min-w-0 items-center gap-2 rounded-t-md border-b-2 border-amber-400/80 py-2 text-neutral-200">
            <Terminal size={13} className="shrink-0 text-amber-300" />
            <span className="truncate font-medium">{loadedRomName ?? selectedExample?.file ?? `${selectedExampleId}.asm`}</span>
          </span>
          <span className="ml-auto shrink-0 tabular-nums text-neutral-500">{sourceLines.toLocaleString()} lines</span>
          {busy && (
            <span
              className="shrink-0 rounded-full border px-2 py-px text-[9px] font-semibold uppercase tracking-[0.16em]"
              style={{ color: toneColor('amber'), borderColor: toneColor('amber', 0.4), background: toneColor('amber', 0.1) }}
            >
              Read-only
            </span>
          )}
          {/* Whitespace markers: spaces and tabs only (line breaks are never shown) */}
          <div role="group" aria-label="Show whitespace" className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/[0.08] bg-black/30 p-0.5">
            <IconButton
              variant="ghost"
              size="xs"
              active={whitespace.spaces}
              aria-pressed={whitespace.spaces}
              onClick={() => toggleWhitespace('spaces')}
              title={whitespace.spaces ? 'Hide spaces' : 'Show spaces (·)'}
              aria-label="Show spaces"
            >
              <SpaceMark size={14} />
            </IconButton>
            <IconButton
              variant="ghost"
              size="xs"
              active={whitespace.tabs}
              aria-pressed={whitespace.tabs}
              onClick={() => toggleWhitespace('tabs')}
              title={whitespace.tabs ? 'Hide tabs' : 'Show tabs (→)'}
              aria-label="Show tabs"
            >
              <TabMark size={14} />
            </IconButton>
          </div>
        </div>

        {/* Code Editor */}
        <div className="relative flex flex-1 flex-col overflow-hidden">
          {error && (
            <div className="absolute left-16 right-3 top-3 z-20 flex items-start gap-2 rounded-lg border border-red-400/40 bg-[#1a0d10]/90 p-2.5 text-[12px] text-red-100 shadow-[0_8px_24px_rgba(0,0,0,0.5),0_0_20px_rgba(248,113,113,0.15)] backdrop-blur-md">
              <Bug size={14} className="mt-0.5 shrink-0 text-red-300" />
              <span className="whitespace-pre-wrap">{error}</span>
            </div>
          )}

          <CodeEditor
            value={sourceCode}
            onChange={setSourceCode}
            activeLine={activeLine}
            readOnly={busy}
            whitespace={whitespace}
            breakpoints={loadedRomName && !romHasSource ? undefined : breakpoints}
            onToggleBreakpoint={loadedRomName && !romHasSource ? undefined : toggleBreakpoint}
          />
          {loadedRomName && !romHasSource && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0b0d10]/85 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-2 rounded-xl border border-amber-300/25 bg-white/[0.03] px-8 py-6 text-center shadow-[0_10px_30px_rgba(0,0,0,0.5),0_0_30px_rgba(251,191,36,0.08)]">
                <HardDrive size={28} className="text-amber-300" />
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-neutral-400">Cartridge inserted</p>
                <p className="text-[14px] font-semibold text-amber-300">{loadedRomName}</p>
              </div>
            </div>
          )}
        </div>

        {/* AI Prompt */}
        <div className="shrink-0 border-t border-white/[0.06] p-3" style={{ background: SHELL.panel }}>
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/40 p-1 pl-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-[border-color,box-shadow] focus-within:border-fuchsia-400/50 focus-within:shadow-[0_0_0_3px_rgba(232,121,249,0.12)]">
            <Bot size={16} className="shrink-0 text-fuchsia-300" />
            <input
              type="text"
              placeholder="Describe a program to generate…"
              aria-label="Describe a program to generate"
              className="h-8 min-w-0 flex-1 bg-transparent text-[12px] text-neutral-100 placeholder:text-neutral-500 focus:outline-none"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAi()}
              disabled={isRunning}
            />
            <RetroButton tone="magenta" size="sm" onClick={handleAi} disabled={isGenerating || isRunning || !aiPrompt} title="Generate assembly">
              {isGenerating ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              Gen
            </RetroButton>
          </div>
        </div>
      </div>

      {/* Splitter */}
      <button
        type="button"
        aria-label="Resize editor panel"
        className="group z-40 hidden w-2 cursor-col-resize items-center justify-center border-x border-white/[0.05] transition-colors hover:bg-cyan-400/10 xl:flex"
        style={{ background: SHELL.base }}
        onMouseDown={handleSplitterMouseDown}
      >
        <GripVertical size={12} className="text-neutral-600 transition-colors group-hover:text-cyan-300" />
      </button>

      {/* Main PCB Visualizer (Right) */}
      <div className="relative flex flex-1 flex-col overflow-hidden" style={{ background: SHELL.base }}>

        {/* Top Info Bar: bus monitor */}
        <div className="z-20 flex h-16 shrink-0 items-center gap-3 border-b border-white/[0.06] px-4 font-mono shadow-[0_8px_24px_rgba(0,0,0,0.35)]" style={{ background: SHELL.panel }}>
          <div className={BUS_TILE}>
            <TileLabel tone={isRunning ? 'green' : 'red'}>Power</TileLabel>
            <span className="flex items-center gap-2">
              <StatusLed tone={isRunning ? 'green' : 'red'} on />
              <span className="text-[13px] font-semibold leading-none" style={{ color: toneColor(isRunning ? 'green' : 'red') }}>
                {isRunning ? 'RUN' : 'HALT'}
              </span>
            </span>
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            <div className={BUS_TILE}>
              <TileLabel tone="amber">Address bus</TileLabel>
              <span className="flex items-center gap-3">
                <BitLeds value={state.bus.address} bits={16} tone="amber" />
                <span className={BUS_VALUE} style={{ color: toneColor('amber'), textShadow: `0 0 8px ${toneColor('amber', 0.35)}` }}>
                  ${state.bus.address.toString(16).toUpperCase().padStart(4, '0')}
                </span>
              </span>
            </div>

            <div className={BUS_TILE}>
              <TileLabel tone="blue">Data bus</TileLabel>
              <span className="flex items-center gap-3">
                <BitLeds value={state.bus.data} bits={8} tone="blue" />
                <span className={BUS_VALUE} style={{ color: toneColor('blue'), textShadow: `0 0 8px ${toneColor('blue', 0.35)}` }}>
                  ${state.bus.data.toString(16).toUpperCase().padStart(2, '0')}
                </span>
              </span>
            </div>

            <div className={BUS_TILE}>
              <TileLabel tone={state.bus.rw ? 'green' : 'red'}>R/W</TileLabel>
              <span
                className="rounded-full border px-2 py-px text-center text-[10px] font-semibold tracking-[0.14em]"
                style={{
                  color: toneColor(state.bus.rw ? 'green' : 'red'),
                  borderColor: toneColor(state.bus.rw ? 'green' : 'red', 0.4),
                  background: toneColor(state.bus.rw ? 'green' : 'red', 0.1),
                }}
              >
                {state.bus.rw ? 'READ' : 'WRITE'}
              </span>
            </div>
          </div>

          {/* Full screen: one button and icon for both states, lit while active. */}
          <IconButton
            className="ml-auto"
            tone="cyan"
            active={isFullscreen}
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
            aria-pressed={isFullscreen}
          >
            <Fullscreen size={18} />
          </IconButton>
        </div>

        {/* Viewport (Interactive Area) */}
        <div
          ref={setViewportEl}
          className="relative flex-1 cursor-grab select-none overflow-hidden active:cursor-grabbing"
          style={{
            // The grid is drawn here in screen space (1 px sharp at any zoom)
            // and follows the board with the same easing as its transform.
            ...gridStyle,
            transition: isDragging.current ? 'none' : 'background-position 0.1s ease-out, background-size 0.1s ease-out',
          }}
        >

          {/* View Controls */}
          <div className="absolute bottom-4 right-4 z-50 flex flex-col gap-1 rounded-xl border border-white/10 bg-[#0f1216]/85 p-1 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-md">
            <IconButton variant="ghost" onClick={zoomIn} title="Zoom in" aria-label="Zoom in">
              <ZoomIn size={18} />
            </IconButton>
            <IconButton variant="ghost" onClick={zoomOut} title="Zoom out" aria-label="Zoom out">
              <ZoomOut size={18} />
            </IconButton>
            <div className="mx-1.5 my-0.5 h-px bg-white/10" />
            <IconButton variant="ghost" onClick={resetView} title="Fit board to view" aria-label="Fit board to view">
              <Maximize size={18} />
            </IconButton>
          </div>

          {/* Nav Hint */}
          <div className="pointer-events-none absolute bottom-4 left-4 z-40 flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-black/50 px-3 py-1 font-mono text-[10px] text-neutral-400 backdrop-blur-sm">
            <Move size={12} />
            <span>Drag to pan · Scroll to zoom</span>
          </div>

          {/* Transform Container */}
          <div
            data-pan-zoom-layer
            className="w-full h-full flex items-center justify-center origin-center"
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              transition: isDragging.current ? 'none' : 'transform 0.1s ease-out',
              // Only hint a compositor layer while dragging. A permanent
              // will-change makes the browser rasterise the board once and
              // then stretch that bitmap, so text and chips go blurry when
              // zoomed in; without it they are re-rendered sharp at each scale.
              willChange: isDragging.current ? 'transform' : 'auto',
              transformOrigin: 'center center',
            }}
          >
            {/* Content: sized to the board (it lives on a pan/zoom canvas) */}
            <div className="relative w-max mx-auto flex flex-col gap-16 z-10 p-20 mt-12">
              <div ref={setBoardEl} className="flex flex-row gap-10 justify-center items-start">

                {/* Main area: both video systems side by side, the smaller modules below */}
                <div className="flex flex-col gap-10 items-center">
                  <div className="flex flex-row gap-10 items-start">
                    <TiaBreakout
                      tia={state.tia}
                      computerRef={computerRef}
                      onToggleFormat={toggleTiaFormat}
                      onToggleColor={onToggleColor}
                      onToggleDiff0={onToggleDiff0}
                      onToggleDiff1={onToggleDiff1}
                      onToggleScanlineLimit={toggleTiaScanlineLimit}
                      onReset={onConsoleReset}
                      onSelect={onConsoleSelect}
                      onPower={handleRun}
                      isPowered={isRunning && !!loadedRomName}
                      onJoystick={handleJoystick}
                      onToggleAudio={toggleTiaAudio}
                      audioEnabled={audioEnabled}
                    />

                    <Crtc6845Board
                      computerRef={computerRef}
                      crtc={state?.crtc}
                    />
                  </div>

                  {/* Smaller modules: CPU | EEPROM/CART over Clock | VIA | ACIA */}
                  <div className="flex flex-row gap-10 items-start justify-center">
                    <CpuBreakout cpu={state.cpu} lastInstruction={state.lastInstruction} />

                    <div className="flex flex-col gap-10 items-center">
                      <RomBreakout
                        addressBus={state.bus.address}
                        onLoadRom={handleLoadRom}
                        loadedRomName={loadedRomName}
                      />

                      <ClockBreakout
                        isRunning={isRunning}
                        clockSpeed={clockSpeed}
                        cycles={state.cycles}
                      />
                    </div>

                    <ViaBreakout
                      portA={state.via.portA}
                      portB={state.via.portB}
                      ddrA={state.via.ddrA}
                      ddrB={state.via.ddrB}
                      t1={state.via.t1}
                      ifr={state.via.ifr}
                      ier={state.via.ier}
                      irq={state.via.irq}
                      onCA1={setViaCA1}
                      onNmi={triggerNmi}
                    />

                    <AciaBreakout
                      acia={state.acia}
                      onSendChar={sendSerialChar}
                      onClearTerminal={clearAciaTxBuffer}
                    />
                  </div>
                </div>

                {/* Right column: LCD & TIA Audio */}
                <div className="flex flex-col gap-10 items-center">
                  <div className="visualizer-panel bg-[#151515] p-6 rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.6)] border border-neutral-800 flex flex-col items-center cursor-default">
                    <LcdDisplay lines={state.lcd.lines} />
                    <div className="mt-4 text-neutral-600 text-[10px] font-mono tracking-widest uppercase">HD44780 LCD Output</div>
                  </div>

                  <TiaAudioKeyboard
                    computerRef={computerRef}
                    audioEnabled={audioEnabled}
                    onToggleAudio={toggleTiaAudio}
                  />
                </div>

              </div>
            </div>
          </div>
        </div>

        {/* Test Runner Panel */}
        {showTestRunner && (
          <div
            className="absolute inset-0 z-50 flex items-center justify-center bg-[#05070a]/80 p-8 backdrop-blur-sm"
          >
            <div
              className="w-full max-w-5xl h-[85vh] rounded-2xl overflow-hidden border border-white/10 shadow-[0_0_0_1px_#000,0_24px_70px_rgba(0,0,0,0.75),0_0_60px_rgba(139,92,246,0.14)]"
            >
              <TestRunner onClose={() => setShowTestRunner(false)} />
            </div>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};

export default App;
