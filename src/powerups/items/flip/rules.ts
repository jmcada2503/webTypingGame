// SCREEN FLIP, the rules: a timed effect on the opponent that starts when the spinning arrows reach them. It is only a
// timer, so both browsers run it by themselves.
import type { Side } from '../../Arena';
import type { PowerUp } from '../../types';

export const FLIP = {
  /** Seconds the arrows fly before the view turns. */
  launch: 0.35,
  /** Seconds upside down, the turn included. */
  seconds: 5,
  /** How much slower the computer reads and types upside down. */
  slowdown: 2.2,
};

/** Is this side's view upside down right now? (Not yet while the arrows are flying.) */
export const isFlipped = (side: Side) => side.effects.get('flip')?.data.over === true;

export const rules = {
  /** Used again while flipped: only the time starts over, it stays upside down. */
  use(_me, foe, arena) {
    arena.startEffect(foe, 'flip', FLIP.launch + FLIP.seconds, { over: isFlipped(foe), landed: false });
  },

  update(_dt, arena) {
    for (const side of [arena.me, arena.foe]) {
      const e = side.effects.get('flip');
      if (!e || e.data.landed || e.total - e.left < FLIP.launch) continue;
      arena.fx('flip', 'turned', side, { again: e.data.over });
      e.data.landed = e.data.over = true;
    }
  },

  botSlowdown: (bot) => (isFlipped(bot) ? FLIP.slowdown : 1),
  /** Flipping twice in a row only restarts the time: the computer waits. */
  botWants: (_bot, foe) => !foe.effects.has('flip'),
} satisfies Partial<PowerUp>;
