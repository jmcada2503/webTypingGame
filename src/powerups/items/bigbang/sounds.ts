// Big Bang's sounds: a storm that rolls away.
import type { SoundDef } from '../../../audio/AudioEngine';
import { arp, mix, note, zzfx } from '../../../audio/zzfx';
import { CHARGE_SECONDS } from './rules';

const sq = (f: number, rel: number, vol: number) => zzfx({ f, rel, vol, shape: 5 });
const [G5, C6, E6, G6, C7] = [10, 15, 19, 22, 27].map(note);

export const sounds = {
  /** Long, not loud (no louder than `shotHit`): a deep charge going up, the burst exactly when the wave leaves, and a long rumble rolling away with it. */
  use: {
    bus: 'effects',
    voices: 2,
    render: () =>
      mix(
        [zzfx({ f: 45, to: 240, att: 0.12, sus: CHARGE_SECONDS - 0.14, rel: 0.02, vol: 0.17, shape: 2, crush: 0.15, trem: 0.5, repeat: 0.04 })],
        [zzfx({ f: 80, sus: 0.1, rel: 0.75, vol: 0.21, shape: 4, crush: 0.6 }), CHARGE_SECONDS],
        [zzfx({ f: 210, to: 28, sus: 0.12, rel: 0.6, vol: 0.17, shape: 2, crush: 0.3 }), CHARGE_SECONDS],
        [zzfx({ f: 60, to: 30, sus: 0.2, rel: 0.95, vol: 0.11, shape: 1 }), CHARGE_SECONDS],
      ),
  },
  /** The sky is clear (mine): a bright climb after the storm. */
  clear: { bus: 'effects', voices: 1, render: () => arp(0.06, [sq(G5, 0.05, 0.16), sq(C6, 0.05, 0.17), sq(E6, 0.05, 0.18), sq(G6, 0.05, 0.19), sq(C7, 0.22, 0.2)]) },
  /** My words are gone (the enemy's): two sad steps down. */
  gone: { bus: 'effects', voices: 1, render: () => arp(0.14, [zzfx({ f: 330, to: 240, sus: 0.05, rel: 0.07, vol: 0.26, shape: 2, crush: 0.2 }), zzfx({ f: 220, to: 70, sus: 0.08, rel: 0.24, vol: 0.28, shape: 2, crush: 0.3 })]) },
} satisfies Record<string, SoundDef>;
