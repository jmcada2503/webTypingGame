import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../words/wordLists';
import { Arena } from './Arena';
import { POWER_UPS } from './registry';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

/** Shares of what is won with `words` flying at me, my Lives against the opponent's. */
function shares(words: number, mine: number, theirs: number) {
  const d = new Arena({ list, powerUps: POWER_UPS });
  d.me.lives = mine;
  d.foe.lives = theirs;
  for (let i = 0; i < words; i++) d.sendBullet(d.me, { word: `word${'abcdefgh'[i]}` });
  const count: Record<string, number> = {};
  for (let i = 0; i < 4000; i++) {
    const id = d.roll(d.me)!;
    count[id] = (count[id] ?? 0) + 1 / 4000;
  }
  return { bigbang: count.bigbang ?? 0, freeze: count.freeze ?? 0, extralife: count.extralife ?? 0 };
}

describe('a rescue: losing, with a lot of words on my screen', () => {
  test('it is mostly Big Bang, then Freeze, and still sometimes something else', () => {
    const s = shares(3, 2, 3);
    expect(s.bigbang).toBeGreaterThan(0.5);
    expect(s.freeze).toBeGreaterThan(0.15);
    expect(s.bigbang).toBeGreaterThan(s.freeze * 1.5);
    expect(s.bigbang + s.freeze).toBeLessThan(0.97);
  });

  test('not with few words on screen, nor when I am not losing', () => {
    expect(shares(1, 2, 3).bigbang).toBeLessThan(0.2);
    expect(shares(5, 3, 1).bigbang).toBeLessThan(0.1);
    expect(shares(5, 2, 2).bigbang).toBeLessThan(0.1);
  });

  test('the word that wins it does not count: it is gone', () => {
    const d = new Arena({ list, powerUps: POWER_UPS });
    d.me.lives = 1;
    for (const word of ['planet', 'river']) d.sendBullet(d.me, { word, glow: word === 'planet' });
    expect(d.needsRescue(d.me)).toBe(true);
    d.submit(d.me, 'planet');
    expect(d.needsRescue(d.me)).toBe(false);
  });

  test('it goes first in line, so one Tab uses it', () => {
    const d = new Arena({ list, powerUps: POWER_UPS });
    d.win(d.me, 'rocket');
    d.me.lives = 1;
    for (const word of ['planet', 'river', 'garden']) d.sendBullet(d.me, { word });
    d.win(d.me, 'bigbang');
    expect(d.me.slots).toEqual(['bigbang', 'rocket']);
  });
});

describe('on the last Life', () => {
  test('a big chance of an Extra Life, but far from certain, with words flying or not', () => {
    for (const words of [0, 4]) {
      const { extralife } = shares(words, 1, 3);
      expect(extralife).toBeGreaterThan(0.35);
      expect(extralife).toBeLessThan(0.5);
    }
  });

  test('never before the last Life, and once used it does not come again', () => {
    expect(shares(0, 2, 3).extralife).toBe(0);
    const d = new Arena({ list, powerUps: POWER_UPS });
    d.me.lives = 1;
    d.use(d.me, 'extralife');
    d.me.lives = 1;
    for (let i = 0; i < 500; i++) expect(d.roll(d.me)).not.toBe('extralife');
  });

  test('a rescue is still mostly Big Bang when it is not an Extra Life', () => {
    const s = shares(4, 1, 3);
    expect(s.bigbang).toBeGreaterThan(0.3);
    expect(s.bigbang).toBeGreaterThan(s.freeze);
  });
});
