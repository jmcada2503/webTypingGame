import { describe, expect, test } from 'vitest';
import { ICON_SIZE, ICONS } from './icons';
import { POWER_UP_IDS } from './types';

test.each(POWER_UP_IDS)('the picture of %s has the right size, known colors and fills its space', (id) => {
  const { pixels, colors } = ICONS[id];
  expect(pixels).toHaveLength(ICON_SIZE);
  for (const line of pixels) expect(line).toHaveLength(ICON_SIZE);
  const letters = [...pixels.join('')].filter((c) => c !== '.');
  for (const c of new Set(letters)) expect(colors[c]).toMatch(/^#[0-9a-f]{6}$/);
  // Solid enough to be seen without looking at it.
  expect(letters.length).toBeGreaterThan(ICON_SIZE ** 2 * 0.35);
});

describe('no two can be confused', () => {
  const pairs = POWER_UP_IDS.flatMap((a, i) => POWER_UP_IDS.slice(i + 1).map((b) => [a, b] as const));
  test.each(pairs)('%s and %s', (a, b) => {
    const [x, y] = [a, b].map((id) => ICONS[id].pixels.join(''));
    const different = [...x].filter((c, i) => c !== y[i]).length;
    expect(different / x.length).toBeGreaterThan(0.4);
  });
});
