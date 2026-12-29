// Every sound of the power-ups, for the game's sound bank: `core.*`, and each power-up's own as `<id>.<name>`.
import type { SoundBank } from '../audio/AudioEngine';
import { CORE_SOUNDS } from './coreSounds';
import { POWER_UPS } from './registry';

export const POWER_UP_SOUNDS: SoundBank = {
  ...CORE_SOUNDS,
  ...Object.fromEntries(POWER_UPS.flatMap((p) => Object.entries(p.sounds).map(([name, sound]) => [`${p.id}.${name}`, sound]))),
};
