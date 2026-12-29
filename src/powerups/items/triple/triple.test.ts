import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena } from '../../Arena';
import { POWER_UPS } from '../../registry';
import triple from './index';
import { layout, wordCols } from './look';
import { left } from './rules';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const setup = () => new Arena({ list, powerUps: [triple], random: seeded() });
const fireTriple = (arena: Arena) => {
  arena.use(arena.me, 'triple');
  const word = arena.me.attackWord;
  arena.submit(arena.me, word);
  return word;
};
const run = (arena: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) arena.update(0.05);
};
const count = (arena: Arena, type: string) => arena.drain().events.filter((e) => e.type === type).length;

describe('firing', () => {
  test('one Attack word typed once flies as the same word three times, 1 Life each', () => {
    const arena = setup();
    const word = fireTriple(arena);
    expect(arena.foe.bullets.map((b) => [b.word, b.lives, b.flight, b.power])).toEqual(Array(3).fill([word, 1, 0, 'triple']));
    expect(new Set(arena.foe.bullets.map((b) => b.id)).size).toBe(3);
    expect(arena.me.attackWord).not.toBe(word);
  });

  test('only that Shot: the next one is a normal single word', () => {
    const arena = setup();
    fireTriple(arena);
    expect(arena.me.loaded).toBeNull();
    arena.submit(arena.me, arena.me.attackWord);
    expect(arena.foe.bullets).toHaveLength(4);
    expect(arena.foe.bullets[3].power).toBeNull();
  });

  test('two in a row wait for each other and count apart', () => {
    const arena = setup();
    arena.use(arena.me, 'triple');
    const first = fireTriple(arena);
    arena.submit(arena.me, arena.me.attackWord);
    expect(arena.foe.bullets).toHaveLength(6);
    arena.submit(arena.foe, first);
    expect([left(arena.foe.bullets[0], arena.foe), left(arena.foe.bullets[4], arena.foe)]).toEqual([2, 3]);
  });
});

describe('at the other end', () => {
  test('one of the three glows: the one typed first, and typing it wins a power-up', () => {
    const arena = setup();
    const word = fireTriple(arena);
    expect(arena.foe.bullets.map((b) => b.glow)).toEqual([true, false, false]);
    arena.submit(arena.foe, word);
    expect(arena.foe.slots).toHaveLength(1);
    expect(arena.foe.bullets.map((b) => b.glow)).toEqual([false, false]);
    arena.submit(arena.foe, word);
    arena.submit(arena.foe, word);
    expect(arena.foe.slots).toHaveLength(1);
  });

  test('what it gives is Return to sender about half the time, and any other the rest', () => {
    const won = new Map<string, number>();
    const n = 1500;
    const random = seeded(7);
    for (let i = 0; i < n; i++) {
      const arena = new Arena({ list, powerUps: POWER_UPS, random });
      arena.submit(arena.foe, fireTriple(arena));
      const id = arena.foe.slots[0];
      won.set(id, (won.get(id) ?? 0) + 1);
    }
    expect(won.get('return')! / n).toBeGreaterThan(0.45);
    expect(won.get('return')! / n).toBeLessThan(0.65);
    expect(won.size).toBeGreaterThanOrEqual(10); // the others are still there
    const normal = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const arena = new Arena({ list, powerUps: POWER_UPS, random });
      const id = arena.roll(arena.foe)!;
      normal.set(id, (normal.get(id) ?? 0) + 1);
    }
    expect(normal.get('return')! / n).toBeLessThan(0.2); // a normal glowing word favors none
  });

  test('typed once, only that one of the three goes', () => {
    const arena = setup();
    arena.submit(arena.foe, fireTriple(arena));
    expect(arena.foe.bullets).toHaveLength(2);
  });

  test('online it glows for the player it flies at, not on the screen of the one who sent it', () => {
    const online = (attack: string) => new Arena({ list, powerUps: [triple], random: seeded(), online: { attackWords: { wordAt: () => attack }, send: () => {} } });
    const sender = online('planet');
    sender.use(sender.me, 'triple');
    sender.submit(sender.me, 'planet');
    expect(sender.foe.bullets.map((b) => b.glow)).toEqual([false, false, false]);
    const target = online('rocket');
    target.receive({ type: 'power', id: 'triple' });
    target.receive({ type: 'shot', i: 0, t: 0, word: 'planet' });
    expect(target.me.bullets.map((b) => b.glow)).toEqual([true, false, false]);
    target.submit(target.me, 'planet');
    expect(target.me.slots).toHaveLength(1);
  });

  test('each time it is typed exactly one goes; three times clears it and nothing is lost or left', () => {
    const arena = setup();
    const word = fireTriple(arena);
    for (const n of [2, 1, 0]) {
      arena.submit(arena.foe, word);
      expect(arena.foe.bullets).toHaveLength(n);
    }
    run(arena, 12);
    expect(arena.foe.lives).toBe(3);
    expect(arena.foe.effects.size).toBe(0);
  });

  test('typed once: the other two take 2 Lives', () => {
    const arena = setup();
    arena.submit(arena.foe, fireTriple(arena));
    run(arena, 12);
    expect(arena.foe.lives).toBe(1);
    expect(arena.winner).toBeNull();
  });

  test.each([1, 2, 3])('all three landing together with %i Lives left end the match once', (lives) => {
    const arena = setup();
    arena.foe.lives = lives;
    fireTriple(arena);
    arena.drain();
    run(arena, 12);
    expect([arena.foe.lives, arena.winner]).toEqual([0, arena.me]);
    expect(count(arena, 'over')).toBe(1);
  });
});

test('the three never cover each other, and stay on the screen, at any length and any moment', () => {
  for (let letters = 3; letters <= 18; letters++) {
    for (let f = 0.12; f <= 1; f += 0.02) {
      const at = [0, 1, 2].map((i) => layout(f, letters, i));
      const half = wordCols(letters, at[0].rows) / 2;
      expect(at[1].col - at[0].col).toBeGreaterThan(2 * half + 0.8);
      expect(at[2].col - at[1].col).toBeGreaterThan(2 * half + 0.8);
      expect(at[0].col - half).toBeGreaterThan(1);
      expect(at[2].col + half).toBeLessThan(127);
    }
  }
});

test('the computer types the 2nd and 3rd faster, not the first, nor other words', () => {
  const arena = setup();
  const word = fireTriple(arena);
  const slow = () => triple.botSlowdown!(arena.foe, { kind: 'defend', bullet: arena.foe.bullets[0] }, arena);
  expect(slow()).toBe(1);
  arena.submit(arena.foe, word);
  expect(slow()).toBe(0.8);
  arena.submit(arena.foe, word);
  expect(slow()).toBe(0.8);
  expect(triple.botSlowdown!(arena.foe, { kind: 'attack' }, arena)).toBe(1);
  expect(triple.botSlowdown!(arena.foe, { kind: 'defend', bullet: arena.sendBullet(arena.foe, { word: 'planet' }) }, arena)).toBe(1);
});

test('every sound has finite samples, is not silent, does not clip and is short', () => {
  for (const [name, def] of Object.entries(triple.sounds)) {
    for (const s of [def.render()].flat()) {
      const peak = s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(s.every(Number.isFinite), name).toBe(true);
      expect(peak, name).toBeGreaterThan(0.05);
      expect(peak, name).toBeLessThanOrEqual(0.95);
      expect(s.length / 44100, name).toBeLessThan(1);
    }
  }
});
