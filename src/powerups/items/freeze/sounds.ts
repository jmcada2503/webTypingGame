// FREEZE, the sounds: thin, high and glassy.
import { arp, mix, note, zzfx } from '../../../audio/zzfx';
import type { PowerUp } from '../../types';

const sq = (f: number, rel = 0.05, vol = 0.16) => zzfx({ f, rel, vol, shape: 5, curve: 0.5 });
const tri = (f: number, rel = 0.05, vol = 0.24) => zzfx({ f, rel, vol, shape: 1 });
/** A splinter of ice: a very short high click of noise. */
const chip = (vol = 0.25, rel = 0.03) => zzfx({ f: 900, rel, vol, shape: 4, filter: 2500 });
const [E6, G6, B6, D7, E7, G7, B7] = [19, 22, 26, 29, 31, 34, 38].map(note);

export const sounds = {
  /** The cold wave: wind rushing up, then everything rings and locks. */
  use: {
    bus: 'effects',
    voices: 2,
    render: () =>
      mix(
        [zzfx({ f: 300, att: 0.25, sus: 0.1, rel: 0.25, vol: 0.2, shape: 4, filter: 1800 })],
        [zzfx({ f: 260, to: 2100, sus: 0.22, rel: 0.12, vol: 0.13, shape: 5, curve: 0.5 })],
        [arp(0.045, [sq(E6), sq(G6), sq(B6), sq(D7), sq(E7), sq(G7, 0.3, 0.14)]), 0.2],
        [tri(B7, 0.45, 0.12), 0.45],
      ),
  },
  /** The ice closes around one word. */
  snap: { bus: 'effects', voices: 3, pitchJitter: 0.06, render: () => mix([chip(0.2)], [arp(0.03, [tri(E7, 0.04, 0.16), tri(B7, 0.09, 0.14)]), 0.01]) },
  /** I typed a frozen word: a pane of glass breaks and the pieces ring. */
  shatter: {
    bus: 'effects',
    voices: 4,
    pitchJitter: 0.04,
    render: () =>
      mix(
        [zzfx({ f: 700, sus: 0.03, rel: 0.2, vol: 0.32, shape: 4, crush: 0.1, filter: 1500 })],
        [arp(0.035, [tri(G7, 0.06), tri(D7, 0.06), tri(B7, 0.08), tri(E7, 0.06), tri(G7, 0.14, 0.16)]), 0.02],
        [chip(0.2), 0.12],
        [chip(0.14), 0.19],
      ),
  },
  /** The last second: it cracks, faster and faster. */
  crack: {
    bus: 'effects',
    voices: 1,
    render: () => mix(...[0, 0.24, 0.44, 0.6, 0.72, 0.81, 0.88].map((at, i): [Float32Array, number] => [mix([chip(0.3, 0.035)], [zzfx({ f: 520 - i * 40, to: 160, rel: 0.05, vol: 0.2, shape: 2, crush: 0.2 })]), at])),
  },
  /** My ice is gone, the words move again: it slumps down. */
  melt: {
    bus: 'effects',
    voices: 1,
    render: () => mix([zzfx({ f: 1300, to: 150, sus: 0.12, rel: 0.25, vol: 0.22, shape: 2, crush: 0.15 })], [zzfx({ f: 200, rel: 0.25, vol: 0.2, shape: 4, crush: 0.3, filter: -1800 }), 0.12]),
  },
  /** The enemy's ice is gone, my words fly again. */
  thaw: { bus: 'effects', voices: 1, render: () => mix([chip(0.16)], [arp(0.05, [sq(E6, 0.05, 0.14), sq(B6, 0.05, 0.14), sq(E7, 0.12, 0.14)]), 0.03]) },
} satisfies PowerUp['sounds'];
