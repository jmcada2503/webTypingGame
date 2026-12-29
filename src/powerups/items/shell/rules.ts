// The rules of the Shell: the word survives the first typing, without its shell.
import type { Arena, Side } from '../../Arena';
import type { Bullet, BulletSpec } from '../../types';

/** Match time and Flight of the word when its shell cracked. */
interface Crack {
  at: number;
  flight: number;
}
/** Kept beside the word, not in its `data`: that travels with a word sent back, and the other browser has its own clock. */
const cracks = new WeakMap<Bullet, Crack>();

export const isArmored = (b: Bullet) => b.data.shell === 'on';

/** Seconds since its shell cracked here, and its Flight then; or null. */
export function crackOf(b: Bullet, arena: Arena) {
  const crack = cracks.get(b);
  return crack ? { age: arena.time - crack.at, flight: crack.flight } : null;
}

export const modifyShot = (shots: BulletSpec[]): BulletSpec[] =>
  shots.map((s) => ({ ...s, power: 'shell', glow: false, data: { ...s.data, shell: 'on' } }));

export function absorb(b: Bullet, _side: Side, arena: Arena): boolean {
  if (!isArmored(b)) return false;
  b.data.shell = 'cracked';
  cracks.set(b, { at: arena.time, flight: b.flight });
  return true;
}
