// The rules of the Giant word: one long, slow word that takes 2 Lives.
import { flightAt, MATCH_FLIGHT } from '../../../match/MatchEngine';
import type { Arena, Side } from '../../Arena';
import type { Bullet } from '../../types';

const LIVES = 2;
/** x the normal flight time. */
const SLOWER = 1.7;
const LETTERS = { min: 12, max: 14 };
/** How fast a waiting Giant word moves up when the first one is gone (places per second). */
const LANE_SPEED = 2;

/** By the Lives it takes: other power-ups may change `power` and `data`. */
export const isGiant = (b: Bullet) => b.power === 'giant' || b.lives >= LIVES;

const giantsAt = (side: Side) => side.bullets.filter(isGiant);
export const giantFliesAt = (side: Side) => giantsAt(side).length > 0;

export function sendGiant(me: Side, to: Side, arena: Arena) {
  if (!arena.owns(me)) return; // the word is picked by the browser of the player who sends it
  const taken = new Set([...to.bullets.map((b) => b.word), to.attackWord]);
  const words = arena.list.long.filter((w) => {
    const n = [...w].length;
    return n >= LETTERS.min && n <= LETTERS.max && !taken.has(w);
  });
  const word = words[Math.floor(arena.random() * words.length)];
  if (!word) return; // can't happen with the real lists (hundreds of these words)
  arena.sendBullet(to, { word, power: 'giant', lives: LIVES, flightSeconds: SLOWER * flightAt(MATCH_FLIGHT, arena.time) });
}

/** Where each Giant word waits. Only a matter of drawing, so it is not in the word's `data` and is never sent. */
const lanes = new WeakMap<Bullet, number>();

/** 0 = the first Giant word flying at a side, 1 = the one waiting behind it, in between while it moves up. */
export const laneOf = (b: Bullet) => lanes.get(b) ?? 0;

/** A new one waits behind the others; when the first one is gone the next one moves up, smoothly. */
export function updateLanes(dt: number, arena: Arena) {
  for (const side of [arena.me, arena.foe])
    giantsAt(side).forEach((b, place) => {
      const lane = lanes.get(b) ?? place;
      const step = place - lane;
      lanes.set(b, lane + Math.sign(step) * Math.min(Math.abs(step), dt * LANE_SPEED));
    });
}
