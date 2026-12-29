// HACK, the rules. The victim keeps their Attack word (typed from memory it still fires); only the view hides it, and
// the computer, which has no eyes, just can't attack. It is only a timer, so both browsers run it by themselves.
import type { Side } from '../../Arena';
import type { PowerUp } from '../../types';

export const HACK = {
  /** Seconds the code takes to reach the other ship: the word is still readable until then. */
  launch: 0.5,
  /** Seconds the Attack word stays hidden. */
  seconds: 8,
};

/** Is this side's Attack word hidden right now? */
export const isHacked = (side: Side) => side.effects.get('hack')?.data.landed === true;

/** Seconds until this side can see it again; 0 when it isn't hidden. */
export const secondsLeft = (side: Side) => (isHacked(side) ? side.effects.get('hack')!.left : 0);

export const rules = {
  /** Used again while hacked, the time starts over and the word never shows in between. */
  use(_me, foe, arena) {
    const again = isHacked(foe);
    arena.startEffect(foe, 'hack', HACK.seconds + (again ? 0 : HACK.launch), { landed: again });
  },

  update(_dt, arena) {
    for (const side of [arena.me, arena.foe]) {
      const e = side.effects.get('hack');
      if (!e || e.data.landed || e.total - e.left < HACK.launch) continue;
      e.data.landed = true;
      arena.fx('hack', 'landed', side);
    }
  },

  hidesAttackWord: isHacked,

  botSlowdown: (bot, task) => (task.kind === 'attack' && isHacked(bot) ? Infinity : 1),
  /** Not on a ship that is still hacked: it would only add the seconds already gone. */
  botWants: (_bot, foe) => secondsLeft(foe) < 1.5,
} satisfies Partial<PowerUp>;
