// Re-export all visualizer components from their individual files.
//
// Each panel is memoised: the running machine re-renders the board up to 30
// times a second, and Computer.getState() hands back the very same objects
// for every part of the state that did not change, so a panel whose chip is
// idle skips its render entirely.
import { memo } from 'react';
import { CpuBreakout as CpuBreakoutBase } from './visualizers/CpuBreakout';
import { ViaBreakout as ViaBreakoutBase } from './visualizers/ViaBreakout';
import { RomBreakout as RomBreakoutBase } from './visualizers/RomBreakout';
import { TiaBreakout as TiaBreakoutBase } from './visualizers/TiaBreakout';
import { ClockBreakout as ClockBreakoutBase } from './visualizers/ClockBreakout';
import { AciaBreakout as AciaBreakoutBase } from './visualizers/AciaBreakout';
import { TiaAudioKeyboard as TiaAudioKeyboardBase } from './visualizers/TiaAudioKeyboard';
import { Crtc6845Board as Crtc6845BoardBase } from './visualizers/Crtc6845Board';

export const CpuBreakout = memo(CpuBreakoutBase);
export const ViaBreakout = memo(ViaBreakoutBase);
export const RomBreakout = memo(RomBreakoutBase);
export const TiaBreakout = memo(TiaBreakoutBase);
export const ClockBreakout = memo(ClockBreakoutBase);
export const AciaBreakout = memo(AciaBreakoutBase);
export const TiaAudioKeyboard = memo(TiaAudioKeyboardBase);
export const Crtc6845Board = memo(Crtc6845BoardBase);
