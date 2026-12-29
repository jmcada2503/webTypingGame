// The Shield's sounds: round and glassy, and a crunch when it breaks.
import type { SoundDef } from '../../../audio/AudioEngine';
import { arp, mix, note, zzfx } from '../../../audio/zzfx';

const sq = (f: number, rel = 0.05, vol = 0.22) => zzfx({ f, rel, vol, shape: 5 });
const [G5, C6, D6, G6] = [note(10), note(15), note(17), note(22)];

export const sounds = {
  /** The bubble inflates: a round swell going up, then it closes with a glassy "ting". */
  use: { bus: 'effects', render: () => mix([zzfx({ f: 130, to: 620, att: 0.06, sus: 0.2, rel: 0.12, vol: 0.34, shape: 1, repeat: 0.05, trem: 0.35 })], [arp(0.05, [sq(G5), sq(C6), sq(D6), sq(G6, 0.22, 0.24)]), 0.2]) },
  /** Mine stopped a word: it breaks with a crunch, then three happy notes up. */
  saved: { bus: 'effects', render: () => mix([zzfx({ f: 500, rel: 0.16, vol: 0.32, shape: 4, crush: 0.2 })], [zzfx({ f: 180, to: 60, rel: 0.22, vol: 0.26, shape: 1 }), 0.02], [arp(0.055, [sq(G5), sq(D6), sq(G6, 0.14)]), 0.08]) },
  /** Theirs stopped mine: the same crunch, then the notes fall. */
  blocked: { bus: 'effects', render: () => mix([zzfx({ f: 500, rel: 0.16, vol: 0.28, shape: 4, crush: 0.2 })], [arp(0.06, [sq(G6, 0.05, 0.18), sq(D6, 0.05, 0.16), sq(G5, 0.12, 0.15)]), 0.06], [zzfx({ f: 180, to: 60, rel: 0.22, vol: 0.24, shape: 1 }), 0.02]) },
} satisfies Record<string, SoundDef>;
