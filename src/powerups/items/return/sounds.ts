// Return's sounds: a slide that turns around.
import type { SoundDef } from '../../../audio/AudioEngine';
import { arp, mix, note, zzfx } from '../../../audio/zzfx';

const sq = (f: number, rel = 0.05, vol = 0.22) => zzfx({ f, rel, vol, shape: 5 });
const [G5, C6, E6, G6] = [10, 15, 19, 22].map(note);

export const sounds = {
  /** It comes in, stops, and goes: a slide down, a click, a slide up that ends high. */
  use: { bus: 'effects', render: () => mix([zzfx({ f: 900, to: 300, sus: 0.1, rel: 0.04, vol: 0.26, shape: 5 })], [zzfx({ f: 140, rel: 0.07, vol: 0.3, shape: 4, crush: 0.3 }), 0.16], [zzfx({ f: 300, to: 1500, sus: 0.2, rel: 0.1, vol: 0.26, shape: 5, curve: 0.5 }), 0.24]) },
  /** I sent one back. */
  sent: { bus: 'effects', render: () => arp(0.05, [sq(G5), sq(C6), sq(E6), sq(G6, 0.14)]) },
  /** Mine comes back at me. */
  incoming: { bus: 'effects', render: () => arp(0.11, [zzfx({ f: 520, to: 380, sus: 0.05, rel: 0.05, vol: 0.28, shape: 2 }), zzfx({ f: 400, to: 200, sus: 0.08, rel: 0.12, vol: 0.28, shape: 2, crush: 0.2 })]) },
  /** Tab with no word to send back. */
  nothing: { bus: 'effects', render: () => arp(0.09, [sq(300, 0.05, 0.2), sq(220, 0.09, 0.2)]) },
} satisfies Record<string, SoundDef>;
