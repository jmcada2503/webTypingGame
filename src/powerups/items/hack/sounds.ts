// HACK, the sounds: an old modem.
import { arp, mix, zzfx } from '../../../audio/zzfx';
import type { PowerUp } from '../../types';

const sq = (f: number, rel = 0.05, vol = 0.24) => zzfx({ f, rel, vol, shape: 5 });
/** One short burst of data. */
const bit = (f: number, vol = 0.2) => zzfx({ f, sus: 0.018, rel: 0.014, vol, shape: 5, crush: 0.06 });
const DIAL = [1200, 2200, 1200, 1800, 2400, 1500, 2200, 1300, 2600, 1700, 2400, 2900];

export const sounds = {
  /** Both hear it: the modem dials, then the carrier screeches over. */
  use: { bus: 'effects', voices: 2, render: () => mix([arp(0.032, DIAL.map((f) => bit(f)))], [zzfx({ f: 980, to: 1650, sus: 0.14, rel: 0.1, vol: 0.13, shape: 3, trem: 0.6, repeat: 0.03 }), 0.34]) },
  /** I'm hacked: two falling crushed saws, "access denied". */
  hit: { bus: 'effects', voices: 1, render: () => mix([zzfx({ f: 420, to: 90, sus: 0.1, rel: 0.22, vol: 0.36, shape: 2, crush: 0.35 })], [zzfx({ f: 210, to: 60, sus: 0.12, rel: 0.24, vol: 0.34, shape: 2, crush: 0.5 }), 0.17], [zzfx({ f: 300, rel: 0.12, vol: 0.2, shape: 4, crush: 0.4 })]) },
  /** I got in: a quick rising "access granted". */
  breach: { bus: 'effects', voices: 1, render: () => arp(0.05, [sq(784), sq(988), sq(1175), sq(1568), sq(1976, 0.16)]) },
  /** My Attack word is back. */
  restored: { bus: 'effects', voices: 1, render: () => arp(0.07, [sq(659, 0.06), sq(880, 0.06), sq(1319, 0.2)]) },
  /** They can attack again: a small falling blip, quieter. */
  lost: { bus: 'effects', voices: 1, render: () => arp(0.08, [sq(880, 0.05, 0.16), sq(587, 0.05, 0.16), sq(392, 0.1, 0.16)]) },
} satisfies PowerUp['sounds'];
