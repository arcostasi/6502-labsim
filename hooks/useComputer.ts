
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Computer } from '../services/computer';
import { assemble, assembleCartridge } from '../services/assembler';
import { ComputerState, ClockSpeed } from '../types';
import { ALL_EXAMPLES, DEFAULT_EXAMPLE_ID, BLANK_EXAMPLE_ID, CodeExample } from '../examples';

export interface UseComputerReturn {
  state: ComputerState | null;
  isRunning: boolean;
  clockSpeed: ClockSpeed;
  error: string | null;
  loadedRomName: string | null;
  /** The inserted cartridge was built from the source in the editor. */
  romHasSource: boolean;
  sourceCode: string;
  lastAssembledCode: string;
  lineMapping: Record<number, number>;
  selectedExampleId: string;
  examples: CodeExample[];
  audioEnabled: boolean;

  // Direct access to Computer for high-performance TIA rendering
  computerRef: React.MutableRefObject<Computer>;

  // Actions
  setSourceCode: (code: string) => void;
  setClockSpeed: (speed: ClockSpeed) => void;
  handleReset: () => void;
  handleRun: () => void;
  handleStep: () => void;
  handleLoadRom: (data: Uint8Array, name: string, sourceLineMapping?: Record<number, number>) => void;
  handleEjectRom: () => void;
  toggleTiaFormat: () => void;
  toggleTiaScanlineLimit: () => void;
  toggleTiaAudio: () => void;
  handleConsoleInput: (type: 'SELECT' | 'RESET' | 'COLOR' | 'DIFF0' | 'DIFF1', pressed: boolean) => void;
  handleJoystick: (player: 0 | 1, direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'FIRE', pressed: boolean) => void;
  loadExample: (exampleId: string) => void;

  // ACIA Serial
  sendSerialChar: (char: number) => void;
  clearAciaTxBuffer: () => void;

  // Debugging: source lines (0-based) where a run halts.
  breakpoints: ReadonlySet<number>;
  toggleBreakpoint: (line: number) => void;

  // Interrupt inputs (push buttons on the board)
  setViaCA1: (level: boolean) => void;
  triggerNmi: () => void;
}

