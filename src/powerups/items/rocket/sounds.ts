// The Rocket's sounds. Its own character: a burning engine (crushed noise) under a sliding square.
import type { SoundDef } from '../../../audio/AudioEngine';
import { arp, mix, note, zzfx } from '../../../audio/zzfx';

const sq = (f: number, rel = 0.05, vol = 0.22) => zzfx({ f, rel, vol, shape: 5 });
/** The engine: a rumble of noise that swells and dies. */
const engine = (seconds: number, vol: number, filter = -1600) => zzfx({ f: 95, att: seconds * 0.25, sus: seconds * 0.3, rel: seconds * 0.45, vol, shape: 4, crush: 0.5, filter });

export const sounds = {
  /** Loaded on the Attack word: two clunks, then the engine warms up. */
  use: {
    bus: 'effects',
    voices: 2,
    render: () => mix([zzfx({ f: 130, to: 70, rel: 0.07, vol: 0.35, shape: 2, crush: 0.3 })], [zzfx({ f: 190, to: 90, rel: 0.07, vol: 0.35, shape: 2, crush: 0.3 }), 0.12], [engine(0.5, 0.3), 0.2], [zzfx({ f: 110, to: 520, sus: 0.3, rel: 0.1, vol: 0.16, shape: 5, curve: 0.5 }), 0.24]),
  },
  /** Mine leaves: a blast, a long roar and a rising whistle. */
  launch: {
    bus: 'effects',
    voices: 2,
    render: () => mix([zzfx({ f: 70, sus: 0.05, rel: 0.3, vol: 0.4, shape: 4, crush: 0.6 })], [engine(0.95, 0.34, -2400)], [zzfx({ f: 220, to: 2300, sus: 0.45, rel: 0.35, vol: 0.18, shape: 5, curve: 0.5 }), 0.06]),
  },
  /** One comes at me: a siren of two falling saws over its roar. */
  incoming: {
    bus: 'effects',
    voices: 2,
    render: () => mix([engine(0.85, 0.28)], [zzfx({ f: 1500, to: 420, sus: 0.16, rel: 0.12, vol: 0.24, shape: 2, crush: 0.15 })], [zzfx({ f: 1500, to: 260, sus: 0.24, rel: 0.2, vol: 0.26, shape: 2, crush: 0.15 }), 0.32]),
  },
  /** I typed it in time: it bursts like a firework. */
  burst: {
    bus: 'effects',
    voices: 3,
    render: () => mix([zzfx({ f: 210, rel: 0.25, vol: 0.28, shape: 4, crush: 0.35 })], [arp(0.045, [sq(note(10)), sq(note(15)), sq(note(19)), sq(note(22)), sq(note(27), 0.14)]), 0.04], [zzfx({ f: 900, rel: 0.1, vol: 0.12, shape: 4 }), 0.28]),
  },
  /** Mine hit the Enemy ship: a bigger blast under the normal hit. */
  boom: {
    bus: 'effects',
    voices: 2,
    render: () => mix([zzfx({ f: 60, sus: 0.1, rel: 0.7, vol: 0.42, shape: 4, crush: 0.6, filter: -1500 })], [zzfx({ f: 200, to: 45, sus: 0.05, rel: 0.4, vol: 0.25, shape: 5 })]),
  },
} satisfies Record<string, SoundDef> & { use: SoundDef };
