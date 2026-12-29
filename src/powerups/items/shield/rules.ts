// The rules of the Shield: it waits around my ship and breaks the next word that reaches me.
import type { Arena, Side } from '../../Arena';
import type { Bullet } from '../../types';

export const isUp = (side: Side) => side.effects.has('shield');

/** One at a time: not while one is up or held. */
export const canWin = (me: Side) => !isUp(me) && !me.slots.includes('shield');

/** It stays until a word hits it: the effect has no end of its own. */
export const raise = (me: Side, _foe: Side, arena: Arena) => arena.startEffect(me, 'shield', Infinity);

/** A word reached `side`: the Shield breaks it and is used up. */
export function block(_b: Bullet, side: Side, arena: Arena) {
  if (!isUp(side)) return false;
  arena.endEffect(side, 'shield');
  return true;
}
