import { beforeAll, describe, expect, test } from 'vitest';
import type { GameViewState } from '../../../view/GameViewState';
import { NOT_IDLE } from '../../../view/GameViewState';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Bot } from '../../Bot';
import { Arena, type Side } from '../../Arena';
import type { PowerUp, ViewFrame } from '../../types';
import { seeded } from '../testing';
import hack from './index';
import { HACK, isHacked, secondsLeft } from './rules';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const LOADER: PowerUp = { id: 'rocket', name: 'R', blurb: '', warning: '', strength: 'light', color: 'red', kind: 'load', sounds: { use: { bus: 'effects', render: () => new Float32Array(1) } } };
const setup = () => {
  const d = new Arena({ list, powerUps: [hack, LOADER], random: seeded() });
  d.immortal = true;
  return d;
};
const run = (d: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) d.update(0.05);
};
/** Used, and the code has reached the other ship. */
const land = (d: Arena, by: Side = d.foe) => {
  d.use(by, 'hack');
  run(d, HACK.launch + 0.1);
};

describe('rules', () => {
  test('it hacks the other ship, not mine, once the code gets there', () => {
    const d = setup();
    d.use(d.me, 'hack');
    expect(isHacked(d.foe)).toBe(false); // still flying
    run(d, HACK.launch + 0.1);
    expect(isHacked(d.foe)).toBe(true);
    expect(isHacked(d.me)).toBe(false);
    expect(d.drain().events.filter((e) => e.type === 'fx').map((e) => [e.name, e.side.name])).toEqual([['landed', 'foe']]);
  });

  test('it lasts its seconds, says it ended once, and leaves nothing behind', () => {
    const d = setup();
    land(d);
    run(d, HACK.seconds - 0.3);
    expect(isHacked(d.me)).toBe(true);
    run(d, 0.4);
    expect(isHacked(d.me)).toBe(false);
    expect(secondsLeft(d.me)).toBe(0);
    expect(d.me.effects.size).toBe(0);
    expect(d.drain().events.filter((e) => e.type === 'effectEnded')).toHaveLength(1);
  });

  test('typed from memory, the Attack word still fires, and the next one is hacked too', () => {
    const d = setup();
    land(d);
    d.submit(d.me, d.me.attackWord);
    expect(d.foe.bullets).toHaveLength(1);
    expect(isHacked(d.me)).toBe(true);
  });

  test('defending works as always', () => {
    const d = setup();
    land(d);
    d.sendBullet(d.me, { word: 'planet' });
    d.submit(d.me, 'planet');
    expect(d.me.bullets).toEqual([]);
  });

  test('used again while hacked, the time starts over with no gap', () => {
    const d = setup();
    land(d);
    run(d, HACK.seconds - 1);
    d.drain();
    d.use(d.foe, 'hack');
    expect(isHacked(d.me)).toBe(true);
    expect(secondsLeft(d.me)).toBe(HACK.seconds);
    run(d, HACK.seconds - 0.5);
    expect(isHacked(d.me)).toBe(true);
    run(d, 0.6);
    expect(isHacked(d.me)).toBe(false);
    expect(d.drain().events.filter((e) => e.type === 'effectEnded')).toHaveLength(1);
  });

  test('both can be hacked at once', () => {
    const d = setup();
    land(d, d.me);
    land(d, d.foe);
    expect([isHacked(d.me), isHacked(d.foe)]).toEqual([true, true]);
  });
});

describe('the computer', () => {
  test('hacked, it only defends; then it attacks again', () => {
    const d = setup();
    const bot = new Bot(d, d.foe, { wpm: 90, mistakes: 0, usesPowerUps: false }, [hack]);
    const play = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 20); i++) {
        bot.update(0.05);
        d.update(0.05);
      }
    };
    land(d, d.me);
    const { fired } = d.foe.stats;
    d.sendBullet(d.foe, { word: 'planet' });
    play(HACK.seconds - 0.5);
    expect(d.foe.stats).toMatchObject({ fired, destroyed: 1 });
    play(6);
    expect(d.foe.stats.fired).toBeGreaterThan(fired);
  });

  test('it does not waste one on a ship that is still hacked', () => {
    const d = setup();
    expect(hack.botWants!(d.foe, d.me, d)).toBe(true);
    land(d);
    expect(hack.botWants!(d.foe, d.me, d)).toBe(false);
    run(d, HACK.seconds - 1);
    expect(hack.botWants!(d.foe, d.me, d)).toBe(true);
  });
});

describe('what the player sees', () => {
  const before = (d: Arena, t: number, loaded: GameViewState['loaded'] = null) => {
    const state: GameViewState = { lives: 3, typedWord: d.me.attackWord.slice(0, 2), attackWord: d.me.attackWord, wordBullets: [], shots: [], enemyDamage: 0, pace: { player: 0, enemy: 0 }, idle: NOT_IDLE, loaded };
    hack.view!().before!({ dt: 0.016, t, arena: d, me: d.me, foe: d.foe, state } as ViewFrame);
    return state;
  };

  test('hacked, the Attack word shows no letters and always the same length', () => {
    const d = setup();
    land(d);
    const lengths = new Set<number>();
    ['cat', 'extraordinary', 'ñandú'].forEach((word, i) => {
      d.me.attackWord = word;
      for (let k = 0; k < 40; k++) {
        const shown = before(d, i + k * 0.05).attackWord;
        expect(shown).not.toMatch(/\p{L}/u);
        lengths.add([...shown].length);
      }
    });
    expect(lengths.size).toBe(1);
  });

  test('the match itself keeps the real word, and it is back when the time is up', () => {
    const d = setup();
    const word = d.me.attackWord;
    land(d);
    before(d, 1);
    expect(d.me.attackWord).toBe(word);
    run(d, HACK.seconds + 0.1);
    expect(before(d, 1).attackWord).toBe(word);
  });

  test('a loaded Attack word stays big, hidden', () => {
    const d = setup();
    d.use(d.me, 'rocket');
    land(d);
    const s = before(d, 1, { scale: 1.9, color: 'red', rows: 0 });
    expect(s.loaded).toMatchObject({ scale: 1.9, rows: 0 });
    expect(s.attackWord).not.toMatch(/\p{L}/u);
  });
});

test.each(Object.entries(hack.sounds))('sound %s: finite, not silent, not clipping badly, short', (_name, def) => {
  const b = def.render();
  for (const s of Array.isArray(b) ? b : [b]) {
    expect(s.every(Number.isFinite)).toBe(true);
    const peak = s.reduce((m: number, x: number) => Math.max(m, Math.abs(x)), 0);
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThan(1);
    expect(s.length / 44100).toBeLessThan(1.1);
  }
});

test('its texts fit', () => {
  expect(hack.name.length).toBeLessThanOrEqual(12);
  for (const s of [hack.blurb, hack.warning]) expect(s.length).toBeLessThanOrEqual(40);
});
