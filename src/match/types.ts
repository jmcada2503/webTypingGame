import type { PowerUp, PowerUpId } from '../powerups/types';
import type { WordList } from '../words/wordLists';

/** `versus`: two players, Word bullets come from the opponent's Shots. `practice`: alone, no Attack word. */
export type MatchMode = 'versus' | 'practice';

/**
 * Where Attack words come from. Word `i` is picked at Match time `t` (the moment the previous Attack word
 * was fired; 0 for the first). The real source is the seeded picker over the word list (server-issued seed);
 * tests use a deterministic fake.
 */
export interface AttackWordSource {
  wordAt(i: number, t: number): string;
}

/** How the Match is going. `peace` = both players stayed Idle too long: nobody wins. */
export type MatchStatus = 'running' | 'won' | 'lost' | 'peace';

/**
 * Names a word flying at either player, the same in both browsers: a Shot's index; `4.1`, `4.2` for the extra words of a
 * Triple shot; `t0`, `t1`... for words sent without an Attack word (counted by their sender).
 */
export type WordKey = number | string;

/**
 * What crosses the wire between the two players' engines (one direction each). Each player's browser decides everything
 * about its own side (its Lives, the words flying at it) and tells the other, which only keeps a copy. The channel keeps
 * the order, so both agree on what a message is about.
 */
export type NetEvent =
  /** I fired my `i`-th Attack word (picked at Match time `t`): it flies at you as a Word bullet, changed by the power-up I loaded. */
  | { type: 'shot'; i: number; t: number; word: string }
  /** I destroyed your word `i` by typing it. */
  | { type: 'defended'; i: WordKey }
  /** Your word `i` reached me; I have `lives` Lives left. */
  | { type: 'hit'; i: WordKey; lives: number }
  /** How I am doing right now (sent every couple of seconds): seconds since I last typed, and my Pace. */
  | { type: 'presence'; idleFor: number; pace: number }
  /** Both of us were Idle for too long: the Match is over, nobody wins. */
  | { type: 'peace' }
  /** I used this power-up. What it does to you is worked out by your browser. */
  | { type: 'power'; id: PowerUpId }
  /** What a power-up did to your word `i` on my side: destroyed it, stopped it at my ship, or took its shell when I typed it. */
  | { type: 'word'; i: WordKey; now: 'gone' | 'stopped' | 'cracked'; by: PowerUpId }
  /** A power-up of mine sends you a word of its own, `slow` times slower than a normal one. */
  | { type: 'throw'; i: string; word: string; lives: number; power: PowerUpId; slow: number }
  /** Your word `from` turned around: it flies back at you, as it is, as word `i`. */
  | { type: 'back'; i: string; from: WordKey }
  /** A power-up changed my Lives. */
  | { type: 'lives'; lives: number }
  /** A moment of a power-up on my side that you can't work out yourself (see `PowerUp.tells`). */
  | { type: 'fx'; id: PowerUpId; name: string; data: Record<string, unknown> };

export interface FlightRamp {
  start: number;
  end: number;
  rampSeconds: number;
}

/** What one key press did to the Typed word, for the key sounds. */
export type KeyPress =
  /** A letter that keeps the Typed word on a Word bullet or the Attack word; `index` is its place in the word (0 = first). */
  | { kind: 'match'; index: number }
  /** A letter after which the Typed word fits nothing. */
  | { kind: 'noMatch' }
  | { kind: 'backspace' };

export interface MatchConfig {
  mode: MatchMode;
  attackWords: AttackWordSource;
  /** Index of the first Attack word (continues across Rematches; the same seed keeps being used). Default 0. */
  startIndex?: number;
  /** Seconds for a Word bullet to go from Flight 0 to 1. */
  bulletFlightSeconds: number;
  /**
   * Online: the opponent's Word bullets fly for `start` seconds at the beginning, shortening in a straight line
   * to `end` at `rampSeconds` (then stay), so long even Matches get decided. Overrides `bulletFlightSeconds` and
   * `shotFlightSeconds` (my Shot on the Radar takes as long as it will as a Word bullet on their screen).
   */
  flightRamp?: FlightRamp;
  /** Seconds a Shot takes to reach the Enemy ship on the Radar (display only). */
  shotFlightSeconds: number;
  /**
   * Called on the key press itself (not a frame later) with what the press did, so key sounds are instant.
   * Clearing the Typed word after a submit is not a key press.
   */
  onKey?: (key: KeyPress) => void;
  /**
   * Checks an incoming Shot against the opponent's seed (`ShotVerifier`); `arrivedAt` is the Match time in
   * seconds. Return false to ignore it: it never becomes a Word bullet. No check when omitted.
   */
  verifyShot?: (shot: { i: number; t: number; word: string }, arrivedAt: number) => boolean;
  /** Online: the power-ups of this Match. Without them it is a plain Match. */
  powerUps?: {
    items: readonly PowerUp[];
    /** The word list both players use (the Giant word comes from it, and thrown words are checked against it). */
    list: WordList;
    /** Returns a number in [0, 1). Default `Math.random`; tests pass a fixed one. */
    random?: () => number;
  };
}

/**
 * The line to the opponent: one `send`, one `onEvent`. P2P (WebRTC) implements it; a relay could replace it
 * later without touching the rules. `onEvent` returns an unsubscribe function.
 */
export interface MatchTransport {
  send(event: NetEvent): void;
  onEvent(cb: (event: NetEvent) => void): () => void;
}
