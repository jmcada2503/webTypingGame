import { beforeAll, describe, expect, test } from 'vitest';
import { flightAt, MATCH_FLIGHT } from '../../../match/MatchEngine';
import { loadWordList, type Language, type WordList } from '../../../words/wordLists';
import { Bot } from '../../Bot';
import { Arena } from '../../Arena';
import type { PowerUp } from '../../types';
import giant from './index';
import { giantPlace, HANG_MAX_COLS, MAX_COLS, wordCols } from './path';

const lists = {} as Record<Language, WordList>;
beforeAll(async () => {
  lists.en = await loadWordList('en');
  lists.es = await loadWordList('es');
});

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const setup = (others: PowerUp[] = [], seed = 1, list = lists.en) => new Arena({ list, powerUps: [giant, ...others], random: seeded(seed) });
const other = (id: PowerUp['id'], more: Partial<PowerUp>): PowerUp => ({ ...giant, id, use: undefined, update: undefined, wordLook: undefined, view: undefined, botWants: undefined, ...more });
const run = (arena: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) arena.update(0.05);
};

describe('the word', () => {
  test('it leaves at once, long, slow and worth 2 Lives, in both languages', () => {
    for (const list of [lists.en, lists.es])
      for (let seed = 1; seed < 60; seed++) {
        const arena = setup([], seed, list);
        arena.time = seed * 2;
        arena.use(arena.me, 'giant');
        expect(arena.foe.bullets).toHaveLength(1);
        const b = arena.foe.bullets[0];
        expect([...b.word].length).toBeGreaterThanOrEqual(12);
        expect([...b.word].length).toBeLessThanOrEqual(14);
        expect(list.long).toContain(b.word);
        expect(b).toMatchObject({ power: 'giant', lives: 2, flight: 0, glow: false });
        expect(b.flightSeconds).toBeCloseTo(1.7 * flightAt(MATCH_FLIGHT, arena.time));
        expect(arena.me.loaded).toBeNull();
        expect(arena.me.bullets).toEqual([]);
      }
  });

  test('never a word already flying there', () => {
    const [a, b, c] = lists.en.long.filter((w) => w.length === 12);
    const arena = setup([], 1, { ...lists.en, long: [a, b, c] });
    arena.sendBullet(arena.foe, { word: a });
    arena.use(arena.me, 'giant');
    arena.use(arena.me, 'giant');
    expect(new Set(arena.foe.bullets.map((x) => x.word))).toEqual(new Set([a, b, c]));
  });
});

describe('how it ends', () => {
  test('it lands and takes 2 Lives, later than a normal word would', () => {
    const arena = setup();
    arena.use(arena.me, 'giant');
    run(arena, 16.5);
    expect(arena.foe.lives).toBe(3);
    run(arena, 1);
    expect(arena.foe.lives).toBe(1);
    expect(arena.foe.bullets).toEqual([]);
    expect(arena.foe.effects.size + arena.me.effects.size).toBe(0);
  });

  test('with 1 or 2 Lives left it ends the match, never below 0', () => {
    const arena = setup();
    arena.foe.lives = 1;
    arena.use(arena.me, 'giant');
    run(arena, 18);
    expect(arena.foe.lives).toBe(0);
    expect(arena.winner).toBe(arena.me);
  });

  test('typed, it is gone and takes nothing', () => {
    const arena = setup();
    arena.use(arena.foe, 'giant');
    run(arena, 5);
    arena.submit(arena.me, arena.me.bullets[0].word);
    run(arena, 20);
    expect(arena.me.bullets).toEqual([]);
    expect(arena.me.lives).toBe(3);
  });
});

