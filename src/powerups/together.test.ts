import { beforeAll, describe, expect, test } from 'vitest';
import { flightAt, MATCH_FLIGHT } from '../match/flight';
import { loadWordList, type WordList } from '../words/wordLists';
import { Arena } from './Arena';
import { POWER_UPS } from './registry';
import type { Bullet, PowerUpId } from './types';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});
const arena = (ids?: PowerUpId[]) => new Arena({ list, powerUps: ids ? POWER_UPS.filter((p) => ids.includes(p.id)) : POWER_UPS });
const run = (d: Arena, s: number) => {
  for (let i = 0; i < s * 60; i++) d.update(1 / 60);
};
const land = (d: Arena, b: Bullet) => {
  b.flight = 0.999;
  run(d, 0.3);
};

describe('a Shield stops the other power-ups’ words, and nothing comes back', () => {
  test.each(['giant', 'shell', 'rocket', 'scramble'] as const)('%s', (id) => {
    const d = arena();
    d.use(d.me, 'shield');
    if (id !== 'scramble') d.use(d.foe, id);
    if (id !== 'giant') d.submit(d.foe, d.foe.attackWord);
    if (id === 'scramble') d.use(d.foe, id);
    run(d, 1);
    land(d, d.me.bullets[0]);
    expect([d.me.lives, d.me.bullets.length, d.foe.bullets.length]).toEqual([3, 0, 0]);
  });

  test('only the first of a Triple shot is stopped', () => {
    const d = arena();
    d.use(d.me, 'shield');
    d.use(d.foe, 'triple');
    d.submit(d.foe, d.foe.attackWord);
    for (const b of d.me.bullets) b.flight = 0.999;
    run(d, 0.3);
    expect(d.me.lives).toBe(1);
    expect(d.foe.bullets).toEqual([]);
  });
});

test('Freeze holds a Giant word and a rocket, Big Bang destroys them', () => {
  const d = arena();
  d.use(d.foe, 'giant');
  d.use(d.foe, 'rocket');
  d.submit(d.foe, d.foe.attackWord);
  run(d, 2);
  d.use(d.me, 'freeze');
  run(d, 0.2);
  const before = d.me.bullets.map((b) => b.flight);
  run(d, 2);
  expect(d.me.bullets.map((b) => b.flight)).toEqual(before);
  d.use(d.me, 'bigbang');
  run(d, 1.5);
  expect(d.me.bullets).toEqual([]);
});

test('typing a glowing word when nothing can be won gives nothing and breaks nothing', () => {
  const d = arena(['shield']);
  d.use(d.me, 'shield');
  d.sendBullet(d.me, { word: 'planet', glow: true });
  expect(() => d.submit(d.me, 'planet')).not.toThrow();
  expect(d.me.slots).toEqual([]);
});

describe('a Giant word sent back stays as slow as it was: there is time to type it', () => {
  test.each(['return', 'bigbang'] as const)('by %s', (id) => {
    const d = arena();
    run(d, 70); // words fly at their fastest by now
    d.use(d.foe, 'giant');
    const slowness = d.me.bullets[0].flightSeconds / flightAt(MATCH_FLIGHT, d.time);
    run(d, 1);
    d.use(d.me, id);
    run(d, 1.5);
    const back = d.foe.bullets.find((b) => b.lives === 2)!;
    expect(slowness).toBeGreaterThan(1.5);
    expect(back.flightSeconds / flightAt(MATCH_FLIGHT, d.time)).toBeCloseTo(slowness, 1);
  });

  test('a rocket sent back is not fast any more, it flies like a normal word', () => {
    const d = arena();
    d.use(d.foe, 'rocket');
    d.submit(d.foe, d.foe.attackWord);
    d.use(d.me, 'return');
    expect(d.foe.bullets[0].flightSeconds).toBeCloseTo(flightAt(MATCH_FLIGHT, d.time), 5);
  });
});