export function useComputer(): UseComputerReturn {
  const compRef = useRef<Computer>(new Computer());
  const [state, setState] = useState<ComputerState | null>(null);
  // Start at the clock the default example is written for.
  const [clockSpeed, setClockSpeed] = useState<ClockSpeed>(
    () => ALL_EXAMPLES.find(e => e.id === DEFAULT_EXAMPLE_ID)?.clockSpeed ?? ClockSpeed.MEDIUM,
  );
  const [sourceCode, setSourceCode] = useState(ALL_EXAMPLES.find(e => e.id === DEFAULT_EXAMPLE_ID)?.code || '');
  const [lastAssembledCode, setLastAssembledCode] = useState("");
  const [lineMapping, setLineMapping] = useState<Record<number, number>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedRomName, setLoadedRomName] = useState<string | null>(null);
  const [romHasSource, setRomHasSource] = useState(false);
  const [selectedExampleId, setSelectedExampleId] = useState(DEFAULT_EXAMPLE_ID);
  // TIA audio is on by default. The output only starts making sound after the
  // first user gesture (browser autoplay policy), so enabling it here is safe.
  const [audioEnabled, setAudioEnabled] = useState(true);
  useEffect(() => {
    compRef.current.setTiaAudio(true);
  }, []);

  // Breakpoints are kept as source lines and handed to the computer as the
  // addresses those lines assembled to.
  const [breakpoints, setBreakpoints] = useState<ReadonlySet<number>>(() => new Set());
  const toggleBreakpoint = useCallback((line: number) => {
    setBreakpoints(prev => {
      const next = new Set(prev);
      if (next.has(line)) next.delete(line);
      else next.add(line);
      return next;
    });
  }, []);
  useEffect(() => {
    const pcs: number[] = [];
    if (breakpoints.size > 0) {
      for (const [pc, line] of Object.entries(lineMapping)) {
        if (breakpoints.has(line)) pcs.push(Number(pc));
      }
    }
    compRef.current.setBreakpoints(pcs);
  }, [breakpoints, lineMapping]);

  const syncState = useCallback(() => {
    setState(compRef.current.getState());
  }, []);

  const handleReset = useCallback(() => {
    // Clear ACIA TX buffer on reset
    compRef.current.clearAciaTxBuffer();

    if (loadedRomName) {
      compRef.current.reset(undefined);
      syncState();
      setIsRunning(false);
      return;
    }

    const { binary, error: assembleError, lineMapping: mapping } = assemble(sourceCode);
    if (assembleError) {
      setError(assembleError);
      return;
    }
    setError(null);
    compRef.current.reset(binary);
    setLastAssembledCode(sourceCode);
    setLineMapping(mapping);
    syncState();
    setIsRunning(false);
  }, [loadedRomName, sourceCode, syncState]);

  const handleLoadRom = useCallback((data: Uint8Array, name: string, sourceLineMapping?: Record<number, number>) => {
    if (data.length === 0) {
      // Eject. The editor goes back to a lab program: what it holds, or the
      // blank starter if that is the source of the cartridge just ejected.
      setLoadedRomName(null);
      setRomHasSource(false);
      setClockSpeed(ClockSpeed.MEDIUM);
      setIsRunning(false);
      let code = sourceCode;
      if (romHasSource) {
        code = ALL_EXAMPLES.find(e => e.id === BLANK_EXAMPLE_ID)?.code ?? '';
        setSourceCode(code);
        setSelectedExampleId(BLANK_EXAMPLE_ID);
      }

      setTimeout(() => {
        const { binary, lineMapping: mapping } = assemble(code);
        compRef.current.reset(binary);
        setLastAssembledCode(code);
        setLineMapping(mapping);
        syncState();
      }, 50);
    } else {
      // Load Cartridge. A cartridge built from source keeps its PC -> line
      // map (active line, breakpoints); a plain .bin has none.
      compRef.current.loadCartridge(data);
      setLoadedRomName(name);
      setRomHasSource(sourceLineMapping !== undefined);
      setLineMapping(sourceLineMapping ?? {});
      setClockSpeed(ClockSpeed.ATARI_2600);
      syncState();
      setIsRunning(true);
      setError(null);
    }
  }, [sourceCode, romHasSource, syncState]);

  const handleRun = useCallback(() => {
    if (isRunning) {
      setIsRunning(false);
      return;
    }

    if (!loadedRomName && sourceCode !== lastAssembledCode) {
      const { binary, error: assembleError, lineMapping: mapping } = assemble(sourceCode);
      if (assembleError) {
        setError(assembleError);
        return;
      }
      setError(null);
      compRef.current.reset(binary);
      setLastAssembledCode(sourceCode);
      setLineMapping(mapping);
      syncState();
    }
    setIsRunning(true);
  }, [isRunning, loadedRomName, sourceCode, lastAssembledCode, syncState]);

  const handleStep = useCallback(() => {
    compRef.current.clock();
    syncState();
  }, [syncState]);

  // Read the current config from the machine (not from React state), so
  // these handlers stay stable and the memoised TIA panel is not re-rendered.
  const toggleTiaFormat = useCallback(() => {
    const { format } = compRef.current.getTiaConfig();
    compRef.current.setTiaConfig({ format: format === 'NTSC' ? 'PAL' : 'NTSC' });
    syncState();
  }, [syncState]);

  const toggleTiaScanlineLimit = useCallback(() => {
    const { scanlineLimit } = compRef.current.getTiaConfig();
    compRef.current.setTiaConfig({ scanlineLimit: !scanlineLimit });
    syncState();
  }, [syncState]);

  const toggleTiaAudio = useCallback(() => {
    const newState = !audioEnabled;
    setAudioEnabled(newState);
    compRef.current.setTiaAudio(newState);
  }, [audioEnabled]);

  // (SELECT / RESET taps are stretched to a minimum length by the Computer,
  // in emulated time, so a game that reads them once per frame sees them.)
  const handleConsoleInput = useCallback((
    type: 'SELECT' | 'RESET' | 'COLOR' | 'DIFF0' | 'DIFF1',
    pressed: boolean
  ) => {
    compRef.current.setInputState(type, pressed);
    syncState();
  }, [syncState]);

  const handleJoystick = useCallback((
    player: 0 | 1,
    direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'FIRE',
    pressed: boolean
  ) => {
    compRef.current.setJoystickState(player, direction, pressed);
  }, []);

  const sendSerialChar = useCallback((char: number) => {
    compRef.current.sendSerialChar(char);
    syncState();
  }, [syncState]);

  const clearAciaTxBuffer = useCallback(() => {
    compRef.current.clearAciaTxBuffer();
    syncState();
  }, [syncState]);

  const setViaCA1 = useCallback((level: boolean) => {
    compRef.current.setViaCA1(level);
  }, []);

  const triggerNmi = useCallback(() => {
    compRef.current.triggerNmi();
  }, []);

  const handleEjectRom = useCallback(() => {
    handleLoadRom(new Uint8Array(0), '');
  }, [handleLoadRom]);

  const loadExample = useCallback((exampleId: string) => {
    const example = ALL_EXAMPLES.find(e => e.id === exampleId);
    if (!example) return;

    setSelectedExampleId(exampleId);
    setError(null);
    setBreakpoints(new Set());

    if (example.type === 'cart') {
      // Cartridge source: assemble it and plug the 4 KB image in.
      setSourceCode(example.code);
      const cart = assembleCartridge(example.code);
      if (cart.error) {
        setError(cart.error);
        return;
      }
      handleLoadRom(cart.binary, example.file ?? `${example.id}.asm`, cart.lineMapping);
    } else if (example.type === 'rom' && example.romPath) {
      // Load ROM from file
      setSourceCode(example.code);
      fetch(example.romPath)
        .then(res => {
          if (!res.ok) throw new Error(`Failed to load ROM: ${res.statusText}`);
          return res.arrayBuffer();
        })
        .then(buffer => {
          const data = new Uint8Array(buffer);
          const name = example.romPath!.split('/').pop() || 'rom.bin';
          // Use handleLoadRom which properly loads cartridge, sets clock, and resets CPU
          handleLoadRom(data, name);
        })
        .catch(err => {
          setError(String(err));
        });
    } else {
      // Regular code example - fully eject any loaded ROM and reset computer
      setIsRunning(false);
      setLoadedRomName(null);
      setRomHasSource(false);
      setClockSpeed(example.clockSpeed ?? ClockSpeed.MEDIUM);

      const assembleAndReset = (code: string) => {
        setSourceCode(code);
        // Reset the computer with the new code after state updates flush
        setTimeout(() => {
          compRef.current.clearAciaTxBuffer();
          const { binary, error: assembleError, lineMapping: mapping } = assemble(code);
          if (assembleError) {
            setError(assembleError);
            return;
          }
          compRef.current.reset(binary);
          setLastAssembledCode(code);
          setLineMapping(mapping);
          syncState();
        }, 50);
      };

      if (example.loadCode) {
        setSourceCode('; Loading source...');
        example.loadCode()
          .then(code => assembleAndReset(code.replace(/\r\n?/g, '\n')))
          .catch(err => setError(`Failed to load example source: ${String(err)}`));
      } else {
        assembleAndReset(example.code);
      }
    }
  }, [syncState, handleLoadRom]);

  // Initialize on mount
  useEffect(() => {
    handleReset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Main execution loop with high-precision timing for Atari 2600 emulation
  useEffect(() => {
    let frameId: number;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    // High-precision timing state
    // Using a reference timestamp to avoid drift over time
    let startTime = performance.now();
    let targetCycles = 0;  // Total cycles we should have executed since startTime
    let executedCycles = 0; // Total cycles actually executed since startTime
    let lastSyncTime = 0;  // Last time we synced React state
    const SYNC_INTERVAL_MS = 100; // Sync React state every 100ms (TIA renders independently)
    // The first instruction of a run may sit on a breakpoint: step off it.
    let leavingBreakpoint = true;

    // Stop at a breakpoint: halt the run and show where it stopped.
    const haltAtBreakpoint = () => {
      syncState();
      setIsRunning(false);
    };

    // Cycle-accurate real-time execution for Atari 2600 mode.
    //
    // The machine advances by WALL-CLOCK time at the exact CPU clock
    // (1.193182 MHz NTSC / 1.182298 MHz PAL), decoupled from the monitor
    // refresh: each rAF tick runs however many cycles fit the elapsed time.
    // The TIA framebuffer is presented independently by the CRT renderer, so
    // this loop never ties one Atari frame to one requestAnimationFrame.
    const NTSC_CPU_HZ = 1193182;
    const PAL_CPU_HZ = 1182298;

    const executeAtariRealtime = () => {
      if (!isRunning) return;

      const now = performance.now();
      const config = compRef.current.getTiaConfig();
      const hz = config?.format === 'PAL' ? PAL_CPU_HZ : NTSC_CPU_HZ;

      const target = Math.floor(((now - startTime) * hz) / 1000);
      let toRun = target - executedCycles;

      // Clamp catch-up to ~2 frames so a stall never triggers a runaway burst.
      const maxCatchUp = Math.ceil(hz / 25);
      if (toRun > maxCatchUp) {
        executedCycles = target - maxCatchUp;
        toRun = maxCatchUp;
      }

      if (toRun > 0) {
        // run() handles WSYNC holds internally.
        const result = compRef.current.run(toRun, leavingBreakpoint);
        leavingBreakpoint = false;
        executedCycles += result.cycles;
        compRef.current.flushAudio();
        if (result.hitBreakpoint) {
          haltAtBreakpoint();
          return;
        }
      }

      // Sync React state at reduced frequency (registers/among panels).
      if (now - lastSyncTime > SYNC_INTERVAL_MS) {
        syncState();
        lastSyncTime = now;
      }

      frameId = requestAnimationFrame(executeAtariRealtime);
    };

    // Precision loop for high-speed modes using both rAF and setInterval
    // setInterval provides more consistent timing than rAF alone
    const executePrecisionLoop = () => {
      if (!isRunning) return;

      const now = performance.now();
      const elapsed = now - startTime;

      targetCycles = Math.floor((elapsed * clockSpeed) / 1000);
      let cyclesToRun = targetCycles - executedCycles;

      // After a stall (slow frame, GC, background tab) run at most ~2 frames
      // of backlog and drop the rest. The backlog is dropped by moving the
      // executed-cycle count up to the clock, as the Atari loop does. (Moving
      // startTime instead left executedCycles far ahead of the new target, and
      // the machine froze for as long as it had already been running.)
      const maxCatchUp = Math.ceil(clockSpeed / 30);
      if (cyclesToRun > maxCatchUp) {
        executedCycles = targetCycles - maxCatchUp;
        cyclesToRun = maxCatchUp;
      }

      if (cyclesToRun > 0) {
        // run() executes whole instructions (2-7 cycles) and advances by real
        // CPU cycles, not by calls, so "1 MHz" really is one million cycles/s.
        const result = compRef.current.run(cyclesToRun, leavingBreakpoint);
        leavingBreakpoint = false;
        executedCycles += result.cycles;
        if (result.hitBreakpoint) {
          haltAtBreakpoint();
          return;
        }
        // Re-render at most ~30 times a second; the loop itself ticks every 4 ms.
        if (now - lastSyncTime > 33) {
          syncState();
          lastSyncTime = now;
        }
      }
    };

    // Low speed loop with simple timing
    const executeLowSpeedLoop = () => {
      if (!isRunning || clockSpeed === ClockSpeed.MANUAL) return;

      const now = performance.now();
      const elapsed = now - startTime;

      targetCycles = Math.floor((elapsed * clockSpeed) / 1000);
      let cyclesToRun = targetCycles - executedCycles;

      // Slow clocks step one instruction per tick. After a stall (background
      // tab) drop the backlog instead of replaying it in one burst.
      const maxCatchUp = Math.max(1, Math.ceil(clockSpeed / 10));
      if (cyclesToRun > maxCatchUp) {
        executedCycles = targetCycles - maxCatchUp;
        cyclesToRun = maxCatchUp;
      }

      if (cyclesToRun > 0) {
        const comp = compRef.current;
        for (let i = 0; i < cyclesToRun; i++) {
          if (!leavingBreakpoint && comp.isAtBreakpoint()) {
            executedCycles += i;
            haltAtBreakpoint();
            return;
          }
          leavingBreakpoint = false;
          comp.clock();
        }
        executedCycles += cyclesToRun;
        syncState();
      }

      frameId = requestAnimationFrame(executeLowSpeedLoop);
    };

    if (isRunning && clockSpeed !== ClockSpeed.MANUAL) {
      // Reset timing state
      startTime = performance.now();
      targetCycles = 0;
      executedCycles = 0;

      if (clockSpeed === ClockSpeed.ATARI_2600) {
        // Cycle-accurate real-time loop; the renderer presents frames on its own.
        frameId = requestAnimationFrame(executeAtariRealtime);
      } else if (clockSpeed >= ClockSpeed.MHZ1) {
        // High speed mode: use both rAF and interval for precision
        frameId = requestAnimationFrame(executePrecisionLoop);
        intervalId = setInterval(executePrecisionLoop, 4);
      } else {
        // Low speed mode: rAF is sufficient
        frameId = requestAnimationFrame(executeLowSpeedLoop);
      }
    }

    return () => {
      cancelAnimationFrame(frameId);
      if (intervalId !== null) {
        clearInterval(intervalId);
      }
    };
  }, [isRunning, clockSpeed, syncState]);

  return {
    state,
    isRunning,
    clockSpeed,
    error,
    loadedRomName,
    romHasSource,
    sourceCode,
    lastAssembledCode,
    lineMapping,
    selectedExampleId,
    examples: ALL_EXAMPLES,
    audioEnabled,
    computerRef: compRef,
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
    breakpoints,
    toggleBreakpoint,
    setViaCA1,
    triggerNmi,
  };
}
