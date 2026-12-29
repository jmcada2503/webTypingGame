// The Shell's sounds: heavy, metal, low. Clamps shut, thuds away, and breaks with a crunch.
import type { SoundDef } from '../../../audio/AudioEngine';
import { arp, mix, note, zzfx } from '../../../audio/zzfx';

const sq = (f: number, rel = 0.05, vol = 0.24) => zzfx({ f, rel, vol, shape: 5 });
/** Two plates meeting: a short hit with a hollow ring. */
const clank = (f: number, vol = 0.3) => mix([zzfx({ f: 160, rel: 0.05, vol, shape: 4, crush: 0.3 })], [zzfx({ f, to: f * 0.94, rel: 0.12, vol: vol * 0.7, shape: 1 })], [zzfx({ f: f * 2.76, rel: 0.05, vol: vol * 0.35, shape: 5 })]);
const crunch = (vol: number, filter = 0) => arp(0.035, [0, 1, 2, 3].map((k) => zzfx({ f: 420 - k * 90, rel: 0.05 + k * 0.02, vol: vol * (1 - k * 0.15), shape: 4, crush: 0.3 + k * 0.1, filter })));

export const sounds = {
  /** The shell clamps shut around the word, plate by plate. Heard by both. */
  use: { bus: 'effects', render: () => arp(0.1, [clank(250, 0.26), clank(330, 0.28), mix([clank(440, 0.34)], [zzfx({ f: 85, rel: 0.2, vol: 0.28, shape: 1 })])]) },
  /** Mine leaves: a heavy thump under a low rising pew. */
  launch: { bus: 'effects', render: () => mix([zzfx({ f: 95, to: 45, sus: 0.05, rel: 0.3, vol: 0.36, shape: 1 })], [zzfx({ f: 180, to: 820, sus: 0.12, rel: 0.22, vol: 0.2, shape: 5, curve: 0.5 }), 0.04], [zzfx({ f: 110, rel: 0.25, vol: 0.22, shape: 4, crush: 0.5, filter: -1600 })]) },
  /** The enemy's leaves: the same weight, falling. */
  incoming: { bus: 'effects', render: () => mix([zzfx({ f: 520, to: 90, sus: 0.15, rel: 0.3, vol: 0.24, shape: 2, crush: 0.25 })], [clank(200, 0.24), 0.08], [clank(160, 0.22), 0.26]) },
  /** I broke the shell: a crunch and two rising notes, not finished: the word is still there. */
  crack: { bus: 'effects', render: () => mix([crunch(0.34)], [arp(0.08, [sq(note(10), 0.05), sq(note(14), 0.12)]), 0.12]) },
  /** The enemy broke mine: the crunch from far away and two falling notes. */
  cracked: { bus: 'effects', render: () => mix([crunch(0.3, -2400)], [arp(0.1, [zzfx({ f: 330, rel: 0.07, vol: 0.2, shape: 2, crush: 0.2 }), zzfx({ f: 220, to: 170, rel: 0.16, vol: 0.22, shape: 2, crush: 0.2 })]), 0.12]) },
} satisfies { use: SoundDef } & Record<string, SoundDef>;
