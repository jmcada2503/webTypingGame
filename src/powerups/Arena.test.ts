import { beforeAll, describe, expect, test } from 'vitest';
import { MatchEngine } from '../match/MatchEngine';
import type { NetEvent } from '../match/types';
import { loadWordList, type WordList } from '../words/wordLists';
import { Bot } from './Bot';
import { Arena, RULES, type Side } from './Arena';
import { POWER_UPS } from './registry';
import type { PowerUp } from './types';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const plain = (id: PowerUp['id'], more: Partial<PowerUp>): PowerUp => ({ id, name: id, blurb: '', warning: '', strength: 'light', color: 'fg', kind: 'instant', sounds: { use: { bus: 'effects', render: () => new Float32Array(1) } }, ...more });
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const fire = (d: Arena, s: Side) => d.submit(s, s.attackWord);
const run = (d: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) d.update(0.05);
};
const LIGHT = plain('rocket', {});
const setup = (powerUps: PowerUp[] = [LIGHT], random = seeded()) => new Arena({ list, powerUps, random });

describe('the match', () => {
  test('my Attack word flies at the opponent; not typed, it takes a Life; three end the match', () => {
    const d = setup();
    fire(d, d.me);
    expect(d.foe.bullets).toHaveLength(1);
    run(d, 11);
    expect(d.foe.lives).toBe(2);
    d.sendBullet(d.foe, { word: 'x', lives: 2, flightSeconds: 1 });
    run(d, 2);
    expect(d.winner).toBe(d.me);
  });

  test('typing a word flying at me destroys it', () => {
    const d = setup();
    d.sendBullet(d.me, { word: 'planet' });
    d.submit(d.me, 'planet');
    expect(d.me.bullets).toEqual([]);
    expect(d.me.lives).toBe(3);
  });
});

describe('winning and holding', () => {
  test('a glowing word gives one power-up; a third one is dropped and the two held stay', () => {
    const d = setup([plain('rocket', {}), plain('ink', { strength: 'medium' }), plain('freeze', { strength: 'strong' })]);
    d.sendBullet(d.me, { word: 'planet', glow: true });
    d.submit(d.me, 'planet');
    expect(d.me.slots).toHaveLength(1);
    d.win(d.me, 'ink');
    const held = [...d.me.slots];
    d.drain();
    d.win(d.me, 'freeze');
    expect(d.me.slots).toEqual(held);
    expect(d.drain().events.map((e) => e.type)).toEqual(['dropped']);
  });

  test('Tab uses the oldest first', () => {
    const d = setup([plain('rocket', {}), plain('ink', {})]);
    d.win(d.me, 'ink');
    d.win(d.me, 'rocket');
    expect([d.useNext(d.me), d.useNext(d.me), d.useNext(d.me)]).toEqual(['ink', 'rocket', null]);
  });

  test('one of the first three words glows', () => {
    for (let seed = 1; seed < 40; seed++) {
      const d = setup([LIGHT], seeded(seed));
      d.immortal = true;
      for (let i = 0; i < RULES.glowWithin; i++) fire(d, d.foe);
      expect(d.me.bullets.some((b) => b.glow)).toBe(true);
    }
  });

  test('words glow 1 in 5 ahead, 1 in 4 even and about 1 in 3 behind, where short ones glow more', () => {
    // Real Attack words, as they come in the first two minutes of a Match.
    const share = (mine: number, theirs: number) => {
      const d = setup();
      [d.me.lives, d.foe.lives] = [mine, theirs];
      const count = { all: [0, 0], short: [0, 0], long: [0, 0] };
      for (let i = 0; i < 40_000; i++) {
        d.time = i % 120;
        fire(d, d.foe);
        const b = d.me.bullets.pop()!;
        for (const k of ['all', b.word.length <= RULES.shortWord ? 'short' : 'long'] as const) {
          count[k][0]++;
          if (b.glow) count[k][1]++;
        }
        d.drain();
      }
      const of = ([n, glowing]: number[]) => glowing / n;
      return { all: of(count.all), short: of(count.short), long: of(count.long) };
    };
    expect(share(3, 2).all).toBeCloseTo(1 / 5, 2);
    expect(share(3, 3).all).toBeCloseTo(1 / 4, 2);
    const behind = share(2, 3);
    expect(behind.short).toBeCloseTo(1.35 / 3, 1);
    expect(behind.long).toBeCloseTo(0.5 / 3, 1);
    expect(behind.all).toBeGreaterThan(0.31);
    expect(behind.all).toBeLessThan(0.38);
  });

  test('the player behind gets strong ones far more often, the one ahead sometimes', () => {
    const d = setup([...POWER_UPS]);
    // Not on the last Life: that has a rule of its own (rescue.test.ts).
    const strong = (mine: number, theirs: number) => {
      d.me.lives = mine;
      d.foe.lives = theirs;
      let n = 0;
      for (let i = 0; i < 4000; i++) if (d.powerUp(d.roll(d.me)!).strength === 'strong') n++;
      return n / 4000;
    };
    expect(strong(2, 3)).toBeCloseTo(0.5, 1);
    expect(strong(3, 2)).toBeCloseTo(0.08, 1);
    expect(strong(3, 2)).toBeGreaterThan(0.04);
  });
});

