// Where the three words of a Triple shot fly: side by side, none covering another.
import type { WordLook } from '../../../view/GameViewState';
import type { Bullet } from '../../types';
import { memberOf } from './rules';

/** The normal flight path (`view/words/flightPath.ts`) in grid cells: the center's row and the letters' height, both linear. */
const PATH = { row: [9.95, 30.7], rows: [0.58, 4.12] };
const lerp = ([a, b]: number[], f: number) => a + (b - a) * f;
/** A letter's width in columns, per row of letter height. */
const ADVANCE = 0.96;
/** The widest a word may get, so that three and their gaps fit side by side. */
const MAX_COLS = 38;
/** Short words keep this distance at the end, like the normal lanes. */
const LANE_COLS = 26;
/** They fan out from the ship during this first part of the flight. */
const FAN = 0.1;

export const wordCols = (letters: number, rows: number) => letters * rows * ADVANCE;

const shrink = (letters: number) => Math.min(1, MAX_COLS / wordCols(letters, PATH.rows[1]));

/** How far from the camera a word on the normal path is (world units), and how much smaller than normal it is drawn. */
export const depthOf = (flight: number, letters: number) => ({ depth: (4.5 * PATH.rows[1]) / lerp(PATH.rows, Math.min(flight, 1)), scale: shrink(letters) });

/** Where one of the three is: side by side, the outer two a little behind, long words smaller so none is covered. */
export function layout(flight: number, letters: number, place: number) {
  const f = Math.min(Math.max(flight, 0), 1);
  const rows = lerp(PATH.rows, f) * shrink(letters);
  const k = place - 1;
  const open = 1 - (1 - Math.min(1, f / FAN)) ** 2;
  const apart = Math.max(wordCols(letters, rows) + 1 + rows * 0.6, LANE_COLS * f);
  return { col: 64 + k * apart * open, row: lerp(PATH.row, f) - Math.abs(k) * rows * 0.35, rows };
}

export function tripleLook(b: Bullet): Partial<WordLook> | null {
  const m = memberOf(b);
  return m && { at: layout(b.flight, [...b.word].length, m.place) };
}
