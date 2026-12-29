import { expect, test } from 'vitest';
import { SOUNDS } from '../audio/sounds';
import { POWER_UPS } from './registry';
import { POWER_UP_SOUNDS } from './sounds';

test("every power-up has its use sound in the bank, and none takes the place of one of the game's own", () => {
  for (const p of POWER_UPS) expect(POWER_UP_SOUNDS[`${p.id}.use`]).toBe(p.sounds.use);
  expect(Object.keys(POWER_UP_SOUNDS).filter((id) => id in SOUNDS)).toEqual([]);
});

test('they all play as effects, so Effects volume and Mute rule them', () => {
  expect(Object.entries(POWER_UP_SOUNDS).filter(([, s]) => s.bus !== 'effects')).toEqual([]);
});
