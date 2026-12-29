import { beforeAll, describe, expect, test } from 'vitest';
import { MATCH_SOUNDS } from '../../../audio/matchBank';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena, type Side } from '../../Arena';
import { POWER_UPS } from '../../registry';
import type { ArenaEvent, PowerUp } from '../../types';
import bigbang from './index';
import { CHARGE_SECONDS, WAVE_SECONDS } from './rules';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const setup = (powerUps: readonly PowerUp[] = [bigbang]) => new Arena({ list, powerUps, random: seeded() });
const run = (arena: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 100); i++) arena.update(0.01);
};
const words = (s: Side) => s.bullets.map((b) => b.word);
const destroyed = (events: ArenaEvent[]) => events.flatMap((e) => (e.type === 'destroyed' ? [`${e.bullet.word}:${e.by}`] : []));
const ALL = CHARGE_SECONDS + WAVE_SECONDS + 0.05;

describe('the wave', () => {
  test('clears every word flying at me, nearest first, and takes no Life', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'far', flight: 0.1 });
    arena.sendBullet(arena.me, { word: 'near', flight: 0.95 });
    arena.sendBullet(arena.me, { word: 'middle', flight: 0.5 });
    arena.use(arena.me, 'bigbang');
    arena.drain();
    run(arena, CHARGE_SECONDS + 0.1);
    expect(words(arena.me)).toEqual(['far', 'middle']);
    run(arena, WAVE_SECONDS);
    expect(arena.me.bullets).toEqual([]);
    expect(words(arena.foe)).toEqual(['near', 'middle', 'far']);
    expect([arena.me.lives, arena.foe.lives]).toEqual([3, 3]);
  });

  test('one, two or three words all go back, nearest first, each as it was, losing or not', () => {
    for (const lives of [1, 3]) {
      for (const n of [1, 2, 3]) {
        const arena = setup();
        arena.me.lives = lives;
        arena.sendBullet(arena.me, { word: 'near', flight: 0.9, lives: 2, glow: true });
        for (let i = 1; i < n; i++) arena.sendBullet(arena.me, { word: `word${'abc'[i]}`, flight: 0.5 - i / 10 });
        arena.use(arena.me, 'bigbang');
        run(arena, ALL);
        expect(arena.me.bullets).toEqual([]);
        expect(arena.foe.bullets).toHaveLength(n);
        expect(arena.foe.bullets[0]).toMatchObject({ word: 'near', lives: 2, glow: false });
        run(arena, 1);
        expect(arena.foe.bullets.every((b) => b.flight > 0.05)).toBe(true); // they fly: not doomed any more
      }
    }
  });

  test('with more than three, the three nearest go back and the rest are destroyed', () => {
    const arena = setup();
    for (const [word, flight] of [['e', 0.1], ['c', 0.5], ['a', 0.9], ['d', 0.3], ['b', 0.7]] as const) arena.sendBullet(arena.me, { word: `word${word}`, flight });
    arena.use(arena.me, 'bigbang');
    arena.drain();
    run(arena, ALL);
    expect(words(arena.foe)).toEqual(['worda', 'wordb', 'wordc']);
    expect(arena.me.bullets).toEqual([]);
    expect(destroyed(arena.drain().events)).toEqual(['wordd:bigbang', 'worde:bigbang']);
  });

  test('gives no Lives back', () => {
    const arena = setup();
    arena.me.lives = 1;
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.5 });
    arena.use(arena.me, 'bigbang');
    run(arena, ALL);
    expect(arena.me.lives).toBe(1);
  });

  test('a word about to land is stopped the moment I press', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.999, flightSeconds: 1 });
    arena.use(arena.me, 'bigbang');
    run(arena, ALL);
    expect(arena.me.lives).toBe(3);
    expect(arena.me.bullets).toEqual([]);
  });

  test('works the same for the opponent and leaves the user of the wave alone', () => {
    const arena = setup();
    arena.sendBullet(arena.foe, { word: 'mine', flight: 0.4 });
    arena.sendBullet(arena.me, { word: 'theirs', flight: 0.4 });
    arena.use(arena.foe, 'bigbang');
    run(arena, ALL);
    expect(words(arena.foe)).toEqual([]);
    expect(words(arena.me)).toEqual(['theirs', 'mine']);
  });

  test('a word sent after I pressed is not touched and flies at its normal speed', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'old', flight: 0.1 });
    arena.use(arena.me, 'bigbang');
    run(arena, 0.05);
    const late = arena.sendBullet(arena.me, { word: 'late', flightSeconds: 10 });
    expect(arena.rate(arena.me, late)).toBe(1);
    run(arena, 2);
    expect(words(arena.me)).toEqual(['late']);
    expect(late.flight).toBeCloseTo(0.2, 2);
  });

  test('two in a row: the second takes the words that came in between, nothing is sent twice', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'first', flight: 0.1 });
    arena.use(arena.me, 'bigbang');
    run(arena, 0.3);
    arena.sendBullet(arena.me, { word: 'second', flight: 0.2 });
    arena.use(arena.me, 'bigbang');
    run(arena, ALL);
    expect(words(arena.foe)).toEqual(['first', 'second']);
  });

  test('a Giant word goes too, and so do the words of every other power-up', () => {
    const arena = setup(POWER_UPS);
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.5 });
    for (const id of ['giant', 'shell', 'rocket', 'triple'] as const) {
      arena.use(arena.foe, id);
      if (arena.foe.loaded) arena.submit(arena.foe, arena.foe.attackWord);
    }
    arena.sendBullet(arena.me, { word: 'extraordinary', power: 'giant', lives: 2, flight: 0.5 });
    expect(arena.me.bullets.length).toBeGreaterThan(4);
    arena.use(arena.me, 'bigbang');
    run(arena, ALL);
    expect(arena.me.bullets).toEqual([]);
    expect(arena.me.lives).toBe(3);
  });

  test('nothing flying: nothing happens', () => {
    const arena = setup();
    arena.use(arena.me, 'bigbang');
    run(arena, ALL);
    expect(destroyed(arena.drain().events)).toEqual([]);
    expect(arena.me.effects.size + arena.foe.effects.size).toBe(0);
  });
});

