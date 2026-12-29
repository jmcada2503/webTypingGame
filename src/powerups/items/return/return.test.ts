import { beforeAll, describe, expect, test } from 'vitest';
import { flightAt, MATCH_FLIGHT } from '../../../match/MatchEngine';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena } from '../../Arena';
import { POWER_UPS } from '../../registry';
import back from './index';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});
const setup = () => new Arena({ list, powerUps: POWER_UPS });

describe('sending the nearest word back', () => {
  test('the nearest one leaves my sky and flies at the opponent from the start; the others stay', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'far', flight: 0.2 });
    arena.sendBullet(arena.me, { word: 'near', flight: 0.8, flightSeconds: 3 });
    arena.use(arena.me, 'return');
    expect(arena.me.bullets.map((b) => b.word)).toEqual(['far']);
    expect(arena.foe.bullets).toHaveLength(1);
    expect(arena.foe.bullets[0]).toMatchObject({ word: 'near', flight: 0, lives: 1, glow: false });
    expect(arena.foe.bullets[0].flightSeconds).toBeCloseTo(flightAt(MATCH_FLIGHT, arena.time), 5);
  });

  test('a Giant word still takes 2 Lives there, and a shelled one still needs typing twice', () => {
    const arena = setup();
    arena.use(arena.foe, 'giant');
    arena.use(arena.me, 'return');
    expect(arena.foe.bullets[0].lives).toBe(2);

    const other = setup();
    other.use(other.foe, 'shell');
    other.submit(other.foe, other.foe.attackWord);
    other.use(other.me, 'return');
    const { word } = other.foe.bullets[0];
    other.submit(other.foe, word);
    expect(other.foe.bullets).toHaveLength(1);
    other.submit(other.foe, word);
    expect(other.foe.bullets).toHaveLength(0);
  });

  test('halfway through typing it: what I typed is cleared; typing another word is not touched', () => {
    const arena = setup();
    arena.sendBullet(arena.me, { word: 'planet', flight: 0.8 });
    arena.sendBullet(arena.me, { word: 'river', flight: 0.2 });
    arena.type(arena.me, 'pla');
    arena.use(arena.me, 'return');
    expect(arena.me.typed).toBe('');
    arena.type(arena.me, 'ri');
    arena.sendBullet(arena.me, { word: 'garden', flight: 0.8 });
    arena.use(arena.me, 'return');
    expect(arena.me.typed).toBe('ri');
  });

  test('with nothing flying at me it is not wasted: it goes back to its slot', () => {
    const arena = setup();
    arena.win(arena.me, 'return');
    arena.win(arena.me, 'ink');
    arena.useNext(arena.me);
    expect(arena.me.slots).toEqual(['return', 'ink']);
    expect(arena.foe.bullets).toEqual([]);
  });

  test('the computer waits for a word to send back', () => {
    const arena = setup();
    expect(back.botWants!(arena.foe, arena.me, arena)).toBe(false);
    arena.sendBullet(arena.foe, { word: 'planet', flight: 0.5 });
    expect(back.botWants!(arena.foe, arena.me, arena)).toBe(true);
  });
});

test('texts fit and every sound is finite, heard and short', () => {
  expect(Math.max(back.blurb.length, back.warning.length)).toBeLessThanOrEqual(40);
  for (const def of Object.values(back.sounds)) {
    const made = def.render() as Float32Array;
    const peak = made.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(made.every(Number.isFinite)).toBe(true);
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThan(1);
    expect(made.length / 44100).toBeLessThan(1);
  }
});
