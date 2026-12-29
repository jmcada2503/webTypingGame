import { beforeAll, describe, expect, test } from 'vitest';
import { POWER_UPS } from '../powerups/registry';
import { POWER_UP_IDS } from '../powerups/types';
import { loadWordList, type WordList } from '../words/wordLists';
import { MATCH_FLIGHT, MatchEngine } from './MatchEngine';
import { readNetEvent } from './readNetEvent';
import type { NetEvent } from './types';

const GOOD: NetEvent[] = [
  { type: 'shot', i: 3, t: 1.5, word: 'planet' },
  { type: 'defended', i: 3 },
  { type: 'defended', i: '3.2' },
  { type: 'hit', i: 't0', lives: 1 },
  { type: 'presence', idleFor: 2, pace: 3.1 },
  { type: 'peace' },
  { type: 'power', id: 'ink' },
  { type: 'word', i: 4, now: 'stopped', by: 'shield' },
  { type: 'throw', i: 't1', word: 'international', lives: 2, power: 'giant', slow: 1.7 },
  { type: 'back', i: 't2', from: '4.1' },
  { type: 'lives', lives: 2 },
  { type: 'fx', id: 'bigbang', name: 'bang', data: { count: 3, back: 3 } },
];

describe('reading a message', () => {
  test.each(GOOD)('$type passes as it is, without anything extra it carried', (event) => {
    expect(readNetEvent({ ...event, extra: 1 })).toEqual(event);
  });

  test.each([
    null, undefined, 5, 'shot', [], {}, { type: 'nope' }, { type: 'constructor' },
    { type: 'shot', i: -1, t: 0, word: 'a' }, { type: 'shot', i: 1, t: Number.NaN, word: 'a' }, { type: 'shot', i: 1, t: 0, word: 'x'.repeat(41) }, { type: 'shot', i: 1, t: 0 },
    { type: 'defended', i: 1.5 }, { type: 'defended', i: 'x1' }, { type: 'defended', i: '__proto__' }, { type: 'defended' },
    { type: 'hit', i: 1, lives: 4 }, { type: 'hit', i: 1, lives: -1 }, { type: 'hit', i: 1, lives: 0.5 }, { type: 'hit', i: 1, lives: '0' },
    { type: 'presence', idleFor: Number.POSITIVE_INFINITY, pace: 0 }, { type: 'presence', idleFor: 0, pace: null },
    { type: 'power', id: 'toString' }, { type: 'power' },
    { type: 'word', i: 1, now: 'burnt', by: 'shield' }, { type: 'word', i: 1, now: 'gone' },
    { type: 'throw', i: 1, word: 'planet', lives: 1, power: 'giant', slow: 1 }, { type: 'throw', i: 't1', word: 'planet', lives: 3, power: 'giant', slow: 1 }, { type: 'throw', i: 't1', word: 'planet', lives: 1, power: 'giant', slow: 0.1 },
    { type: 'back', i: 't1' }, { type: 'lives', lives: 0 }, { type: 'fx', id: 'ink', name: 'splat', data: null },
  ])('%j is ignored', (raw) => {
    expect(readNetEvent(raw)).toBeNull();
  });
});

describe('a hostile opponent', () => {
  let list: WordList;
  beforeAll(async () => {
    list = await loadWordList('en');
  });
  const engine = () => new MatchEngine({ mode: 'versus', attackWords: { wordAt: () => 'rocket' }, bulletFlightSeconds: 8, shotFlightSeconds: 8, flightRamp: MATCH_FLIGHT, powerUps: { items: POWER_UPS, list } });
  const wordsAt = (m: MatchEngine) => m.arena!.me.bullets.map((b) => b.word);

  test("can't throw a word without using the power-up for it, nor one that isn't a real word", () => {
    const m = engine();
    const giant: NetEvent = { type: 'throw', i: 't0', word: 'international', lives: 2, power: 'giant', slow: 1.7 };
    m.receive(giant);
    expect(wordsAt(m)).toEqual([]);
    m.receive({ type: 'power', id: 'giant' });
    m.receive({ ...giant, word: 'qxzwv' });
    expect(wordsAt(m)).toEqual([]);
    m.receive(giant);
    m.receive({ ...giant, i: 't1' });
    expect(wordsAt(m)).toEqual(['international']);
  });

  test("can't send back a word I never sent, nor the same one twice", () => {
    const m = engine();
    m.receive({ type: 'back', i: 't0', from: 0 });
    expect(wordsAt(m)).toEqual([]);
    m.submit('rocket');
    m.receive({ type: 'back', i: 't0', from: 0 });
    m.receive({ type: 'back', i: 't1', from: 0 });
    expect(wordsAt(m)).toEqual(['rocket']);
  });

  test('the shape a power-up gives my words is mine to work out: a plain Shot stays plain', () => {
    const m = engine();
    m.receive({ type: 'shot', i: 0, t: 0, word: 'planet', power: 'triple' } as NetEvent);
    expect(wordsAt(m)).toEqual(['planet']);
  });

  test('any junk leaves the Match running and answering', { timeout: 30_000 }, () => {
    let seed = 42;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)];
    const values = () => pick([null, undefined, -1, 0, 1, 2, 0.5, 1e12, Number.NaN, '', 'planet', 't0', 't1', '0.1', {}, [], [null], { words: [{ id: 'e0', from: 'x', to: 'y', order: [0] }] }, { words: 5 }, { count: 'a' }, true, ...POWER_UP_IDS]);
    const m = engine();
    for (let n = 0; n < 20_000; n++) {
      const type = pick(['shot', 'defended', 'word', 'throw', 'back', 'lives', 'power', 'fx', 'presence']);
      const base = pick(GOOD.filter((e) => e.type === type)) as unknown as Record<string, unknown>;
      const event = { ...base, [pick(Object.keys(base).filter((k) => k !== 'type'))]: values(), ...(type === 'fx' ? { id: pick(POWER_UP_IDS), name: pick(['back', 'bang', 'burst', 'wait', 'repair', 'inspect', 'x']), data: values() } : {}) };
      expect(() => m.receive(event as unknown as NetEvent), JSON.stringify(event)).not.toThrow();
      if (n % 10 === 0) {
        m.typed('r');
        m.arena!.me.bullets.length = 0; // keep it going: this is not about losing
        expect(() => m.update(0.05)).not.toThrow();
        m.drainOutgoing();
      }
      if (n % 500 === 0) m.submit('rocket');
    }
    expect(m.status).toBe('running');
    expect(m.state().lives).toBe(3);
  });
});
