import type { PaletteColor } from '../render/AsciiRenderer';

/** How a power-up changes the look of one flying word. What is left out stays as normal. */
export interface WordLook {
  /** Color of the letters not typed yet. */
  color: PaletteColor;
  /** x the normal size. */
  scale: number;
  /** Radians. */
  rotation: number;
  /** Moved from its flight path, in letter heights (right, up). */
  dx: number;
  dy: number;
  /** 0..1 */
  opacity: number;
  /** Always under the other words, unless it is the only one being typed (Giant word). */
  behind: boolean;
  /** Ignore the flight path: center at this grid cell, with letters `rows` grid rows high. */
  at: { col: number; row: number; rows: number } | null;
  /**
   * Draw around (or behind) the letters on the word's own canvas. `padX` / `padY`: extra room on each side, in letter
   * heights. Redrawn when `key` changes, so put the animation step in it. The box is the letters' area, in px.
   */
  decor: {
    key: string;
    padX: number;
    padY: number;
    draw(g: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number; em: number }): void;
    /** Moves letter `i` from its place: `dx` in letter widths, `up` in letter heights, `turn` in radians. */
    letter?(i: number): { dx: number; up: number; turn: number };
  } | null;
}

/** One Word bullet as the game sees it. */
export interface WordBulletState {
  /** Stable id assigned by the session; the view tracks visuals by it. */
  id: string;
  word: string;
  /** Flight: 0 = leaving the Enemy ship, 1 = reaching the Cockpit. */
  flight: number;
  /** Power-ups only: how it looks different from a normal word. */
  look?: Partial<WordLook>;
}

/** One Shot: an Attack word the player fired, flying as a Word bullet in the opponent's game. */
export interface ShotState {
  id: string;
  word: string;
  /** 0 = just fired, 1 = reaching the Enemy ship (from the opponent's game). */
  flight: number;
}

/**
 * Everything on screen that the game owns, handed to the view every frame.
 * The view keeps no game truth of its own; it only draws this (plus its own animations).
 */
/** Who is Idle (no typing), for the nudge on the Attack word and the countdown to Peace. */
export interface IdleViewState {
  /** The player has been Idle for 5 s: draw attention to the Attack word, until they type. */
  nudging: boolean;
  /** The opponent is Idle too (reported 5 s or more without typing). */
  opponentIdle: boolean;
  /** Seconds until Peace while both players are Idle; null otherwise. */
  peaceIn: number | null;
}

/** Nobody is Idle: the value for screens and sessions that have no Idle logic. */
export const NOT_IDLE: IdleViewState = { nudging: false, opponentIdle: false, peaceIn: null };

export interface GameViewState {
  /** 0..3 */
  lives: number;
  typedWord: string;
  attackWord: string;
  wordBullets: WordBulletState[];
  /** The player's Shots still flying, shown on the Radar. */
  shots: ShotState[];
  /** How damaged the Enemy ship is: 0 = intact, 1 = about to be destroyed. */
  enemyDamage: number;
  /** Each player's Pace: letters of correct words (Word bullets destroyed + Attack words fired) per second, recent. */
  pace: { player: number; enemy: number };
  idle: IdleViewState;
  /** Power-ups only: the word with the bar under it (see `StickyBar`). Undefined: the nearest one. */
  nextId?: string | null;
  /**
   * Power-ups only: one waits on the Attack word, which is drawn bigger, centered and in this color. `rows`: raised by
   * this many grid rows, to leave room under it.
   */
  loaded?: { scale: number; color: PaletteColor; rows: number } | null;
}

/**
 * One-off moments that start an animation. Draft list: the juice tickets extend it.
 * After `wordBulletDestroyed` / `wordBulletArrived` (and `shotHit` / `shotDefended` for Shots)
 * it disappears from the snapshot, but the view may keep its visual alive briefly for an exit animation.
 */
export type ViewEvent =
  | { type: 'wordBulletDestroyed'; id: string }
  | { type: 'wordBulletArrived'; id: string }
  | { type: 'lifeLost' }
  /** Only one Life is left (and the Match goes on): the alarm. Right after the `lifeLost` that caused it. */
  | { type: 'lastLife' }
  | { type: 'attackFired'; id: string; word: string }
  /** A Shot reached the Enemy ship. */
  | { type: 'shotHit'; id: string }
  /** The opponent typed a Shot's word and destroyed it. */
  | { type: 'shotDefended'; id: string }
  | { type: 'enemyFired'; id: string }
  /** The player submitted a word that matches no Word bullet and not the Attack word (for the sound; the view ignores it). */
  | { type: 'wrongSubmit' }
  /** A Word bullet passed Flight 0.8 (almost at the Cockpit): once per bullet, for the warning sound. */
  | { type: 'closeWarning'; id: string }
  /** The Enemy ship is destroyed (the Match is won): a bigger explosion and a shake. */
  | { type: 'enemyDestroyed' }
  /** The player has been Idle (no typing) for a while: draw attention to the Attack word. */
  | { type: 'idleNudge' }
  /** Both players stayed Idle too long: the Match ends in Peace. */
  | { type: 'peace' };
