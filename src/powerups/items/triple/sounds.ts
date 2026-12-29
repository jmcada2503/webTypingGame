// The Triple shot's sounds. Everything comes in threes.
import type { SoundDef } from '../../../audio/AudioEngine';
import { arp, mix, note, zzfx } from '../../../audio/zzfx';

const sq = (f: number, rel = 0.05, vol = 0.24) => zzfx({ f, rel, vol, shape: 5 });
const [A5, C6, E6, G6, C7] = [12, 15, 19, 22, 27].map(note);

/** A shell going into the barrel: a crushed click with a pitch. */
const click = (f: number) => mix([zzfx({ f: 260, rel: 0.035, vol: 0.28, shape: 4, crush: 0.2 })], [sq(f, 0.04, 0.2), 0.012]);
const pew = (f: number) => mix([zzfx({ f, to: f * 4, sus: 0.03, rel: 0.09, vol: 0.24, shape: 5, curve: 0.5 })], [zzfx({ f: 140, rel: 0.1, vol: 0.2, shape: 4, crush: 0.4, filter: -2200 })]);
const pow = (f: number) => mix([zzfx({ f, to: f * 0.28, sus: 0.04, rel: 0.12, vol: 0.3, shape: 2, crush: 0.15 })], [zzfx({ f: 110, rel: 0.12, vol: 0.24, shape: 4, crush: 0.5, filter: -1800 })]);

export const sounds = {
  /** Chk, chk, chk: three shells loaded, each higher. */
  use: { bus: 'effects', voices: 2, render: () => arp(0.1, [click(A5 / 2), click(C6 / 2), mix([click(E6 / 2)], [sq(E6, 0.16, 0.2), 0.03])]) },
  /** Mine leaves: three rising pews, each higher. */
  fire: { bus: 'effects', voices: 2, render: () => arp(0.08, [pew(330), pew(415), pew(520)]) },
  /** Theirs comes: three falling blasts, each lower. */
  volley: { bus: 'effects', voices: 2, render: () => arp(0.1, [pow(980), pow(820), pow(660)]) },
  /** I typed one: as many blips as there are left, then the reward for all three. */
  two: { bus: 'effects', voices: 2, render: () => arp(0.09, [sq(C6), sq(C6, 0.07)]) },
  one: { bus: 'effects', voices: 2, render: () => sq(E6, 0.1) },
  clear: { bus: 'effects', voices: 2, render: () => arp(0.055, [sq(C6), sq(E6), sq(G6), sq(C7, 0.18)]) },
} satisfies Record<string, SoundDef>;
