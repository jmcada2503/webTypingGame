// The rules of Return: the nearest word flying at me turns around and flies at the one who sent it.
import { matchPrefix } from '../../../utils/matchPrefix';
import type { Arena, Side } from '../../Arena';
import type { Bullet, PowerUp } from '../../types';

/** The 'back' moment's data: the word that turned around. */
export interface BackData {
  id: string;
  word: string;
}

const nearest = (side: Side) => [...side.bullets].sort((a, b) => b.flight - a.flight)[0] as Bullet | undefined;

/** The letters typed of a word that is no longer there would spoil the next one: they go too, unless they start my Attack word. */
export function forgetTyped(side: Side, gone: Bullet[], arena: Arena) {
  if (matchPrefix(side.typed, side.attackWord) > 0) return;
  if (gone.some((b) => matchPrefix(side.typed, b.word) > 0)) arena.type(side, '');
}

export const rules = {
  /** With nothing to send back it stays in its slot. */
  canUse: (me) => me.bullets.length > 0,

  use(me, _foe, arena) {
    const b = nearest(me);
    if (!b || !arena.owns(me)) return; // the words flying at them are theirs to choose from: their browser says which
    forgetTyped(me, [b], arena);
    // First the moment, while the word is still on the screen: its view takes it from there.
    arena.fx('return', 'back', me, { id: b.id, word: b.word } satisfies BackData);
    arena.sendBack(me, b);
  },

  tells: ['back'],
  /** Which word it was comes from my own copy, not from the message. */
  heard(_name, data, side, arena) {
    const { id } = (data ?? {}) as Partial<BackData>;
    const b = typeof id === 'string' ? arena.word(side, id) : undefined;
    return b ? ({ id: b.id, word: b.word } satisfies BackData) : null;
  },

  botWants: (bot) => (nearest(bot)?.flight ?? 0) > 0.35,
} satisfies Partial<PowerUp>;
