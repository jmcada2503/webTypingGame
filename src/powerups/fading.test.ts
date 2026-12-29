import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../words/wordLists';
import { Arena, type Side } from './Arena';
import { POWER_UPS } from './registry';
import type { PowerUpId } from './types';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});
const N = 20_000;
function share(d: Arena, side: Side, id: PowerUpId) {
  let n = 0;
  for (let i = 0; i < N; i++) if (d.roll(side) === id) n++;
  return n / N;
}
/** Both on 2 Lives of 3 against 3: behind, and no last-Life rule. */
const behind = (d: Arena, side: Side) => {
  side.lives = 2;
  d.other(side).lives = 3;
};

describe('a strong power-up I use gets rarer for me', () => {
  test.each(['bigbang', 'freeze', 'giant', 'triple'] as const)('%s: about half as likely each time, only for me', (id) => {
    const d = new Arena({ list, powerUps: POWER_UPS });
    behind(d, d.me);
    const first = share(d, d.me, id);
    d.me.used.set(id, 1);
    const second = share(d, d.me, id);
    d.me.used.set(id, 2);
    const third = share(d, d.me, id);
    expect(second / first).toBeGreaterThan(0.4);
    expect(second / first).toBeLessThan(0.65);
    expect(third / second).toBeGreaterThan(0.35);
    expect(third / second).toBeLessThan(0.7);
    behind(d, d.foe);
    expect(share(d, d.foe, id)).toBeCloseTo(first, 1);
  });

  test('a rescue too: the second Big Bang is about half as likely', () => {
    const d = new Arena({ list, powerUps: POWER_UPS });
    behind(d, d.me);
    for (const word of ['planet', 'river', 'garden']) d.sendBullet(d.me, { word });
    expect(share(d, d.me, 'bigbang')).toBeGreaterThan(0.55);
    d.me.used.set('bigbang', 1);
    const second = share(d, d.me, 'bigbang');
    expect(second).toBeGreaterThan(0.25);
    expect(second).toBeLessThan(0.38);
  });

  test('using it is what counts, not winning it; the light and medium ones never get rarer', () => {
    const d = new Arena({ list, powerUps: POWER_UPS });
    behind(d, d.me);
    const before = share(d, d.me, 'freeze');
    d.win(d.me, 'freeze');
    expect(share(d, d.me, 'freeze')).toBeCloseTo(before, 1);
    const ink = share(d, d.me, 'ink');
    d.me.used.set('ink', 4);
    expect(share(d, d.me, 'ink')).toBeCloseTo(ink, 1);
  });
});
