// The look of a word the wave is on its way to: it shakes in place, harder as the wave gets near.
import type { WordLook } from '../../../view/GameViewState';
import type { Arena, Side } from '../../Arena';
import type { Bullet } from '../../types';
import { CHARGE_SECONDS, doomedAt, WAVE_SECONDS } from './rules';

export function doomedLook(b: Bullet, _me: Side, arena: Arena, t: number): Partial<WordLook> | null {
  const at = doomedAt(b);
  if (at === null) return null;
  const near = 1 - Math.min(1, Math.max(0, (at - arena.time) / (CHARGE_SECONDS + WAVE_SECONDS)));
  const amp = 0.04 + 0.14 * near;
  return { dx: Math.sin(t * 71 + at * 9) * amp, dy: Math.sin(t * 83 + at * 5) * amp, rotation: Math.sin(t * 59 + at * 7) * amp * 0.5 };
}
