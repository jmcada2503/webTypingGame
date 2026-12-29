// The rules of the Triple shot: one word in, the same word three times out.
import type { Side } from '../../Arena';
import type { Bullet, PowerUp } from '../../types';

/** What each of the three carries in `data`: an object only they share, and its place among them. */
interface Member {
  volley: object;
  /** 0 left, 1 center, 2 right. */
  place: number;
}

/** Null for any other word. */
export const memberOf = (b: Bullet) => (b.data.volley ? (b.data as unknown as Member) : null);

/** The words of a volley still flying at `side`. */
export const volleyAt = (volley: object, side: Side) => side.bullets.filter((b) => b.data.volley === volley);

/** How many words of `b`'s volley still fly at `side`. */
export function left(b: Bullet, side: Side) {
  const m = memberOf(b);
  return m ? volleyAt(m.volley, side).length : 0;
}

/** The first one that will be typed glows, for the player they fly at: a way to hit back. */
export const modifyShot: NonNullable<PowerUp['modifyShot']> = (shots, _from, to, arena) =>
  shots.flatMap((s) => {
    const volley = {};
    return [0, 1, 2].map((place) => ({ ...s, glow: place === 0 && arena.owns(to), lives: 1, power: 'triple' as const, data: { ...s.data, volley, place } }));
  });

/** Typing the same word again is a bit faster: the fingers know it. */
export const botSlowdown: PowerUp['botSlowdown'] = (bot, task) => {
  if (task.kind !== 'defend' || !memberOf(task.bullet)) return 1;
  return left(task.bullet, bot) < 3 ? 0.8 : 1;
};
