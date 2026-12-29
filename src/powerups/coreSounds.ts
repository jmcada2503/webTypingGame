// The sounds of winning, dropping and loading a power-up (each power-up brings its own).
import type { SoundDef } from '../audio/AudioEngine';
import { arp, mix, note, zzfx } from '../audio/zzfx';

const sq = (f: number, rel = 0.05, vol = 0.24) => zzfx({ f, rel, vol, shape: 5 });
const tri = (f: number, rel = 0.05, vol = 0.3) => zzfx({ f, rel, vol, shape: 1 });
const [C6, E6, G6, C7, E7] = [15, 19, 22, 27, 31].map(note);

export const CORE_SOUNDS = {
  /** A glowing word appears: a quiet twinkle. */
  'core.glow': { bus: 'effects', voices: 2, render: () => arp(0.04, [tri(C7, 0.05, 0.12), tri(E7, 0.08, 0.12)]) },
  /** A power-up won: a rising arpeggio. */
  'core.won': { bus: 'effects', voices: 2, render: () => arp(0.055, [sq(C6), sq(E6), sq(G6), sq(C7), sq(E7, 0.18)]) },
  /** Both slots full: it falls away, then a double "press it" blip. */
  'core.dropped': { bus: 'effects', voices: 1, render: () => mix([zzfx({ f: 900, to: 200, sus: 0.08, rel: 0.12, vol: 0.28, shape: 5 })], [arp(0.09, [tri(1200, 0.05, 0.28), tri(1200, 0.07, 0.28)]), 0.26]) },
  /** The Attack word is loaded: a charge going up. */
  'core.loaded': { bus: 'effects', voices: 1, render: () => zzfx({ f: 220, to: 900, sus: 0.16, rel: 0.1, vol: 0.2, shape: 5, trem: 0.4, repeat: 0.05 }) },
} satisfies Record<string, SoundDef>;
