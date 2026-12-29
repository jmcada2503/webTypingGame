import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena, LIVES } from '../../Arena';
import { POWER_UPS } from '../../registry';
import type { ArenaEvent } from '../../types';
import { seeded } from '../testing';
import extralife from './index';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});
const setup = () => new Arena({ list, powerUps: [...POWER_UPS], random: seeded() });
const fx = (events: ArenaEvent[]) => events.flatMap((e) => (e.type === 'fx' ? [{ name: e.name, side: e.side.name, ...e.data }] : []));
const canWin = (d: Arena, side = d.me) => extralife.canWin!(side, d.other(side), d);

describe('Extra Life: who can win it', () => {
  test('only on the last Life', () => {
    const d = setup();
    const can = [3, 2, 1].map((n) => ((d.me.lives = n), canWin(d)));
    expect(can).toEqual([false, false, true]);
  });

  test('not while holding one', () => {
    const d = setup();
    d.me.lives = 1;
    d.win(d.me, 'extralife');
    expect(canWin(d)).toBe(false);
  });

  test('once per player: used, never again, even back on the last Life; the other side still can', () => {
    const d = setup();
    d.me.lives = d.foe.lives = 1;
    d.win(d.me, 'extralife');
    d.useNext(d.me);
    d.me.lives = 1;
    expect(canWin(d)).toBe(false);
    expect(canWin(d, d.foe)).toBe(true);
  });

  test('the roll follows it', () => {
    const d = setup();
    const rolled = () => new Set(Array.from({ length: 600 }, () => d.roll(d.me))).has('extralife');
    expect(rolled()).toBe(false);
    d.me.lives = 1;
    expect(rolled()).toBe(true);
    d.use(d.me, 'extralife');
    d.me.lives = 1;
    expect(rolled()).toBe(false);
  });
});

describe('Extra Life: using it', () => {
  test('one Life back at once, for the side that used it', () => {
    const d = setup();
    d.me.lives = d.foe.lives = 1;
    d.win(d.me, 'extralife');
    d.drain();
    d.useNext(d.me);
    expect([d.me.lives, d.foe.lives]).toEqual([2, 1]);
    const { events, sounds } = d.drain();
    expect(fx(events)).toEqual([{ name: 'repair', side: 'me', from: 1 }]);
    expect(sounds).toEqual(['extralife.use']);
  });

  test('never above 3: the crew just finds the ship fine', () => {
    const d = setup();
    d.use(d.foe, 'extralife');
    expect(d.foe.lives).toBe(LIVES);
    expect(fx(d.drain().events)).toEqual([{ name: 'inspect', side: 'foe', from: 3 }]);
  });

  test('it buys exactly one more hit', () => {
    const d = setup();
    d.me.lives = 1;
    d.use(d.me, 'extralife');
    const hit = () => {
      d.sendBullet(d.me, { word: 'planet', flightSeconds: 0.5 });
      for (let i = 0; i < 20; i++) d.update(0.05);
    };
    hit();
    expect([d.me.lives, d.winner]).toEqual([1, null]);
    hit();
    expect([d.me.lives, d.winner]).toEqual([0, d.foe]);
  });

  test('nothing after the match is over', () => {
    const d = setup();
    d.me.lives = 0;
    d.winner = d.foe;
    d.use(d.me, 'extralife');
    expect(d.me.lives).toBe(0);
    expect(fx(d.drain().events)).toEqual([]);
  });

  test('leaves no effect, word or loaded power-up behind', () => {
    const d = setup();
    d.me.lives = 1;
    d.use(d.me, 'extralife');
    for (const s of [d.me, d.foe]) expect([s.effects.size, s.bullets.length, s.loaded]).toEqual([0, 0, null]);
  });
});

test('the texts fit the banner', () => {
  expect(extralife.name.length).toBeLessThanOrEqual(12);
  for (const s of [extralife.blurb, extralife.warning]) expect(s.length).toBeLessThanOrEqual(40);
});

test('every sound is finite, audible and does not clip', () => {
  for (const def of Object.values(extralife.sounds)) {
    const samples = [def.render()].flat().flatMap((b) => [...b]);
    const peak = samples.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThanOrEqual(1);
  }
});
