import { beforeAll, describe, expect, test } from 'vitest';
import type { GameSession } from '../app/GameSession';
import { FakeTypingInput } from '../input/FakeTypingInput';
import type { KeyPress } from '../match/types';
import { loadWordList, type WordList } from '../words/wordLists';
import type { ComputerMatchEnd } from './computerLevel';
import { PowerUpSession } from './PowerUpSession';
import { POWER_UPS } from './registry';
import type { ArenaEvent } from './types';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const STEP = 1 / 30;
const seeded = (s: number) => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;

/** Like the real field: clearing it tells its listeners. */
class LoudInput extends FakeTypingInput {
  override clear() {
    if (this.typedWord !== '') this.type('');
  }
}

/** A Match against a computer that does nothing, unless `wpm` says so. */
function setup({ wpm = 0, start = true, seed = 1 } = {}) {
  const keys: KeyPress[] = [];
  const input = new LoudInput();
  const session = new PowerUpSession({ list, powerUps: POWER_UPS, bot: { wpm, mistakes: 0, usesPowerUps: true }, onKey: (k) => keys.push(k), random: seeded(seed) });
  session.attachInput(input);
  if (start) session.start();
  const { arena } = session;
  const run = (seconds: number) => Array.from({ length: Math.round(seconds / STEP) }, () => session.update(STEP)).flat();
  /** A word lands on that side now. */
  const land = (side: 'me' | 'foe', word = 'planet', lives = 1) => {
    arena.sendBullet(arena[side], { word, lives }).flight = 0.9999;
    return run(STEP * 2);
  };
  return { session, arena, input, keys, run, land };
}
const names = (events: ArenaEvent[]) => events.map((e) => e.type);

describe('running', () => {
  test('nothing happens before the start', () => {
    const { session, arena, input, keys, run } = setup({ start: false, wpm: 60 });
    arena.win(arena.me, 'shield');
    expect(session.status).toBe('idle');
    input.say(arena.me.attackWord);
    session.usePowerUp();
    run(3);
    expect(keys).toEqual([]);
    expect(arena.time).toBe(0);
    expect(arena.me.slots).toEqual(['shield']);
    expect(session.stats().shotsFired).toBe(0);
    session.start();
    expect(session.status).toBe('running');
  });

  test('needs no window: the host has the keys', () => {
    expect(typeof window).toBe('undefined');
    const { session } = setup();
    expect(() => session.dispose()).not.toThrow();
  });

  test('typing my Attack word fires it, typing a word flying at me destroys it', () => {
    const { arena, input, run } = setup();
    input.say(arena.me.attackWord);
    expect(run(STEP).map((e) => e.type)).toEqual(['attackFired']);
    const b = arena.sendBullet(arena.me, { word: 'planet' });
    run(STEP);
    input.say('planet');
    expect(run(STEP)).toEqual([{ type: 'wordBulletDestroyed', id: b.id }]);
  });

  test('lost at 0 Lives: typing, Tab and time stop, with no last-Life alarm for the hit that ends it', () => {
    const { session, arena, input, keys, land, run } = setup();
    arena.win(arena.me, 'freeze');
    const events = land('me', 'planet', 3);
    expect(session.status).toBe('lost');
    expect(events.map((e) => e.type)).not.toContain('lastLife');
    expect(input.enabled).toBe(false);
    const { time } = arena;
    input.type('a');
    session.usePowerUp();
    expect(run(2)).toEqual([]);
    expect(keys).toEqual([]);
    expect(arena.time).toBe(time);
    expect(arena.me.slots).toEqual(['freeze']);
  });

  test('won when the computer has no Lives left; the explosion is the ending’s', () => {
    const { session, arena, run, land } = setup();
    arena.sendBullet(arena.foe, { word: 'comet' });
    run(STEP);
    const events = land('foe', 'planet', 3);
    expect(session.status).toBe('won');
    expect(events.map((e) => e.type)).toEqual(['attackFired', 'shotHit']);
  });

  test('held: time and Tab stand still', () => {
    const { session, arena, run } = setup({ wpm: 40 });
    arena.win(arena.me, 'shield');
    session.hold(true);
    session.usePowerUp();
    run(2);
    expect([arena.time, arena.me.slots.length]).toEqual([0, 1]);
    session.hold(false);
    session.usePowerUp();
    run(2);
    expect(arena.time).toBeCloseTo(2);
    expect(arena.me.slots).toEqual([]);
  });

  test('tells once how the Match ended and how fast the player was', () => {
    const told: ComputerMatchEnd[] = [];
    const play = (seconds: number, end?: 'me' | 'foe') => {
      told.length = 0;
      const session = new PowerUpSession({ list, powerUps: [], bot: { wpm: 0, mistakes: 0, usesPowerUps: false }, random: seeded(1), onOver: (e) => told.push(e) });
      const { arena } = session;
      session.start();
      for (let t = 0; t < seconds; t += STEP) session.update(STEP);
      arena.me.stats.correctLetters = 4 * seconds; // 4 letters per second = 48 WPM
      if (end) {
        arena[end === 'me' ? 'foe' : 'me'].lives = 1;
        arena.sendBullet(end === 'me' ? arena.foe : arena.me, { word: 'planet' }).flight = 0.9999;
        for (let i = 0; i < 5; i++) session.update(STEP);
      }
      session.dispose();
      session.dispose();
      return told;
    };
    expect(play(5)).toEqual([{ won: null, averageWpm: null }]);
    expect(play(20)).toEqual([{ won: null, averageWpm: expect.closeTo(48, 0) }]);
    expect(play(20, 'me')).toEqual([{ won: true, averageWpm: expect.closeTo(48, 0) }]);
    expect(play(5, 'foe')).toEqual([{ won: false, averageWpm: expect.any(Number) }]);
  });

  test('after dispose the input is no longer heard', () => {
    const { session, arena, input } = setup();
    session.dispose();
    input.type('a');
    expect(arena.me.typed).toBe('');
    expect(session.status).toBe('idle');
  });

  test('plays a whole Match with the same `random` the same way', () => {
    const play = () => {
      const { session, run } = setup({ wpm: 40, seed: 7 });
      run(120);
      return [session.status, session.result(), session.missedWords()];
    };
    expect(play()[0]).toBe('lost');
    expect(play()).toEqual(play());
  });
});

