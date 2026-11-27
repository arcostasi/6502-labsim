
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Switch } from '../ui/Switch';
import { TiaState } from '../../types';
import { Computer } from '../../services/computer';
import { CrtRenderer, DEFAULT_CRT_OPTIONS, CrtBackend } from '../../services/crtRenderer';

interface TiaBreakoutProps {
  tia: TiaState;
  computerRef?: React.MutableRefObject<Computer>; // Direct access to Computer for high-performance rendering
  onToggleFormat: () => void;
  onToggleColor: () => void;
  onToggleDiff0: () => void;
  onToggleDiff1: () => void;
  onToggleScanlineLimit: () => void;
  onReset: (pressed: boolean) => void;
  onSelect: (pressed: boolean) => void;
  onPower: () => void;
  isPowered: boolean;
  onJoystick?: (player: 0 | 1, direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'FIRE', pressed: boolean) => void;
  onToggleAudio?: () => void;
  audioEnabled?: boolean;
}

// TV System resolutions
// NTSC: 262 total scanlines, ~37 VBLANK, 192 visible, ~33 overscan
// PAL:  312 total scanlines, ~48 VBLANK, 228 visible, ~36 overscan
// TIA framebuffer is ALWAYS 160x192 - the TIA handles VBLANK internally
const TV_SYSTEMS = {
  NTSC: {
    totalScanlines: 262,
    visibleHeight: 192, // Standard NTSC visible area (matches TIA_HEIGHT)
    bufferWidth: 160,   // TIA ALWAYS generates exactly 160 horizontal pixels
    bufferHeight: 192   // TIA framebuffer height
  },
  PAL: {
    totalScanlines: 312,
    visibleHeight: 192, // Same buffer size - TIA clips to 192
    bufferWidth: 160,   // TIA ALWAYS generates exactly 160 horizontal pixels
    bufferHeight: 192   // TIA framebuffer height
  }
};

// TIA constants - nominal visible geometry used only for the 4:3 CSS viewport.
// The actual raster width comes from the TIA at render time; the height is a
// fixed TV-standard visible window so the picture stays vertically locked.
const TIA_HEIGHT = 192;

// Scanlines shown by the display window, per TV standard. Fixed on purpose:
// frames longer than this are cropped and shorter ones padded, so the picture
// never zooms or shifts when a game varies its line count between kernels.
const NTSC_PRESENT_LINES = 192;
const PAL_PRESENT_LINES = 242;

// First raster row shown. The TIA raster is indexed by absolute scanline since
// VSYNC (blanked lines keep their slot), so the window skips the VSYNC +
// vertical-blank region: NTSC 3 + 37 lines, PAL 3 + 45.
const NTSC_CROP_TOP = 40;
const PAL_CROP_TOP = 48;

// Scale multipliers for display
const SCALE_OPTIONS = [1, 2, 3, 4] as const;
type ScaleOption = typeof SCALE_OPTIONS[number];

// Scanline effect intensity (0 = off, 1 = subtle, 2 = medium, 3 = strong)
const SCANLINE_OPTIONS = [0, 1, 2, 3] as const;
type ScanlineOption = typeof SCANLINE_OPTIONS[number];

