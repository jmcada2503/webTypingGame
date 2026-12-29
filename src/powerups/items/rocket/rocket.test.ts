import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Bot } from '../../Bot';
import { Arena, type Side } from '../../Arena';
import { POWER_UPS } from '../../registry';
import type { PowerUp } from '../../types';
import rocket from './index';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const setup = (powerUps: PowerUp[] = [rocket]) => new Arena({ list, powerUps, random: seeded() });
const fire = (arena: Arena, s: Side) => arena.submit(s, s.attackWord);
const run = (arena: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 100); i++) arena.update(0.01);
};
/** Seconds until the last word fired at `to` lands. */
const landsIn = (arena: Arena, to: Side) => {
  const b = to.bullets.at(-1)!;
  let t = 0;
  while (to.bullets.includes(b) && t < 30) {
    arena.update(0.01);
    t += 0.01;
  }
  return t;
};

describe('Rocket', () => {
  test('waits on my Attack word, then that word flies in 2/3 of the time', () => {
    const arena = setup();
    arena.use(arena.me, 'rocket');
    expect(arena.me.loaded).toBe('rocket');
    expect(arena.foe.bullets).toEqual([]);
    const word = arena.me.attackWord;
    fire(arena, arena.me);
    expect(arena.foe.bullets).toMatchObject([{ word, power: 'rocket', lives: 1, glow: false }]);
    expect(landsIn(arena, arena.foe)).toBeCloseTo(20 / 3, 1);
    expect(arena.foe.lives).toBe(2);
  });

  test('it is 2/3 of the flight time of the moment it is fired: 4 s after the first minute', () => {
    const arena = setup();
    arena.use(arena.me, 'rocket');
    run(arena, 30);
    fire(arena, arena.me);
    expect(arena.foe.bullets[0].flightSeconds).toBeCloseTo((8 * 2) / 3, 1);
    run(arena, 40);
    arena.use(arena.me, 'rocket');
    fire(arena, arena.me);
    expect(landsIn(arena, arena.foe)).toBeCloseTo(4, 1);
  });

  test('only one Shot: the next is a normal one, and nothing stays on either side', () => {
    const arena = setup();
    arena.use(arena.me, 'rocket');
    fire(arena, arena.me);
    expect(arena.me.loaded).toBeNull();
    fire(arena, arena.me);
    const [fast, normal] = arena.foe.bullets;
    expect(normal.power).toBeNull();
    expect(normal.flightSeconds / fast.flightSeconds).toBeCloseTo(1.5);
    for (const b of [...arena.foe.bullets]) arena.submit(arena.foe, b.word);
    expect([arena.foe.bullets.length, arena.foe.lives, arena.me.effects.size, arena.foe.effects.size]).toEqual([0, 3, 0, 0]);
  });

  test('two in a row: two rockets, one per Attack word', () => {
    const arena = setup();
    arena.use(arena.me, 'rocket');
    arena.use(arena.me, 'rocket');
    fire(arena, arena.me);
    fire(arena, arena.me);
    fire(arena, arena.me);
    expect(arena.foe.bullets.map((b) => b.power)).toEqual(['rocket', 'rocket', null]);
  });

  test('never glows, even when every word would', () => {
    const arena = setup();
    arena.glowBoost = 100;
    for (let i = 0; i < 6; i++) {
      arena.use(arena.foe, 'rocket');
      fire(arena, arena.foe);
    }
    expect(arena.me.bullets.some((b) => b.glow)).toBe(false);
  });

  test('it can overtake a word fired before it', () => {
    const arena = setup();
    arena.immortal = true;
    fire(arena, arena.foe);
    const slow = arena.me.bullets[0];
    run(arena, 2);
    arena.use(arena.foe, 'rocket');
    fire(arena, arena.foe);
    const fast = arena.me.bullets[1];
    run(arena, 7);
    expect(arena.me.bullets).toContain(slow);
    expect(arena.me.bullets).not.toContain(fast);
  });

  test('another power-up can stop it in flight, and it goes on after', () => {
    let rate = 0;
    const freeze: PowerUp = { ...rocket, id: 'freeze', kind: 'instant', modifyShot: undefined, flightRate: () => rate };
    const arena = setup([rocket, freeze]);
    arena.use(arena.foe, 'rocket');
    fire(arena, arena.foe);
    run(arena, 10);
    expect(arena.me.bullets[0].flight).toBe(0);
    rate = 1;
    expect(landsIn(arena, arena.me)).toBeCloseTo(20 / 3, 1);
  });

  test('a computer that has rockets uses them and hits with them', () => {
    const arena = setup([...POWER_UPS]);
    const bot = new Bot(arena, arena.foe, { wpm: 60, mistakes: 0, usesPowerUps: true }, POWER_UPS);
    arena.win(arena.foe, 'rocket');
    let seen = false;
    for (let i = 0; i < 20 * 30 && !seen; i++) {
      bot.update(0.05);
      arena.update(0.05);
      seen = arena.me.bullets.some((b) => b.power === 'rocket');
    }
    expect(seen).toBe(true);
  });

  test('the look: only for rockets, shaking, and still while frozen', () => {
    const arena = setup();
    const plain = arena.sendBullet(arena.me, { word: 'planet' });
    const fast = arena.sendBullet(arena.me, { word: 'river', power: 'rocket' });
    expect(rocket.wordLook!(plain, arena.me, arena, 1)).toBeNull();
    const at = (t: number) => rocket.wordLook!(fast, arena.me, arena, t)!;
    expect(at(1).dx).not.toBe(at(1.1).dx);
    const frozen = new Arena({ list, powerUps: [{ ...rocket, flightRate: () => 0 }] });
    const still = (t: number) => rocket.wordLook!(fast, frozen.me, frozen, t)!;
    expect([still(1).dx, still(1).rotation, still(1).decor!.key]).toEqual([still(1.1).dx, still(1.1).rotation, still(1.1).decor!.key]);
  });

  test('its flames stay low while a word is right behind it, so they never cover its letters', () => {
    const arena = setup();
    const b = arena.sendBullet(arena.me, { word: 'river', power: 'rocket', flight: 0.5 });
    const height = () => rocket.wordLook!(b, arena.me, arena, 1)!.decor!.key.split('|')[1];
    const alone = height();
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.6 });
    expect(height()).toBe(alone);
    arena.sendBullet(arena.me, { word: 'stone', power: 'rocket', flight: 0.4 });
    expect(Number(height())).toBeLessThan(Number(alone));
  });

  test('the texts fit', () => {
    expect(rocket.name.length).toBeLessThanOrEqual(12);
    expect(rocket.blurb.length).toBeLessThanOrEqual(40);
    expect(rocket.warning.length).toBeLessThanOrEqual(40);
  });

  test('every sound renders: finite, not silent, not clipping, about a second at most', () => {
    for (const [name, def] of Object.entries(rocket.sounds)) {
      const out = def.render();
      for (const s of Array.isArray(out) ? out : [out]) {
        const peak = s.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
        expect(s.every(Number.isFinite), name).toBe(true);
        expect(peak, name).toBeGreaterThan(0.1);
        expect(peak, name).toBeLessThanOrEqual(1);
        expect(s.length / 44100, name).toBeLessThanOrEqual(1.1);
      }
    }
  });
});
