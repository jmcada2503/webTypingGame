// SCRAMBLE, the sounds: a bomb whistling across, and a burst whose notes come out in the wrong order.
import { arp, mix, note, zzfx } from '../../../audio/zzfx';
import type { PowerUp } from '../../types';

const sq = (f: number, rel = 0.05, vol = 0.22) => zzfx({ f, rel, vol, shape: 5 });
const saw = (f: number, to: number, rel = 0.06, vol = 0.26) => zzfx({ f, to, sus: 0.02, rel, vol, shape: 2, crush: 0.2 });
const tick = (f: number) => zzfx({ f, rel: 0.035, vol: 0.22, shape: 1 });
const [G5, C6, D6, E6, G6, C7] = [10, 15, 17, 19, 22, 27].map(note);

export const sounds = {
  /** The whistle of the bomb (as long as it flies), over its fizzing fuse. */
  use: { bus: 'effects', render: () => mix([zzfx({ f: 1700, to: 420, sus: 0.5, rel: 0.18, vol: 0.24, shape: 1 })], [zzfx({ f: 900, sus: 0.5, rel: 0.15, vol: 0.1, shape: 4, filter: 2500 })]) },
  /** It burst on me: a crushed boom, then saws tumbling down out of order. */
  boom: {
    bus: 'effects',
    render: () => mix([zzfx({ f: 110, sus: 0.05, rel: 0.38, vol: 0.45, shape: 4, crush: 0.5 })], [arp(0.065, [saw(720, 640), saw(330, 280), saw(560, 480), saw(210, 170), saw(400, 330), saw(130, 60, 0.18)]), 0.06]),
  },
  /** It burst on them: a small far boom, then bright notes climbing out of order. */
  hit: {
    bus: 'effects',
    render: () => mix([zzfx({ f: 140, rel: 0.28, vol: 0.3, shape: 4, crush: 0.3, filter: -2200 })], [arp(0.055, [sq(C6), sq(G5), sq(E6), sq(D6), sq(G6), sq(C7, 0.14)]), 0.06]),
  },
  /** It found no words and waits: tick, tock. */
  wait: { bus: 'effects', voices: 1, render: () => arp(0.16, [tick(1300), tick(900), tick(1300), tick(900)]) },
} satisfies PowerUp['sounds'];
