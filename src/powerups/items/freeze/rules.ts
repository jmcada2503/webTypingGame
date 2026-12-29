// FREEZE, the rules: the words flying at the player who used it stop for a while. The Enemy's side is only a copy online,
// and there it stops the same way: nothing here depends on whose browser it runs in.
import type { Arena, Side } from '../../Arena';
import type { Bullet, PowerUp } from '../../types';

export const FREEZE = {
  seconds: 5,
  /** A word freezes once it has flown this far, so nothing piles up on the ship. */
  from: 0.12,
  /** The cold wave: from my Cockpit (grid row) up through the sky, in rows per second. */
  wave: { row: 36, speed: 75 },
};

/** The grid row of a word at this Flight (measured on screen). */
export const rowOf = (flight: number) => 10.4 + 20.3 * flight;

/** Seconds since the ice closed around this word (below 0: the wave hasn't reached it yet), or null if it isn't frozen. */
export function iceAge(b: Bullet, side: Side, arena: Arena): number | null {
  const at = b.data.frozenAt;
  return side.effects.has('freeze') && typeof at === 'number' ? arena.time - at : null;
}

const frozen = (b: Bullet, side: Side) => side.effects.has('freeze') && b.flight >= FREEZE.from;

export const rules = {
  use(me, _foe, arena) {
    arena.startEffect(me, 'freeze', FREEZE.seconds, { startedAt: arena.time });
  },

  /** Marks when each word froze, for its look. The words stop at once; the ice closes when the wave gets there. */
  update(_dt, arena) {
    for (const side of [arena.me, arena.foe]) {
      const e = side.effects.get('freeze');
      for (const b of side.bullets) {
        if (!e) delete b.data.frozenAt;
        else if (frozen(b, side) && b.data.frozenAt === undefined) {
          const wave = (e.data.startedAt as number) + (FREEZE.wave.row - rowOf(b.flight)) / FREEZE.wave.speed;
          b.data.frozenAt = Math.max(arena.time, wave);
        }
      }
    }
  },

  flightRate: (b, side) => (frozen(b, side) ? 0 : 1),

  /** Worth it with a few words flying, or one about to land. */
  botWants(bot, _foe, arena) {
    if (bot.effects.has('freeze')) return false;
    return bot.bullets.length >= 2 || bot.bullets.some((b) => arena.timeLeft(bot, b) < 3);
  },
} satisfies Partial<PowerUp>;