describe('typing while the wave travels', () => {
  test('a glowing word it destroys gives no power-up', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.5, glow: true });
    arena.use(arena.me, 'bigbang');
    run(arena, ALL);
    expect(arena.me.slots).toEqual([]);
    expect(arena.me.stats.won).toBe(0);
  });

  test('a glowing word typed before the wave gets there still counts, once', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.1, glow: true });
    arena.use(arena.me, 'bigbang');
    run(arena, 0.1);
    arena.submit(arena.me, 'planet');
    run(arena, ALL);
    expect(arena.me.slots).toEqual(['bigbang']);
    expect(destroyed(arena.drain().events)).toEqual(['planet:typed']);
  });

  const typing = (typed: string) => {
    const arena = setup();
    arena.me.attackWord = 'table';
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.5 });
    arena.sendBullet(arena.me, { word: 'tail', flight: 0.5 });
    arena.type(arena.me, typed);
    arena.use(arena.me, 'bigbang');
    return arena.me.typed;
  };
  test('the letters of a word that blows up go with it', () => expect(typing('pla')).toBe(''));
  test('letters that also start my Attack word stay', () => expect(typing('ta')).toBe('ta'));
  test('letters that were no doomed word stay', () => expect(typing('xyz')).toBe('xyz'));
});

test('the computer waits for two words flying at it, not counting the ones already doomed', () => {
  const arena = setup();
  const wants = () => bigbang.botWants!(arena.foe, arena.me, arena);
  arena.sendBullet(arena.foe, { word: 'one' });
  expect(wants()).toBe(false);
  arena.sendBullet(arena.foe, { word: 'two' });
  expect(wants()).toBe(true);
  arena.use(arena.foe, 'bigbang');
  expect(wants()).toBe(false);
});

describe('sounds', () => {
  const peak = (s: Float32Array) => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  test.each(Object.entries(bigbang.sounds))('%s is finite, not silent and not clipping', (_name, def) => {
    const s = [def.render()].flat()[0];
    expect(s.every(Number.isFinite)).toBe(true);
    expect(peak(s)).toBeGreaterThan(0.05);
    expect(peak(s)).toBeLessThan(1);
    expect(s.length / 44100).toBeLessThan(1.6);
  });

  test('none is louder than shotHit and lifeLost', () => {
    // The loudest tenth of a second (RMS).
    const loudness = (s: Float32Array) => {
      let best = 0;
      for (let i = 0; i < s.length; i += 441) best = Math.max(best, Math.sqrt(s.slice(i, i + 4410).reduce((e, v) => e + v * v, 0) / 4410));
      return best;
    };
    const limit = Math.min(loudness(MATCH_SOUNDS.shotHit.render()), loudness(MATCH_SOUNDS.lifeLost.render()));
    for (const def of Object.values(bigbang.sounds)) expect(loudness([def.render()].flat()[0])).toBeLessThanOrEqual(limit);
  });
});
