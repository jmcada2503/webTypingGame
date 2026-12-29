import { ADAPT, type BotSettings } from './Bot';

/** How a Match against the computer ended. */
export interface ComputerMatchEnd {
  /** null: left, or an opponent was found, before it was decided. */
  won: boolean | null;
  /** The player's average speed in it; null when it was left too early to know. */
  averageWpm: number | null;
}

/** WPM the computer gains when the player asks for a harder one, and loses after beating them. */
export const LEVEL = { harder: 20, easier: 10 };
const KEY = 'practice.computer';
/** The guess for a new player: the computer follows them during that first Match. */
const NEW_PLAYER_WPM = 25;

/**
 * How fast the computer types, from one Match to the next, kept in the browser. It begins at twice the player's average
 * speed, goes up when they win and ask for more, and comes down by itself when they lose.
 */
export class ComputerLevel {
  /** Kept here too, for a browser that stores nothing. */
  private known: number | null;

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
    let stored = NaN;
    try {
      stored = Number(storage?.getItem(KEY) ?? NaN);
    } catch {
      // No storage: a new player each visit.
    }
    this.known = stored > 0 ? clamp(stored) : null;
  }

  /** The computer's speed (WPM); null until the player's first Match shows how fast they are. */
  get wpm() {
    return this.known;
  }

  settings(): BotSettings {
    const base = { mistakes: 0.06, usesPowerUps: true };
    return this.known === null ? { ...base, wpm: NEW_PLAYER_WPM, adapts: true } : { ...base, wpm: this.known };
  }

  ended({ won, averageWpm }: ComputerMatchEnd) {
    let next = this.known ?? (averageWpm === null ? null : averageWpm * ADAPT.times);
    if (next === null) return;
    if (won === false) next -= LEVEL.easier;
    this.keep(next);
  }

  /** The player won and wants more. */
  harder() {
    if (this.known !== null) this.keep(this.known + LEVEL.harder);
  }

  private keep(wpm: number) {
    this.known = clamp(Math.round(wpm));
    try {
      this.storage?.setItem(KEY, String(this.known));
    } catch {
      // Storage full or closed: it lasts for this visit.
    }
  }
}

const clamp = (wpm: number) => Math.min(ADAPT.max, Math.max(ADAPT.min, wpm));
