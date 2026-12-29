import type { FlightRamp } from './types';

/** Online Word bullet flight: 10 s at the start down to 6 s at 1 min (chosen by play-testing). */
export const MATCH_FLIGHT: FlightRamp = { start: 10, end: 6, rampSeconds: 60 };

/** The flight time at Match time `t` (seconds) on a ramp. */
export function flightAt(ramp: FlightRamp, t: number): number {
  const f = Math.min(Math.max(t / ramp.rampSeconds, 0), 1);
  return ramp.start + (ramp.end - ramp.start) * f;
}