export const TiaBreakout: React.FC<TiaBreakoutProps> = ({
  tia,
  computerRef,
  onToggleFormat,
  onToggleColor,
  onToggleDiff0,
  onToggleDiff1,
  onToggleScanlineLimit,
  onReset,
  onSelect,
  onPower,
  isPowered,
  onJoystick,
  onToggleAudio,
  audioEnabled = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Track scanline for display (updated independently)
  const [displayScanline, setDisplayScanline] = useState(0);

  // Get TV system parameters
  const tvSystem = TV_SYSTEMS[tia.config.format];
  const { totalScanlines } = tvSystem;

  // Display scale (2x default for good visibility)
  const [scale, setScale] = useState<ScaleOption>(2);

  // Scanline effect intensity
  const [scanlineIntensity, setScanlineIntensity] = useState<ScanlineOption>(1);

  // Requested on-screen height in CSS pixels. The renderer owns the final
  // geometry: it locks the backing buffer to an integer number of physical rows
  // per scanline and derives the 4:3 width from it. Aspect correction and pixel
  // scaling live in the renderer, never in the raster.
  const displayHeight = TIA_HEIGHT * scale;

  // Expose the requested size to the independent render loop via a ref.
  const displayHeightRef = useRef(displayHeight);
  useEffect(() => {
    displayHeightRef.current = displayHeight;
  }, [displayHeight]);

  const [resetPressed, setResetPressed] = useState(false);
  const [selectPressed, setSelectPressed] = useState(false);

  // Cycle through scale options
  const cycleScale = () => {
    const currentIndex = SCALE_OPTIONS.indexOf(scale);
    const nextIndex = (currentIndex + 1) % SCALE_OPTIONS.length;
    setScale(SCALE_OPTIONS[nextIndex]);
  };

  // Cycle through scanline intensity options
  const cycleScanlines = () => {
    const currentIndex = SCANLINE_OPTIONS.indexOf(scanlineIntensity);
    const nextIndex = (currentIndex + 1) % SCANLINE_OPTIONS.length;
    setScanlineIntensity(SCANLINE_OPTIONS[nextIndex]);
  };

  // Get scanline label
  const getScanlineLabel = () => {
    switch (scanlineIntensity) {
      case 0: return 'OFF';
      case 1: return 'LOW';
      case 2: return 'MED';
      case 3: return 'HIGH';
    }
  };

  // Keyboard controls for joystick
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (!onJoystick || !isPowered) return;

    // Prevent default for game keys
    const gameKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ'];
    if (gameKeys.includes(e.code)) {
      e.preventDefault();
    }

    // Player 0 controls (Arrow keys + Space)
    switch (e.code) {
      case 'ArrowUp': onJoystick(0, 'UP', true); break;
      case 'ArrowDown': onJoystick(0, 'DOWN', true); break;
      case 'ArrowLeft': onJoystick(0, 'LEFT', true); break;
      case 'ArrowRight': onJoystick(0, 'RIGHT', true); break;
      case 'Space': onJoystick(0, 'FIRE', true); break;
      // Player 1 controls (WASD + Z)
      case 'KeyW': onJoystick(1, 'UP', true); break;
      case 'KeyS': onJoystick(1, 'DOWN', true); break;
      case 'KeyA': onJoystick(1, 'LEFT', true); break;
      case 'KeyD': onJoystick(1, 'RIGHT', true); break;
      case 'KeyZ': onJoystick(1, 'FIRE', true); break;
      // Console controls
      case 'F1': onSelect(true); break;
      case 'F2': onReset(true); break;
    }
  }, [onJoystick, isPowered, onSelect, onReset]);

  const handleKeyUp = useCallback((e: KeyboardEvent) => {
    if (!onJoystick) return;

    switch (e.code) {
      case 'ArrowUp': onJoystick(0, 'UP', false); break;
      case 'ArrowDown': onJoystick(0, 'DOWN', false); break;
      case 'ArrowLeft': onJoystick(0, 'LEFT', false); break;
      case 'ArrowRight': onJoystick(0, 'RIGHT', false); break;
      case 'Space': onJoystick(0, 'FIRE', false); break;
      case 'KeyW': onJoystick(1, 'UP', false); break;
      case 'KeyS': onJoystick(1, 'DOWN', false); break;
      case 'KeyA': onJoystick(1, 'LEFT', false); break;
      case 'KeyD': onJoystick(1, 'RIGHT', false); break;
      case 'KeyZ': onJoystick(1, 'FIRE', false); break;
      case 'F1': onSelect(false); break;
      case 'F2': onReset(false); break;
    }
  }, [onJoystick, onSelect, onReset]);

  // Add keyboard listeners when focused
  useEffect(() => {
    if (isPowered) {
      globalThis.addEventListener('keydown', handleKeyDown);
      globalThis.addEventListener('keyup', handleKeyUp);
      return () => {
        globalThis.removeEventListener('keydown', handleKeyDown);
        globalThis.removeEventListener('keyup', handleKeyUp);
      };
    }
  }, [isPowered, handleKeyDown, handleKeyUp]);

  // Store refs to avoid useEffect dependency issues
  const computerRefStable = useRef(computerRef);
  const tiaRef = useRef(tia);

  // Update refs when props change (without triggering useEffect restart)
  useEffect(() => {
    computerRefStable.current = computerRef;
    tiaRef.current = tia;
  });

  // Effect option refs (read inside the independent render loop without
  // restarting it). Scanline intensity 0..3 maps to a beam-profile strength.
  const scanlineRef = useRef(scanlineIntensity);
  useEffect(() => { scanlineRef.current = scanlineIntensity; }, [scanlineIntensity]);

  // Detected renderer backend (webgl2 / canvas2d) shown in the status bar.
  const [backend, setBackend] = useState<CrtBackend>('canvas2d');

  // Grayscale palette cache for the COLOR/BW switch (BW derives luma per code).
  const grayPaletteRef = useRef<Uint32Array>(new Uint32Array(128));

  // Independent CRT render loop, fully decoupled from emulation timing.
  // The renderer consumes the TIA RAW raster (color codes) + palette LUT and
  // owns ALL presentation: palette lookup, beam/scanline profile, phosphor,
  // composite, aspect and DPR scaling. The canvas backing buffer is sized by
  // devicePixelRatio; the logical 4:3 viewport is set in CSS.
  useEffect(() => {
    if (!canvasRef.current) return;
    const renderer = new CrtRenderer(canvasRef.current);
    setBackend(renderer.backend);

    let animationId: number;
    let running = true;
    let last = performance.now();

    const renderFrame = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      const compRef = computerRefStable.current;
      const comp = compRef?.current;
      if (comp) {
        const raw = comp.getTiaRawFrameBuffer();
        const w = comp.getTiaFrameWidth();
        const config = comp.getTiaConfig();

        // The frame is double-buffered by the TIA, so reads are whole and
        // tear-free. The display window is a FIXED number of scanlines,
        // independent of how many lines the current frame produced. Frames that
        // run longer are cropped, shorter ones are padded with black — so the
        // picture never zooms or shifts when a game switches kernel (which is
        // what Pitfall! does while jumping).
        const presentLines = config?.format === 'PAL' ? PAL_PRESENT_LINES : NTSC_PRESENT_LINES;
        const activeStart = comp.getTiaActiveStartLine();

        // Lock the canvas to an integer number of physical rows per scanline so
        // the beam/scanline pattern cannot beat against the pixel grid (that
        // beat made horizontal bands thicken and thin as the action moved).
        const dpr = Math.min(globalThis.devicePixelRatio || 1, 3);
        renderer.fitTo(displayHeightRef.current, dpr, presentLines);

        // BW switch: present a luma-derived palette without touching the core.
        let palette = comp.getTiaPalette();
        if (config?.colorMode === 'BW') {
          const gray = grayPaletteRef.current;
          for (let i = 0; i < 128; i++) {
            const rgb = palette[i];
            const lum = (((rgb >> 16) & 0xFF) * 77 + ((rgb >> 8) & 0xFF) * 150 + (rgb & 0xFF) * 29) >> 8;
            gray[i] = (lum << 16) | (lum << 8) | lum;
          }
          palette = gray;
        }

        const intensity = scanlineRef.current; // 0..3
        renderer.render(raw, w, presentLines, palette, {
          ...DEFAULT_CRT_OPTIONS,
          scanline: intensity === 0 ? 0 : 0.18 + intensity * 0.12,
          showRaw: false,
          // Anchor the window to where active video actually begins. Games do not
          // always emit the same vertical-blank length (Pitfall! drops one line
          // while jumping on the surface), and a hardcoded offset would clip the
          // first picture line whenever that happens.
          cropTop: activeStart > 0
            ? activeStart
            : (config?.format === 'PAL' ? PAL_CROP_TOP : NTSC_CROP_TOP),
        }, dt);
      }

      animationId = requestAnimationFrame(renderFrame);
    };

    animationId = requestAnimationFrame(renderFrame);
    return () => {
      running = false;
      cancelAnimationFrame(animationId);
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Loop runs independently; size/options are read via refs.

  // Separate effect for scanline display update (low frequency)
  useEffect(() => {
    if (!isPowered) return;

    const intervalId = setInterval(() => {
      const compRef = computerRef?.current;
      if (compRef) {
        const lightState = compRef.getTiaLightweightState();
        setDisplayScanline(lightState.scanline);
      }
    }, 200); // Update every 200ms

    return () => clearInterval(intervalId);
  }, [isPowered, computerRef]);

  return (
    <div
      ref={containerRef}
      className={`visualizer-panel relative bg-[#1a1510] p-6 rounded-xl shadow-2xl border-4 flex flex-col items-center cursor-default outline-none transition-colors min-w-90 ${isPowered ? 'border-yellow-600' : 'border-[#3e2723]'}`}
    >
      {/* Woodgrain Texture Effect */}
      <div className="absolute inset-0 opacity-10 pointer-events-none rounded-lg" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg width='100' height='100' viewBox='0 0 100 100' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.5'/%3E%3C/svg%3E")` }}></div>

      <div className="absolute top-2 left-3 text-[10px] font-bold text-[#8d6e63] tracking-widest uppercase z-10">VIDEO SYSTEM</div>
      <div className="absolute top-2 right-3 text-[10px] font-bold text-[#8d6e63] tracking-widest uppercase z-10">TIA 1A</div>

      {/* CRT Screen. The canvas backing buffer + CSS size are managed by the
          CrtRenderer (DPR-aware). Scanlines/phosphor/composite are done in the
          renderer (WebGL2) in source-line space — NOT via CSS overlays. */}
      <div className="relative bg-black rounded-lg border-4 border-[#111] shadow-[inset_0_0_20px_rgba(0,0,0,1)] overflow-hidden mt-4">
        <canvas ref={canvasRef} className="bg-black block" />

        {/* Bezel glow only (cosmetic vignette, independent of the raster). */}
        <div
          className="absolute inset-0 pointer-events-none rounded"
          style={{
            boxShadow: 'inset 0 0 60px rgba(0,0,0,0.5), inset 0 0 10px rgba(0,0,0,0.3)',
            background: 'radial-gradient(ellipse at center, transparent 60%, rgba(0,0,0,0.3) 100%)'
          }}
        />
      </div>

      {/* Control Panel */}
      <div className="w-full bg-[#111] mt-6 p-3 rounded border-t border-[#333] flex justify-between items-center z-10 relative">
        <div className="flex gap-4">
          <Switch label="POWER" active={isPowered} onClick={onPower} />
          <Switch label="COLOR" active={tia.config.colorMode === 'COLOR'} onClick={onToggleColor} />
        </div>

        <div className="flex gap-4">
          <Switch label="L DIFF" active={tia.config.difficulty0 === 'A'} onClick={onToggleDiff0} />
          <Switch label="R DIFF" active={tia.config.difficulty1 === 'A'} onClick={onToggleDiff1} />
        </div>

        <div className="flex gap-4">
          <Switch
            label="SELECT"
            active={selectPressed}
            onClick={() => { }}
            type="momentary"
            onMouseDown={() => { setSelectPressed(true); onSelect(true); }}
            onMouseUp={() => { setSelectPressed(false); onSelect(false); }}
          />
          <Switch
            label="RESET"
            active={resetPressed}
            onClick={() => { }}
            type="momentary"
            onMouseDown={() => { setResetPressed(true); onReset(true); }}
            onMouseUp={() => { setResetPressed(false); onReset(false); }}
          />
        </div>
      </div>

      <div className="mt-2 flex gap-2 text-[9px] text-[#555] font-mono whitespace-nowrap">
        <span>
          SYNC: <button type="button" className={`cursor-pointer hover:text-white ${tia.config.scanlineLimit ? 'text-green-500' : 'text-red-500'}`} onClick={onToggleScanlineLimit}>
            {tia.config.scanlineLimit ? 'ON' : 'OFF'}
          </button>
        </span>
        <span>
          AUDIO: <button type="button" className={`cursor-pointer hover:text-white ${audioEnabled ? 'text-green-500' : 'text-red-500'}`} onClick={onToggleAudio}>
            {audioEnabled ? 'ON' : 'OFF'}
          </button>
        </span>
        <span>FMT: <button type="button" className="text-[#888] cursor-pointer hover:text-white" onClick={onToggleFormat}>{tia.config.format}</button></span>
        <span>SCALE: <button type="button" className="text-cyan-500 cursor-pointer hover:text-white" onClick={cycleScale}>{scale}x</button></span>
        <span>SCAN: <button type="button" className={`cursor-pointer hover:text-white ${scanlineIntensity > 0 ? 'text-green-500' : 'text-red-500'}`} onClick={cycleScanlines}>{getScanlineLabel()}</button></span>
        <span>GPU: <span className={backend === 'webgl2' ? 'text-green-500' : 'text-yellow-500'}>{backend === 'webgl2' ? 'WEBGL2' : 'CANVAS2D'}</span></span>
        <span className="whitespace-nowrap">LINE: <span className="tabular-nums inline-block w-17.5">{String(displayScanline).padStart(3, ' ')}/{String(totalScanlines).padStart(3, ' ')}</span></span>
      </div>

      {/* Keyboard controls hint */}
      {isPowered && (
        <div className="mt-2 text-[8px] text-yellow-600 font-mono text-center">
          P1: ←↑↓→ + SPACE | P2: WASD + Z | F1: SELECT | F2: RESET
        </div>
      )}
    </div>
  );
};
