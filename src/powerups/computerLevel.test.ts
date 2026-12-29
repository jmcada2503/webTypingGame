import { describe, expect, test } from 'vitest';
import { ADAPT } from './Bot';
import { ComputerLevel } from './computerLevel';

const store = (start: Record<string, string> = {}) => {
  const data = new Map(Object.entries(start));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('the level of the computer', () => {
  test('for a new player it follows them, and then begins at twice their average', () => {
    const level = new ComputerLevel(store());
    expect(level.settings()).toMatchObject({ adapts: true });
    level.ended({ won: true, averageWpm: 45 });
    expect(level.wpm).toBe(90);
    expect(level.settings()).toEqual({ wpm: 90, mistakes: 0.06, usesPowerUps: true });
  });

  test('a loss makes it 10 WPM slower, the first one too', () => {
    const level = new ComputerLevel(store());
    level.ended({ won: false, averageWpm: 45 });
    expect(level.wpm).toBe(80);
    level.ended({ won: false, averageWpm: 60 });
    expect(level.wpm).toBe(70);
  });

  test('a win changes nothing until the player asks for a harder one: 20 WPM more', () => {
    const level = new ComputerLevel(store({ 'practice.computer': '90' }));
    level.ended({ won: true, averageWpm: 70 });
    expect(level.wpm).toBe(90);
    level.harder();
    expect(level.wpm).toBe(110);
  });

  test('a Match that was left changes nothing, but shows how fast a new player is', () => {
    const level = new ComputerLevel(store());
    level.ended({ won: null, averageWpm: null });
    expect(level.wpm).toBeNull();
    level.ended({ won: null, averageWpm: 40 });
    expect(level.wpm).toBe(80);
    level.ended({ won: null, averageWpm: 60 });
    expect(level.wpm).toBe(80);
  });

  test('is remembered for the next visit', () => {
    const storage = store();
    new ComputerLevel(storage).ended({ won: false, averageWpm: 50 });
    expect(new ComputerLevel(storage).wpm).toBe(90);
  });

  test('stays between the slowest and the fastest', () => {
    const level = new ComputerLevel(store({ 'practice.computer': String(ADAPT.max - 5) }));
    level.harder();
    expect(level.wpm).toBe(ADAPT.max);
    for (let i = 0; i < 40; i++) level.ended({ won: false, averageWpm: 1 });
    expect(level.wpm).toBe(ADAPT.min);
  });

  test('works with nonsense stored, no storage, or one that refuses', () => {
    expect(new ComputerLevel(store({ 'practice.computer': 'oops' })).wpm).toBeNull();
    const refuses = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
    for (const storage of [null, refuses]) {
      const level = new ComputerLevel(storage);
      level.ended({ won: true, averageWpm: 30 });
      expect(level.wpm).toBe(60);
    }
  });
});
