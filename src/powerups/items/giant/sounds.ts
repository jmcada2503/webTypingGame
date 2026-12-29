// The sounds of the Giant word: low, slow and heavy.
import { arp, mix, note, zzfx } from '../../../audio/zzfx';
import type { PowerUp } from '../../types';

const sq = (f: number, rel = 0.05, vol = 0.22) => zzfx({ f, rel, vol, shape: 5 });
const saw = (f: number, to: number, sus: number, rel: number, vol: number, crush = 0.3) => zzfx({ f, to, sus, rel, vol, shape: 2, crush });
const boom = (f: number, rel: number, vol: number, filter = -1600) => zzfx({ f, sus: 0.05, rel, vol, shape: 4, crush: 0.5, filter });
const [G4, C5, E5, G5, C6, E6, G6] = [-2, 3, 7, 10, 15, 19, 22].map(note);

export const sounds: PowerUp['sounds'] = {
  /** The boss horn: DUN, DUN, DUUUN, over a launch blast. */
  use: {
    bus: 'effects',
    voices: 2,
    render: () => mix([saw(98, 92, 0.08, 0.05, 0.3), 0], [saw(98, 92, 0.08, 0.05, 0.3), 0.17], [saw(73, 52, 0.28, 0.28, 0.36), 0.34], [zzfx({ f: 147, to: 104, sus: 0.26, rel: 0.26, vol: 0.14, shape: 5 }), 0.34], [boom(70, 0.5, 0.3), 0.34]),
  },
  /** While it hangs over the Enemy ship: a low, quiet rumble. */
  rumble: { bus: 'effects', voices: 1, pitchJitter: 0.06, render: () => mix([zzfx({ f: 46, to: 38, att: 0.2, sus: 0.3, rel: 0.45, vol: 0.2, shape: 1, trem: 0.5, repeat: 0.09 })], [zzfx({ f: 40, att: 0.2, sus: 0.2, rel: 0.5, vol: 0.13, shape: 4, crush: 0.7, filter: -700 })]) },
  /** It comes down. */
  fall: { bus: 'effects', voices: 1, render: () => mix([zzfx({ f: 1100, to: 130, att: 0.05, sus: 0.7, rel: 0.25, vol: 0.2, shape: 2, crush: 0.15 })], [zzfx({ f: 60, to: 110, att: 0.5, sus: 0.3, rel: 0.2, vol: 0.2, shape: 4, crush: 0.6, filter: -900 })]) },
  /** I typed it: a big explosion in three blasts and a fanfare on top. */
  broken: { bus: 'effects', voices: 1, render: () => mix([boom(160, 0.3, 0.32)], [boom(110, 0.35, 0.3), 0.12], [boom(70, 0.55, 0.32), 0.26], [arp(0.06, [sq(G4), sq(C5), sq(E5), sq(G5), sq(C6), sq(E6), sq(G6, 0.25)]), 0.08]) },
  /** It crashed onto me. */
  crash: { bus: 'effects', voices: 1, render: () => mix([boom(60, 0.8, 0.42, -1100)], [saw(200, 30, 0.2, 0.5, 0.32, 0.5)], [saw(120, 25, 0.15, 0.45, 0.28, 0.5), 0.22]) },
  /** Mine crashed onto them. */
  hit: { bus: 'effects', voices: 1, render: () => mix([boom(80, 0.6, 0.34)], [boom(60, 0.5, 0.3), 0.18], [arp(0.09, [sq(G5, 0.06), sq(C6, 0.06), sq(G5, 0.06), sq(C6, 0.06), sq(E6, 0.22)]), 0.1]) },
};
