import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../words/wordLists';
import { Arena } from './Arena';
import { ADAPT, Bot, type BotSettings } from './Bot';
import { isFlipped } from './items/flip/rules';
import { POWER_UPS } from './registry';
import type { PowerUp, PowerUpId } from './types';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const STEP = 1 / 30;
/** Seeded, so every run is the same. Well mixed (mulberry32): with a plainer one, Matches with seeds in a row come out alike. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** The computer against someone whose speed we set; nobody loses Lives. */
function setup(settings: Partial<BotSettings>, powerUps: readonly PowerUp[] = []) {
  const arena = new Arena({ list, powerUps, random: seeded(1) });
  arena.immortal = true;
  const all: BotSettings = { wpm: 25, mistakes: 0, usesPowerUps: false, ...settings };
  const bot = new Bot(arena, arena.foe, all, powerUps);
  /** Lets time pass with the player typing at this speed (letters per second); returns the computer's speed after every step. */
  const run = (seconds: number, pace: number) =>
    Array.from({ length: Math.round(seconds / STEP) }, () => {
      bot.update(STEP);
      arena.me.words.push({ t: arena.time, chars: pace * STEP });
      arena.update(STEP);
      return bot.wpm;
    });
  return { arena, bot, settings: all, run };
}
const wpm = (n: number) => (n * 5) / 60;

describe('a computer that adapts', () => {
  test('types at twice the speed it knows of the player, from the first second', () => {
    const { run } = setup({ adapts: true, wpm: 45 });
    expect(run(ADAPT.after - 1, 0).every((s) => Math.abs(s - 90) < 0.01)).toBe(true);
  });

  test.each([15, 25, 45, 90])('finds out in seconds that the player types at %i WPM, and types twice as fast', (player) => {
    const { bot, run } = setup({ adapts: true });
    run(15, wpm(player));
    expect(bot.wpm / (2 * player)).toBeGreaterThan(0.9);
    expect(bot.wpm / (2 * player)).toBeLessThan(1.1);
    expect(bot.playerWpm).toBeCloseTo(bot.wpm / 2, 5);
  });

  test('a pause of the player, or a power-up holding them back, gives little relief', () => {
    const { bot, run } = setup({ adapts: true });
    run(30, wpm(45));
    run(4, 0);
    expect(bot.wpm).toBeGreaterThan(75);
  });

  test('gets there smoothly and has a slowest and a fastest speed', () => {
    const { bot, run } = setup({ adapts: true });
    const speeds = [bot.wpm, ...run(100, wpm(400)), ...run(200, 0)];
    expect(Math.max(...speeds.slice(1).map((s, i) => Math.abs(s - speeds[i])))).toBeLessThan(8);
    expect(Math.max(...speeds)).toBeCloseTo(ADAPT.max, 0);
    expect(bot.wpm).toBeCloseTo(ADAPT.min, 0);
  });

  test('leaves the settings alone', () => {
    const { settings, run } = setup({ adapts: true });
    run(60, wpm(90));
    expect(settings).toEqual({ wpm: 25, mistakes: 0, usesPowerUps: false, adapts: true });
  });
});

describe('the computer is held back like a person', () => {
  /** Letters it gets right in 30 s with this going on (used on it again and again), against with nothing going on. */
  const share = (id: PowerUpId) => {
    const typed = (hurt: boolean) => {
      const { arena, bot } = setup({ wpm: 60 }, POWER_UPS);
      for (let t = 0; t < 30; t += STEP) {
        if (hurt && !arena.foe.effects.has(id)) arena.use(arena.me, id);
        // Always a word to defend against, as in a busy moment.
        if (arena.foe.bullets.length < 2) arena.sendBullet(arena.foe, { word: list.medium[Math.floor(t * 30) % list.medium.length] });
        bot.update(STEP);
        arena.update(STEP);
        arena.drain();
      }
      return arena.foe.stats.correctLetters;
    };
    return typed(true) / typed(false);
  };

  test('upside down it types less than two thirds of what it did', () => expect(share('flip')).toBeLessThan(0.66));
  test('under Ink it is slower too', () => expect(share('ink')).toBeLessThan(0.8));

  test('turned upside down in the middle of a word, it hesitates', () => {
    const { arena, bot } = setup({ wpm: 30 }, POWER_UPS);
    const step = () => (bot.update(STEP), arena.update(STEP));
    while ([...arena.foe.typed].length < 1) step();
    arena.use(arena.me, 'flip');
    while (!isFlipped(arena.foe)) step();
    const before = arena.foe.typed;
    for (let t = 0; t < 0.35; t += STEP) step();
    expect(arena.foe.typed).toBe(before);
    for (let t = 0; t < 3; t += STEP) step();
    expect(arena.foe.typed).not.toBe(before);
  });

  test('it can not type a hacked Attack word', () => {
    const { arena, bot } = setup({ wpm: 60 }, POWER_UPS);
    arena.use(arena.me, 'hack');
    for (let t = 0; t < 0.7; t += STEP) (bot.update(STEP), arena.update(STEP));
    const { fired } = arena.foe.stats;
    for (let t = 0; t < 6; t += STEP) (bot.update(STEP), arena.update(STEP));
    expect(arena.foe.stats.fired).toBe(fired);
  });
});

// The player is a computer too, with a set speed. Few Matches, so the limits are wide: it was tuned with 300 per speed.
test.each([15, 25, 40, 60, 90])('at %i WPM a player rarely beats the computer, but can', (speed) => {
  const matches = 60;
  let wins = 0;
  for (let i = 0; i < matches; i++) {
    const arena = new Arena({ list, powerUps: POWER_UPS, random: seeded(i * 7919) });
    const player = new Bot(arena, arena.me, { wpm: speed, mistakes: 0.06, usesPowerUps: true }, POWER_UPS);
    const computer = new Bot(arena, arena.foe, { wpm: speed * 0.65, mistakes: 0.06, usesPowerUps: true, adapts: true }, POWER_UPS);
    while (!arena.winner && arena.time < 900) {
      player.update(STEP);
      computer.update(STEP);
      arena.update(STEP);
      arena.drain();
    }
    if (arena.winner === arena.me) wins++;
  }
  expect(wins).toBeGreaterThan(0);
  expect(wins / matches).toBeLessThan(0.35);
});

describe('a computer with a set speed', () => {
  test('does not follow the player', () => {
    const { run } = setup({});
    expect(new Set(run(40, wpm(90)))).toEqual(new Set([25]));
  });

  test('follows the settings while it plays (the dev page’s slider)', () => {
    const { arena, bot, settings, run } = setup({});
    run(20, 1);
    settings.wpm = 60;
    run(1, 1);
    expect(bot.wpm).toBe(60);
    settings.wpm = 0;
    const { correctWords } = arena.foe.stats;
    run(20, 1);
    expect(arena.foe.stats.correctWords).toBe(correctWords);
  });
});
