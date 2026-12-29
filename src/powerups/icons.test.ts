import { expect, test } from 'vitest';
import { ICON, ICONS } from './icons';
import { POWER_UP_IDS } from './types';

test('every power-up has its own icon, of the right size and without a word in it', () => {
  for (const id of POWER_UP_IDS) {
    expect(ICONS[id]).toHaveLength(ICON.rows);
    for (const line of ICONS[id]) {
      expect(line).toHaveLength(ICON.cols);
      expect(line).not.toMatch(/[a-z]{2}/i);
    }
  }
  expect(new Set(Object.values(ICONS).map((i) => i.join('\n'))).size).toBe(POWER_UP_IDS.length);
});
