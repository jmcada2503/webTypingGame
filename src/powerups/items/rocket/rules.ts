// The rules of the Rocket: my next Shot has less time to fly.
import { MATCH_FLIGHT, flightAt } from '../../../match/MatchEngine';
import type { Arena, Side } from '../../Arena';
import type { BulletSpec } from '../../types';

/** Its flight time, as a share of the Match's current one. */
const FLIGHT_SHARE = 2 / 3;

/** The shorter flight is set once, not with `flightRate`: whatever stops or slows words does the same to a rocket. */
export const modifyShot = (shots: BulletSpec[], _me: Side, _foe: Side, arena: Arena): BulletSpec[] =>
  shots.map((s) => ({ ...s, flightSeconds: flightAt(MATCH_FLIGHT, arena.time) * FLIGHT_SHARE, power: 'rocket', glow: false }));
