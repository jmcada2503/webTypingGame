import type { OpenWait } from '../flow/types';
import type { TextGrid } from '../render/AsciiRenderer';
import { COLS } from './draw';

/** The two top corners: over the words and the power-ups' banners (`Hud`, from row 4), clear of the screen's rounded corners. */
const ROW = 2;
const MARGIN = 9;
const LEAVE = '[ESC] LEAVE PRACTICE';
const DOTS = 3;

/** The notes over a running Practice: the search for an opponent on the left, how to leave on the right. */
export function practiceOverlay(text: TextGrid, t: number, wait: OpenWait | null) {
  const dots = '.'.repeat(1 + (Math.floor(t * 2) % DOTS)).padEnd(DOTS);
  if (wait) text.writeScaled(MARGIN, ROW, (wait.kind === 'private' ? 'WAITING FOR YOUR FRIEND' : 'SEARCHING FOR AN OPPONENT') + dots, 1, 'yellow');
  text.writeScaled(COLS - MARGIN - LEAVE.length, ROW, LEAVE, 1, 'fg');
}
