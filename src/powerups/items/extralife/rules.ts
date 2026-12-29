// EXTRA LIFE, the rules. Online the copy of the opponent gets its Life here too: their Lives always arrive before this use
// does, so both browsers count from the same number.
import { LIVES } from '../../Arena';
import type { PowerUp } from '../../types';

/** The fx event's data: the Lives the ship had just before. `repair` gave one back, `inspect` found nothing broken. */
export type RepairData = { from: number };

export const rules = {
  /** On the last Life only, and at most once per player per Match. */
  canWin: (me) => me.lives === 1 && !me.used.has('extralife') && !me.slots.includes('extralife'),

  use(me, _foe, arena) {
    if (arena.winner || me.lives <= 0) return;
    const from = me.lives;
    me.lives = Math.min(LIVES, from + 1);
    arena.fx('extralife', me.lives > from ? 'repair' : 'inspect', me, { from } satisfies RepairData);
  },
} satisfies Partial<PowerUp>;
