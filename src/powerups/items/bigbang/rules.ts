// The rules of Big Bang. Every word flying at me stops at once; when the wave gets to it, it flies back at the opponent
// (the nearest three) or blows up (the others).
import type { Bullet, PowerUp } from '../../types';
import { forgetTyped } from '../return/rules';

/** The ship gathers itself before the burst (s). */
export const CHARGE_SECONDS = 0.25;
/** From the burst until the wave reaches the other ship (s). */
export const WAVE_SECONDS = 0.6;
/** This many words, the nearest ones, fly back; more would make saving words up a way to win. */
const MAX_BACK = 3;

/** The 'bang' moment's data: how many words it stopped, and how many of them fly back. */
export interface BangData {
  count: number;
  back: number;
}

/** A word waiting for the wave: the Match time it gets there, and what happens then. */
interface Doom {
  at: number;
  back: boolean;
}
/** Kept beside the word, not in its `data`: only the browser of the player who used it knows it. */
const doomed = new WeakMap<Bullet, Doom>();

/** Match time when the wave reaches this word; null: it isn't waiting for one. */
export const doomedAt = (b: Bullet) => doomed.get(b)?.at ?? null;

export const rules = {
  use(me, _foe, arena) {
    if (!arena.owns(me)) return; // the words flying at them are theirs to decide about: their browser says how many
    const words = me.bullets.filter((b) => !doomed.has(b)).sort((a, b) => b.flight - a.flight);
    for (const [i, b] of words.entries()) {
      doomed.set(b, { at: arena.time + CHARGE_SECONDS + (1 - Math.min(1, b.flight)) * WAVE_SECONDS, back: i < MAX_BACK });
      b.warned = true; // it won't land: no warning beep
    }
    forgetTyped(me, words, arena);
    arena.fx('bigbang', 'bang', me, { count: words.length, back: Math.min(words.length, MAX_BACK) } satisfies BangData);
  },

  update(_dt, arena) {
    for (const side of [arena.me, arena.foe]) {
      const reached = side.bullets.filter((b) => (doomedAt(b) ?? Infinity) <= arena.time);
      for (const b of reached.sort((x, y) => doomedAt(x)! - doomedAt(y)!)) {
        if (!doomed.get(b)?.back) {
          arena.destroy(side, b, 'bigbang');
          continue;
        }
        arena.fx('bigbang', 'back', side, { id: b.id, word: b.word }); // first: the view still has it on the screen
        arena.sendBack(side, b);
      }
    }
  },

  flightRate: (b) => (doomed.has(b) ? 0 : 1),

  tells: ['bang'],
  heard(_name, data) {
    const { count, back } = (data ?? {}) as Partial<BangData>;
    if (!Number.isInteger(count) || !Number.isInteger(back) || back! < 0 || back! > Math.min(count!, MAX_BACK) || count! > 99) return null;
    return { count: count!, back: back! } satisfies BangData;
  },

  botWants: (bot) => bot.bullets.filter((b) => !doomed.has(b)).length >= 2,
} satisfies Partial<PowerUp>;
