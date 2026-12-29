import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena } from '../../Arena';
import { seeded } from '../testing';
import ink from './index';
import { CLEAR, COVER, FLY, coverOf } from './rules';
import { CLEAR_ROW, SKY, meltedRows, partedRows, splatMaker, type Splat } from './splat';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});
const setup = (seed = 1) => {
  const d = new Arena({ list, powerUps: [ink], random: seeded(seed) });
  d.immortal = true;
  return d;
};
const run = (d: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 50); i++) d.update(0.02);
};
const splats = (d: Arena) => d.drain().events.filter((e) => e.type === 'fx' && e.id === 'ink' && e.name === 'splat');

describe('ink rules', () => {
  test('the blob flies first, then covers the opponent only, then clears and leaves nothing behind', () => {
    const d = setup();
    d.use(d.me, 'ink');
    run(d, FLY / 2);
    expect(coverOf(d.foe)).toBe(0);
    expect(splats(d)).toHaveLength(0);
    run(d, FLY);
    expect(coverOf(d.foe)).toBe(1);
    expect(coverOf(d.me)).toBe(0);
    expect(splats(d)).toEqual([expect.objectContaining({ side: d.foe })]);
    run(d, COVER - FLY / 2 - CLEAR / 2);
    expect(coverOf(d.foe)).toBeGreaterThan(0);
    expect(coverOf(d.foe)).toBeLessThan(1);
    run(d, CLEAR);
    expect(d.foe.effects.size).toBe(0);
    expect(coverOf(d.foe)).toBe(0);
    expect(d.drain().events.filter((e) => e.type === 'effectEnded')).toHaveLength(1);
  });

  test('used again while covered: still covered, fresh blots on landing, and the time starts over', () => {
    const d = setup();
    d.use(d.me, 'ink');
    run(d, FLY + (COVER - CLEAR) / 2);
    const first = d.foe.effects.get('ink')!.data.seed;
    d.use(d.me, 'ink');
    run(d, FLY / 2);
    expect(coverOf(d.foe)).toBe(1);
    expect(d.foe.effects.get('ink')!.data.seed).toBe(first);
    run(d, FLY);
    expect(d.foe.effects.get('ink')!.data.seed).not.toBe(first);
    run(d, COVER - CLEAR - FLY);
    expect(coverOf(d.foe)).toBe(1);
    run(d, CLEAR + FLY);
    expect(d.foe.effects.size).toBe(0);
  });

  test('used again as it is ending: the second blob still lands', () => {
    const d = setup();
    d.use(d.me, 'ink');
    run(d, FLY + COVER - 0.1);
    d.use(d.me, 'ink');
    d.drain();
    run(d, FLY + 0.1);
    expect(splats(d)).toHaveLength(1);
    expect(coverOf(d.foe)).toBe(1);
  });

  test('two blobs in the air both land; both players can be covered at once', () => {
    const d = setup();
    d.use(d.me, 'ink');
    run(d, FLY / 2);
    d.use(d.me, 'ink');
    d.use(d.foe, 'ink');
    run(d, FLY + 0.1);
    expect(splats(d).map((e) => 'side' in e && e.side.name).sort()).toEqual(['foe', 'foe', 'me']);
    expect([coverOf(d.me), coverOf(d.foe)]).toEqual([1, 1]);
    run(d, COVER + 0.1);
    expect(d.me.effects.size + d.foe.effects.size).toBe(0);
  });

  test('a covered player can still type and attack', () => {
    const d = setup();
    d.sendBullet(d.foe, { word: 'planet' });
    d.use(d.me, 'ink');
    run(d, FLY + 0.5);
    d.submit(d.foe, 'planet');
    d.submit(d.foe, d.foe.attackWord);
    expect(d.foe.bullets).toHaveLength(0);
    expect(d.me.bullets).toHaveLength(1);
  });

  test('the computer: defends about three times as slowly, less near the end, attacks as fast as ever', () => {
    const d = setup();
    const bullet = d.sendBullet(d.foe, { word: 'planet', flightSeconds: 60 });
    const slow = () => ink.botSlowdown!(d.foe, { kind: 'defend', bullet }, d);
    expect(slow()).toBe(1);
    d.use(d.me, 'ink');
    run(d, FLY + 0.5);
    expect(slow()).toBeCloseTo(3);
    expect(ink.botSlowdown!(d.foe, { kind: 'attack' }, d)).toBe(1);
    expect(ink.botSlowdown!(d.me, { kind: 'defend', bullet }, d)).toBe(1);
    run(d, COVER - 0.5 - CLEAR / 2);
    expect(slow()).toBeGreaterThan(1);
    expect(slow()).toBeLessThan(2.9);
  });

  test('the computer keeps it until words fly at the target', () => {
    const d = setup();
    expect(ink.botWants!(d.foe, d.me, d)).toBe(false);
    d.sendBullet(d.foe, { word: 'river' });
    expect(ink.botWants!(d.foe, d.me, d)).toBe(false);
    d.sendBullet(d.me, { word: 'planet' });
    expect(ink.botWants!(d.foe, d.me, d)).toBe(true);
  });
});