describe('power-ups that change my next Shot', () => {
  test('no combos: the second one waits for the Attack word after', () => {
    const twice = plain('triple', { kind: 'load', modifyShot: (s) => [...s, ...s] });
    const fast = plain('rocket', { kind: 'load', modifyShot: (s) => s.map((x) => ({ ...x, flightSeconds: 1 })) });
    const d = setup([twice, fast]);
    d.use(d.me, 'triple');
    d.use(d.me, 'rocket');
    expect([d.me.loaded, d.me.waiting]).toEqual(['triple', ['rocket']]);
    fire(d, d.me);
    expect(d.foe.bullets).toHaveLength(2);
    expect(d.me.loaded).toBe('rocket');
    fire(d, d.me);
    expect(d.foe.bullets.at(-1)!.flightSeconds).toBe(1);
    expect(d.me.loaded).toBeNull();
  });
});

test('two computers finish a match with every power-up in play', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const d = setup([...POWER_UPS], seeded(seed * 97));
    const bots = [d.me, d.foe].map((s, i) => new Bot(d, s, { wpm: 25 + i * 10, mistakes: 0.05, usesPowerUps: true }, POWER_UPS));
    for (let i = 0; i < 20 * 900 && !d.winner; i++) {
      bots.forEach((b) => b.update(0.05));
      d.update(0.05);
      d.drain();
    }
    expect(d.winner).not.toBeNull();
  }
});

describe('sending a word back', () => {
  test('it leaves the sky without being destroyed and flies at the other side as it was sent', () => {
    const d = setup([plain('shell', { kind: 'load', modifyShot: (s) => s.map((x) => ({ ...x, power: 'shell' as const, data: { shell: 'on' } })) })]);
    d.use(d.foe, 'shell');
    fire(d, d.foe);
    const [b] = d.me.bullets;
    Object.assign(b.data, { frozenAt: 3 });
    d.drain();
    const back = d.sendBack(d.me, b)!;
    expect(d.me.bullets).toEqual([]);
    expect(d.foe.bullets).toEqual([back]);
    expect(back).toMatchObject({ word: b.word, lives: 1, power: 'shell', flight: 0, glow: false });
    expect(back.data).toEqual({ shell: 'on', returned: true });
    expect(d.drain().events.map((e) => e.type)).toEqual(['fired']);
    expect(d.sendBack(d.me, b)).toBeNull();
  });
});

test("a power-up that can't be used yet stays in its slot and doesn't count", () => {
  let ready = false;
  const d = setup([plain('return', { canUse: () => ready })]);
  d.win(d.me, 'return');
  d.drain();
  expect(d.useNext(d.me)).toBeNull();
  expect(d.me.slots).toEqual(['return']);
  expect(d.me.timesUsed).toBe(0);
  expect(d.drain()).toEqual({ events: [{ type: 'notYet', side: d.me, id: 'return' }], sounds: [] });
  ready = true;
  expect(d.useNext(d.me)).toBe('return');
});

describe('online', () => {
  const online = (powerUps: PowerUp[]) => {
    const sent: NetEvent[] = [];
    const d = new Arena({ list, powerUps, random: seeded(), online: { attackWords: { wordAt: () => 'rocket' }, send: (e) => sent.push(e) } });
    return { d, sent };
  };

  test("the opponent's side is a copy: its words wait at the ship, and only the opponent takes them out", () => {
    const { d } = online([]);
    fire(d, d.me);
    run(d, 30);
    expect(d.foe.bullets.map((b) => b.flight)).toEqual([1]);
    expect(d.foe.lives).toBe(3);
    d.destroy(d.foe, d.foe.bullets[0], 'rocket');
    expect(d.foe.bullets).toHaveLength(1);
    d.receive({ type: 'hit', i: 0, lives: 2 });
    expect([d.foe.bullets.length, d.foe.lives]).toEqual([0, 2]);
  });

  test('a told moment is sent by the side it is about and never made up by the other', () => {
    const { d, sent } = online([plain('scramble', { tells: ['burst'], heard: (_name, data) => (data as { ok?: boolean }).ok ? { clean: 1 } : null })]);
    d.fx('scramble', 'burst', d.me, { n: 1 });
    d.fx('scramble', 'burst', d.foe, { n: 2 });
    expect(sent).toEqual([{ type: 'fx', id: 'scramble', name: 'burst', data: { n: 1 } }]);
    expect(d.drain().events).toHaveLength(1);
    d.receive({ type: 'fx', id: 'scramble', name: 'burst', data: {} });
    d.receive({ type: 'fx', id: 'scramble', name: 'other', data: { ok: true } });
    d.receive({ type: 'fx', id: 'scramble', name: 'burst', data: { ok: true } });
    expect(d.drain().events).toEqual([{ type: 'fx', id: 'scramble', name: 'burst', side: d.foe, data: { clean: 1 } }]);
  });

  test("an Attack word hidden by a power-up doesn't give itself away by its typing sounds", () => {
    let hidden = false;
    const keys: string[] = [];
    const m = new MatchEngine({ mode: 'versus', attackWords: { wordAt: () => 'rocket' }, bulletFlightSeconds: 8, shotFlightSeconds: 8, onKey: (k) => keys.push(k.kind), powerUps: { items: [plain('hack', { hidesAttackWord: () => hidden })], list } });
    m.typed('r');
    hidden = true;
    m.typed('ro');
    expect(keys).toEqual(['match', 'noMatch']);
  });
});