describe('with other power-ups', () => {
  const look = (arena: Arena) => giant.wordLook!(arena.me.bullets[0], arena.me, arena, 1);

  test('a word that takes 2 Lives has the Giant look, whatever `power` says', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'international', lives: 2, power: 'shield' });
    arena.sendBullet(arena.me, { word: 'planet', power: 'shield' });
    expect(look(arena)?.at).toBeTruthy();
    expect(giant.wordLook!(arena.me.bullets[1], arena.me, arena, 1)).toBeNull();
  });

  test('frozen: it hangs still and leaves the color to Freeze', () => {
    const arena = setup([other('freeze', { flightRate: () => 0 })]);
    arena.use(arena.foe, 'giant');
    arena.me.bullets[0].flight = 0.95;
    const at = [1, 2.3, 4.7].map((t) => giant.wordLook!(arena.me.bullets[0], arena.me, arena, t)!);
    expect(new Set(at.map((l) => JSON.stringify(l.at))).size).toBe(1);
    expect(at[0]).not.toHaveProperty('color');
    expect(at[0]).not.toHaveProperty('decor');
  });

  test('the other words are always drawn over it, frozen or not', () => {
    for (const others of [[], [other('freeze', { flightRate: () => 0 })]]) {
      const arena = setup(others);
      arena.use(arena.foe, 'giant');
      expect(look(arena)!.behind).toBe(true);
    }
  });

  test('its word may change in flight', () => {
    const arena = setup();
    arena.use(arena.foe, 'giant');
    arena.me.bullets[0].word = 'lanoitanretni';
    expect(look(arena)?.at).toBeTruthy();
    arena.submit(arena.me, 'lanoitanretni');
    expect(arena.me.bullets).toEqual([]);
  });

  test('two at once hang at different heights, and the second takes the place of the first', () => {
    const arena = setup();
    arena.use(arena.foe, 'giant');
    arena.use(arena.foe, 'giant');
    run(arena, 4);
    const [a, b] = arena.me.bullets.map((x) => giant.wordLook!(x, arena.me, arena, 0)!.at!);
    expect(b.row - a.row).toBeGreaterThan((a.rows + b.rows) / 2 - 0.5);
    arena.destroy(arena.me, arena.me.bullets[0], 'bigbang');
    run(arena, 2);
    expect(look(arena)!.at!.row).toBeLessThan(5);
  });
});

describe('its flight path', () => {
  test('high up until the last 12%, then down onto the Cockpit; it never shrinks on the way and always fits', () => {
    for (const letters of [12, 13, 14]) {
      let last = 0;
      for (let f = 0; f <= 1.0001; f += 0.005) {
        const at = giantPlace(letters, f);
        expect(at.rows).toBeGreaterThanOrEqual(last - 1e-9);
        last = at.rows;
        expect(wordCols(letters, at.rows)).toBeLessThanOrEqual(MAX_COLS + 1e-6);
        if (f > 0.07 && f < 0.88) {
          expect(at.row + at.rows / 2).toBeLessThan(7);
          expect(wordCols(letters, at.rows)).toBeLessThanOrEqual(HANG_MAX_COLS + 1e-6);
        }
        expect(at.row + at.rows / 2).toBeLessThan(33); // the Typed word is on rows 39-42
      }
      expect(giantPlace(letters, 1).row).toBeGreaterThan(25);
    }
  });
});

describe('the computer', () => {
  test('it does not want a second one while one still flies there', () => {
    const arena = setup();
    expect(giant.botWants!(arena.foe, arena.me, arena)).toBe(true);
    arena.use(arena.foe, 'giant');
    expect(giant.botWants!(arena.foe, arena.me, arena)).toBe(false);
    arena.destroy(arena.me, arena.me.bullets[0], 'typed');
    expect(giant.botWants!(arena.foe, arena.me, arena)).toBe(true);
  });

  test('it can type one in time', () => {
    const arena = setup();
    const bot = new Bot(arena, arena.foe, { wpm: 25, mistakes: 0, usesPowerUps: false }, [giant]);
    arena.use(arena.me, 'giant');
    for (let i = 0; i < 18 * 20; i++) {
      bot.update(0.05);
      arena.update(0.05);
    }
    expect(arena.foe.lives).toBe(3);
  });
});

test('every sound is finite, audible, not clipping hard, and short', () => {
  for (const [name, def] of Object.entries(giant.sounds)) {
    const out = [def.render()].flat() as Float32Array[];
    for (const b of out) {
      let peak = 0;
      for (const s of b) {
        if (!Number.isFinite(s)) throw new Error(`${name}: not finite`);
        peak = Math.max(peak, Math.abs(s));
      }
      expect(peak, name).toBeGreaterThan(0.05);
      expect(peak, name).toBeLessThanOrEqual(1.1);
      expect(b.length / 44100, name).toBeLessThan(1.6);
    }
  }
});
