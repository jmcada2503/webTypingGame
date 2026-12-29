// EXTRA LIFE, the sounds: hammering in rhythm (`use`), then a bonk and a rising arpeggio when the lamp lights (`fixed`,
// played by the view at that moment, so a pause or a hit in the middle keeps sound and picture together).
import { arp, mix, note, zzfx } from '../../../audio/zzfx';
import type { PowerUp } from '../../types';
import { HITS } from './timing';

const sq = (semis: number, rel = 0.05, vol = 0.24) => zzfx({ f: note(semis), rel, vol, shape: 5 });
/** One blow: a metal ring over a short thud. The two workers have different hammers. */
const clank = (f: number) => mix([zzfx({ f, to: f * 0.9, rel: 0.07, vol: 0.2, shape: 1 })], [zzfx({ f: f * 1.51, rel: 0.03, vol: 0.09, shape: 5 })], [zzfx({ f: 180, rel: 0.04, vol: 0.26, shape: 4, crush: 0.2 })]);
/** Little boots running in. */
const steps = arp(0.05, [0, 1, 2, 3, 4, 5].map((i) => zzfx({ f: i % 2 ? 320 : 260, rel: 0.02, vol: 0.12, shape: 1 })));
/** The boss lands on the lamp: boing. */
const bonk = mix([zzfx({ f: 130, to: 60, rel: 0.12, vol: 0.34, shape: 1 })], [zzfx({ f: 240, to: 620, sus: 0.03, rel: 0.09, vol: 0.16, shape: 5 })]);

export const sounds = {
  use: { bus: 'effects', voices: 2, render: () => mix([steps], ...HITS.map((at, i): [Float32Array, number] => [clank(i % 2 ? 1180 : 1570), at])) },
  // C E G C E G: up the major chord, the last one rings.
  fixed: { bus: 'effects', voices: 2, render: () => mix([bonk], [arp(0.06, [sq(3), sq(7), sq(10), sq(15), sq(19), sq(22, 0.24)]), 0.07]) },
  /** Nothing was broken: two short blips, "all fine". */
  fine: { bus: 'effects', voices: 2, render: () => arp(0.1, [sq(10, 0.05, 0.2), sq(15, 0.12, 0.2)]) },
} satisfies PowerUp['sounds'];
