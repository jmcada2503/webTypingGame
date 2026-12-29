// Where the Giant word is and how big, all in grid cells.
// It leaves the Enemy ship, climbs above it and hangs there growing like a meteor, so the normal words (which leave the
// ship at row 11 and go down) pass below it. Only the last part of its flight brings it down onto the Cockpit.
import type { WordLook } from '../../../view/GameViewState';

export type Place = NonNullable<WordLook['at']>;

/** Flight at which it is up, and at which it starts to fall. */
const UP = 0.06;
export const FALL = 0.88;
const SHIP = { col: 64, row: 9.5 };
/** Row of its middle while it hangs: just above the ship. A second one waits lower, smaller. */
const HANG_ROW = 4.4;
const WAITING = { rowsDown: 5.6, maxRows: 2.6 };
const LAND_ROW = 27;
/** Widest while it hangs (it stays above the banners, which start at row 8) and at its biggest. */
export const HANG_MAX_COLS = 72;
export const MAX_COLS = 98;
const ROWS = { leaving: 0.5, up: 2.2, hang: 5.2, land: 7.4 };

/** Columns a word takes with letters `rows` high: a letter is 0.6 as wide as it is high, a cell is 10 x 16. */
export const wordCols = (letters: number, rows: number) => letters * rows * 0.6 * 1.6;
const fit = (letters: number, rows: number, cols: number) => Math.min(rows, cols / wordCols(letters, 1));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** `lane`: 0 = the first Giant word, 1 = one waiting behind it (in between while it moves up). */
export function giantPlace(letters: number, flight: number, lane = 0): Place {
  const f = Math.min(Math.max(flight, 0), 1);
  const hangMax = fit(letters, mix(ROWS.hang, WAITING.maxRows, Math.min(lane, 1)), HANG_MAX_COLS);
  const hangRow = HANG_ROW + lane * WAITING.rowsDown;
  if (f < UP) {
    const k = 1 - (1 - f / UP) ** 2;
    return { col: SHIP.col, row: mix(SHIP.row, hangRow, k), rows: mix(ROWS.leaving, ROWS.up, k) };
  }
  if (f < FALL) return { col: SHIP.col, row: hangRow, rows: mix(ROWS.up, hangMax, (f - UP) / (FALL - UP)) };
  // It hesitates for a moment, then drops faster and faster.
  const k = ((f - FALL) / (1 - FALL)) ** 2.4;
  return { col: SHIP.col, row: mix(hangRow, LAND_ROW, k), rows: mix(hangMax, fit(letters, ROWS.land, MAX_COLS), k) };
}

/** 0 = just hanging, 1 = about to crash. */
export const fallOf = (flight: number) => Math.min(1, Math.max(0, (flight - FALL) / (1 - FALL)));
