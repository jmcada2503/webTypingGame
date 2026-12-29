// INK, the sounds: wet blips and splats in the game's chiptune style.
import { arp, mix, note, zzfx } from '../../../audio/zzfx';
import type { PowerUp } from '../../types';

const sq = (f: number, rel = 0.05, vol = 0.2) => zzfx({ f, rel, vol, shape: 5 });
const drip = (f: number, vol = 0.2) => zzfx({ f, to: f * 1.9, rel: 0.05, vol, shape: 1 });
const [G5, B5, D6, G6] = [10, 14, 17, 22].map(note);

export const sounds = {
  /** Both hear it: a mouthful of ink is spat out, a gulp going up and a puff. */
  use: {
    bus: 'effects',
    voices: 2,
    render: () => mix([zzfx({ f: 130, to: 620, sus: 0.1, rel: 0.12, vol: 0.32, shape: 1, trem: 0.5, repeat: 0.04 })], [zzfx({ f: 240, rel: 0.16, vol: 0.24, shape: 4, crush: 0.3, filter: -1800 }), 0.16]),
  },
  /** It bursts on MY screen: a heavy crushed splat, a falling saw, and drips. */
  splat: {
    bus: 'effects',
    voices: 2,
    render: () => mix([zzfx({ f: 110, sus: 0.05, rel: 0.32, vol: 0.45, shape: 4, crush: 0.5, filter: -2400 })], [zzfx({ f: 420, to: 60, sus: 0.06, rel: 0.24, vol: 0.32, shape: 2, crush: 0.3 })], [drip(300), 0.4], [drip(240, 0.17), 0.52], [drip(360, 0.14), 0.68]),
  },
  /** It bursts on the Enemy ship: a smaller splat and a bright rising arpeggio. */
  hit: {
    bus: 'effects',
    voices: 2,
    render: () => mix([zzfx({ f: 160, rel: 0.22, vol: 0.28, shape: 4, crush: 0.4, filter: -2200 })], [arp(0.05, [sq(G5), sq(B5), sq(D6), sq(G6, 0.12)]), 0.06]),
  },
  /** My screen is running clear: drips going up. */
  clear: { bus: 'effects', voices: 1, render: () => arp(0.09, [drip(420), drip(560), drip(750), drip(1000, 0.18)]) },
} satisfies PowerUp['sounds'];
