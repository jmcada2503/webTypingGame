// INK, the rules: a blob flies at the opponent, bursts, covers their sky and drips away. It is only a timer, so both
// browsers run it by themselves; the shapes may differ between the two screens.
import type { Side } from '../../Arena';
import type { Effect, PowerUp } from '../../types';

/** Seconds the blob flies, the sky stays inked (the clearing included), and the ink takes to slide away. */
export const FLY = 0.5;
export const COVER = 3.4;
export const CLEAR = 2.2;
/** The computer defends this much slower while it can't see. */
const BOT_SLOW = 3;

export interface InkData {
  /** Seconds since the last blob burst; null = none has yet. */
  age: number | null;
  /** Shape of the current blots. */
  seed: number;
  /** Seconds until each blob still in the air bursts. */
  blobs: number[];
}

export const inkOn = (side: Side) => side.effects.get('ink') as (Effect & { data: InkData }) | undefined;

/** How far the ink has dripped away: 0 = not yet, 1 = gone. */
export const meltOf = (age: number) => Math.min(1, Math.max(0, (age - (COVER - CLEAR)) / CLEAR));

/** How covered a side's sky is, 0 to 1. */
export function coverOf(side: Side) {
  const age = inkOn(side)?.data.age ?? null;
  return age === null ? 0 : 1 - meltOf(age);
}

export const rules = {
  use(_me, foe, arena) {
    const on = inkOn(foe);
    if (!on) return arena.startEffect(foe, 'ink', FLY + COVER, { age: null, seed: 0, blobs: [FLY] } satisfies InkData);
    on.data.blobs.push(FLY);
    on.left = on.total = FLY + COVER; // long enough for this blob to land, whatever is left of the old ink
  },

  update(dt, arena) {
    for (const side of [arena.me, arena.foe]) {
      const on = inkOn(side);
      if (!on) continue;
      const { data } = on;
      if (data.age !== null) data.age += dt;
      const blobs = data.blobs.map((s) => s - dt);
      data.blobs = blobs.filter((s) => s > 0);
      if (data.blobs.length === blobs.length) continue;
      data.age = 0;
      data.seed = 1 + Math.floor(arena.random() * 2 ** 30);
      on.left = on.total = COVER + (data.blobs.at(-1) ?? 0);
      arena.fx('ink', 'splat', side);
    }
  },

  botSlowdown: (bot, task) => (task.kind === 'defend' ? 1 + (BOT_SLOW - 1) * coverOf(bot) : 1),
  botWants: (_bot, foe) => foe.bullets.length > 0,
} satisfies Partial<PowerUp>;