describe('ink splat', () => {
  const makeSplat = (seed: number) => splatMaker(seed)(1);
  const coverage = (s: Splat) => s.chars.filter((c) => c !== ' ').length / s.chars.length;

  test('covers 60 to 75% of the sky, never a row the player needs, different every time', { timeout: 30_000 }, () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = makeSplat(seed * 7919);
      expect(coverage(s)).toBeGreaterThan(0.6);
      expect(coverage(s)).toBeLessThan(0.75);
      const rows = meltedRows(s, 0);
      expect(rows.every((r) => r.row >= 0 && r.row < CLEAR_ROW)).toBe(true);
      expect(rows.length).toBeLessThanOrEqual(SKY.rows);
      expect(rows.every((r) => [...r.dark, ...r.shine].every((c) => ' .:*%#@'.includes(c)))).toBe(true);
      seen.add(rows.map((r) => r.dark).join('\n'));
    }
    expect(seen.size).toBe(60);
  });

  test('it opens from the middle: the words come through long before the ink is gone', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = makeSplat(seed);
      const inked = (p: number, from: number, to: number) => partedRows(s, p).reduce((n, r) => n + [...r.dark].slice(from, to).filter((c, i) => c !== ' ' || r.shine[from + i] !== ' ').length, 0);
      const middle = (p: number) => inked(p, 48, 80);
      expect(middle(0.35)).toBeLessThan(middle(0) * 0.45);
      expect(middle(0.6)).toBeLessThan(middle(0) * 0.05);
      expect(inked(0.45, 0, 24) + inked(0.45, 104, 128)).toBeGreaterThan(0); // still running off at the sides
      expect(partedRows(s, 1)).toEqual([]);
      for (const q of [0.2, 0.5, 0.9]) expect(partedRows(s, q).every((r) => r.row < CLEAR_ROW)).toBe(true);
    }
  });

  test('it is short: fully covered for little more than a second', () => {
    expect(COVER - CLEAR).toBeLessThanOrEqual(1.3);
    expect(COVER).toBeLessThanOrEqual(3.5);
  });

  test('it melts down until nothing is left, and never past the sky', () => {
    const s = makeSplat(5);
    const ink = (p: number) => meltedRows(s, p).reduce((n, r) => n + r.spans.reduce((m, [, w]) => m + w, 0), 0);
    expect(ink(0.5)).toBeLessThan(ink(0));
    expect(ink(0.8)).toBeLessThan(ink(0.5));
    expect(ink(1)).toBe(0);
    for (const p of [0.2, 0.5, 0.9]) expect(meltedRows(s, p).every((r) => r.row < CLEAR_ROW)).toBe(true);
  });
});

test('every sound is finite, not silent, not clipped, and short', () => {
  for (const [name, s] of Object.entries(ink.sounds)) {
    const b = s.render() as Float32Array;
    const peak = b.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(b.every(Number.isFinite), name).toBe(true);
    expect(peak, name).toBeGreaterThan(0.05);
    expect(peak, name).toBeLessThan(1);
    expect(b.length / 44100, name).toBeLessThan(1);
  }
});