describe('key sounds', () => {
  test('a letter that fits a word, one that does not, and Backspace', () => {
    const { arena, input, keys } = setup();
    arena.sendBullet(arena.me, { word: 'planet' });
    input.type('p');
    input.type('pl');
    input.type('plq');
    input.type('pl');
    expect(keys).toEqual([{ kind: 'match', index: 0 }, { kind: 'match', index: 1 }, { kind: 'noMatch' }, { kind: 'backspace' }]);
  });

  test('a submit, or a power-up emptying the field, is not a key press', () => {
    const { arena, input, keys, run } = setup();
    arena.sendBullet(arena.me, { word: 'a' });
    input.type('a');
    input.enter();
    expect(keys).toHaveLength(1);
    input.type('b');
    arena.type(arena.me, ''); // what Scramble does
    run(STEP);
    expect(input.typedWord).toBe('');
    expect(keys).toHaveLength(2);
  });

  test('a hacked Attack word does not give its letters away', () => {
    const { arena, input, keys, run } = setup();
    arena.use(arena.foe, 'hack');
    run(1); // the code reaches my ship
    input.type([...arena.me.attackWord][0]);
    expect(keys).toEqual([{ kind: 'noMatch' }]);
  });
});

describe('arena events and sounds, for the drawing', () => {
  test('each is given once, and the views’ events are not repeated while nobody takes them', () => {
    const { session, arena, input, run } = setup();
    input.say(arena.me.attackWord);
    expect(run(STEP)).toHaveLength(1);
    expect(run(STEP)).toEqual([]);
    expect(names(session.takeArenaEvents())).toEqual(['fired']);
    expect(session.takeArenaEvents()).toEqual([]);
  });

  test('taking them does not take them from the frame’s events, nor from the counts', () => {
    const { session, arena, run } = setup();
    arena.win(arena.me, 'shield');
    session.usePowerUp();
    arena.sendBullet(arena.me, { word: 'planet' });
    expect(names(session.takeArenaEvents())).toEqual(['won', 'used', 'fired']);
    expect(run(STEP).map((e) => e.type)).toEqual(['enemyFired']);
    session.takeArenaEvents();
    expect(session.powerUps()).toEqual({ won: 1, used: ['shield'] });
    expect(session.takeSounds()).toEqual(['shield.use']);
    expect(session.takeSounds()).toEqual([]);
  });
});

describe('the numbers for the result screen', () => {
  test('stats: like an online Match', () => {
    const { session, arena, input, land, run } = setup();
    const attack = arena.me.attackWord;
    input.say(attack);
    input.say('zzz');
    arena.sendBullet(arena.me, { word: 'planet' });
    input.say('planet');
    arena.submit(arena.foe, arena.foe.bullets[0].word);
    land('me', 'comet');
    run(1);
    expect(session.stats()).toEqual({
      elapsed: arena.time,
      correctWords: 2,
      correctLetters: attack.length + 6,
      wrongSubmits: 1,
      bulletsDestroyed: 1,
      bulletsArrived: 1,
      shotsFired: 1,
      shotsHit: 0,
      shotsDefended: 1,
    });
  });

  test('result: like Practice, over the whole Match', () => {
    const { session, arena, input, run } = setup();
    expect(session.result()).toMatchObject({ survivedSeconds: 0, accuracy: null, averagePace: 0, peakPace: 0, wpm: 0 });
    for (let i = 0; i < 3; i++) {
      arena.sendBullet(arena.me, { word: 'planet' });
      input.say('planet');
      run(1);
    }
    input.say('zzz');
    run(17);
    const r = session.result();
    expect(r).toMatchObject({ wordsTyped: 3, lettersTyped: 18, wrongSubmits: 1, accuracy: 0.75, calibrationPace: null, startLevel: null, currentLevel: null });
    expect(r.survivedSeconds).toBeCloseTo(20);
    expect(r.activeSeconds).toBe(r.survivedSeconds);
    expect(r.averagePace).toBeCloseTo(0.9);
    expect(r.wpm).toBeCloseTo(10.8);
    expect(r.peakPace).toBeGreaterThan(1.5); // the best moment, not the end's
  });

  test('missed words: the first 10 that reached me, oldest first', () => {
    const { session, arena, land } = setup();
    arena.immortal = true;
    const words = [...'abcdefghijkl'].map((c) => `word${c}`);
    for (const w of words) land('me', w);
    land('foe', 'planet');
    expect(session.missedWords()).toEqual(words.slice(0, 10));
  });

  test('power-ups: mine only, in the order used, the dropped ones counted as won', () => {
    const { session, arena, run } = setup();
    for (const id of ['shield', 'freeze', 'ink'] as const) arena.win(arena.me, id);
    session.usePowerUp();
    session.usePowerUp();
    arena.use(arena.foe, 'flip');
    run(1);
    expect(session.powerUps()).toEqual({ won: 3, used: ['shield', 'freeze'] });
  });
});

/** The host sees nothing but this. */
const _host: (s: PowerUpSession) => GameSession = (s) => s;
void _host;
