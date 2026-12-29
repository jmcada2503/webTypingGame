// SCREEN FLIP, the sounds: everything about it goes round, so every sound swings up and down.
import { arp, mix, note, zzfx } from '../../../audio/zzfx';
import type { PowerUp } from '../../types';

const sq = (f: number, rel = 0.05, vol = 0.24) => zzfx({ f, rel, vol, shape: 5 });

export const sounds = {
  /** The arrows leave, spinning: a fast up-down-up warble that climbs. */
  use: { bus: 'effects', render: () => mix([arp(0.045, [0, 7, 3, 10, 6, 13, 9, 16].map((n) => sq(note(n), 0.045, 0.22)))], [zzfx({ f: 300, to: 900, sus: 0.2, rel: 0.14, vol: 0.14, shape: 1 })]) },
  /** My view goes over: a falling saw, a thud, and two wobbles as it settles. */
  turned: {
    bus: 'effects',
    render: () =>
      mix(
        [zzfx({ f: 760, to: 70, sus: 0.1, rel: 0.2, vol: 0.34, shape: 2, crush: 0.2 })],
        [zzfx({ f: 80, sus: 0.03, rel: 0.16, vol: 0.34, shape: 4, crush: 0.5 }), 0.25],
        [zzfx({ f: 150, to: 230, rel: 0.12, vol: 0.26, shape: 2, crush: 0.3 }), 0.33],
        [zzfx({ f: 170, to: 110, rel: 0.14, vol: 0.2, shape: 2, crush: 0.3 }), 0.46],
      ),
  },
  /** The Enemy ship goes over: a cheeky arpeggio up. */
  gotThem: { bus: 'effects', render: () => arp(0.06, [sq(note(10)), sq(note(6)), sq(note(15)), sq(note(11)), sq(note(22), 0.12, 0.26)]) },
  /** My view comes back: a rising slide and a click into place. */
  back: { bus: 'effects', render: () => mix([zzfx({ f: 260, to: 1040, sus: 0.08, rel: 0.16, vol: 0.24, shape: 5, curve: 0.5 })], [sq(note(15), 0.05), 0.24], [sq(note(22), 0.1), 0.3]) },
} satisfies PowerUp['sounds'];
