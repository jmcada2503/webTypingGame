import { beforeAll, describe, expect, test } from 'vitest';
import { SCREEN_FLIP, SCREEN_TRANSITION } from '../../render/ScreenFilters';
import { loadWordList, type WordList } from '../../words/wordLists';
import type { Arena } from '../Arena';
import type { PowerUp } from '../types';
import extralife from './extralife';
import flip from './flip';
import freeze from './freeze';
import hack from './hack';
import ink from './ink';
import scramble from './scramble';
import { blindScreen, seeded, twoBrowsers } from './testing';

const ALL: PowerUp[] = [ink, hack, flip, scramble, freeze, extralife];

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const fx = (d: Arena) => d.drain().events.flatMap((e) => (e.type === 'fx' ? [`${e.name} on ${e.side.name}`] : []));
const fire = (d: Arena) => d.submit(d.me, d.me.attackWord);

describe('two browsers', () => {
  test.each([
    [ink, 'splat'],
    [hack, 'landed'],
    [flip, 'turned'],
  ])('$id: it lands on the opponent in both, once, and ends by itself; only the use is told', (p, name) => {
    const { a, b, run, wire } = twoBrowsers(list, [p]);
    a.use(a.me, p.id);
    expect(wire.map((m) => JSON.parse(m.json).type)).toEqual(['power']);
    run(1);
    expect([fx(a), fx(b)]).toEqual([[`${name} on foe`], [`${name} on me`]]);
    expect([a.foe.effects.has(p.id), b.me.effects.has(p.id)]).toEqual([true, true]);
    expect(a.me.effects.size + b.foe.effects.size).toBe(0);
    run(9);
    expect(a.foe.effects.size + b.me.effects.size).toBe(0);
    expect(wire).toEqual([]);
  });

  test('hack: the typing sounds are told not to give the hidden word away', () => {
    const { a, b, run } = twoBrowsers(list, [hack]);
    a.use(a.me, 'hack');
    run(1);
    expect([hack.hidesAttackWord!(b.me), hack.hidesAttackWord!(a.me)]).toEqual([true, false]);
  });

  test('freeze: the words flying at the one who used it stop in both browsers', () => {
    const { a, b, run } = twoBrowsers(list, [freeze]);
    fire(b);
    fire(a);
    run(2.5);
    a.use(a.me, 'freeze');
    run(0.5);
    const at = [a.me.bullets[0].flight, b.foe.bullets[0].flight];
    run(3);
    expect([a.me.bullets[0].flight, b.foe.bullets[0].flight]).toEqual(at);
    expect(b.me.bullets[0].flight).toBeGreaterThan(0.4); // theirs flies on
    run(3);
    expect(a.me.bullets[0].flight).toBeGreaterThan(at[0]);
  });

  test('extra life: both count the same Lives and show the same repair', () => {
    const { a, b, run } = twoBrowsers(list, [extralife]);
    a.me.lives = b.foe.lives = 1;
    a.use(a.me, 'extralife');
    run(0.5);
    expect([a.me.lives, b.foe.lives, a.foe.lives, b.me.lives]).toEqual([2, 2, 3, 3]);
    expect([fx(a), fx(b)]).toEqual([['repair on me'], ['repair on foe']]);
  });
});

describe('the views', () => {
  /** Both players use everything and type at random while messages get lost: nothing may throw. */
  test.each([[0, 1], [0, 2], [0.3, 1], [0.3, 2]])('never throw, with %f of the messages lost (seed %i)', { timeout: 30_000 }, (lost, seed) => {
    const dice = seeded(seed);
    const { a, b, run } = twoBrowsers(list, ALL, { seed, latency: 0.3 });
    a.immortal = b.immortal = true;
    const screens = [a, b].map((d) => ({ d, views: ALL.map((p) => p.view!()) })).map(({ d, views }) => ({ views, screen: blindScreen(d, views) }));
    const lose = (json: string) => !json.includes('"shot"') && dice() < lost;
    for (let i = 0; i < 40; i++) {
      for (const d of [a, b]) {
        if (dice() < 0.5) d.use(d.me, ALL[Math.floor(dice() * ALL.length)].id);
        if (dice() < 0.4) fire(d);
        if (dice() < 0.4 && d.me.bullets.length > 0) d.submit(d.me, d.me.bullets[Math.floor(dice() * d.me.bullets.length)].word);
      }
      for (let k = 0; k < 10; k++) {
        run(0.05, { lose });
        for (const s of screens) s.screen.frame(0.05); // slow frames: drawing all of them takes long
      }
      for (const s of screens) s.screen.frame(0, { held: true });
    }
    a.winner = a.me;
    b.winner = b.foe;
    for (const s of screens) {
      for (let i = 0; i < 40; i++) s.screen.frame(0.05);
      s.views.forEach((view) => view.dispose?.());
    }
    expect([SCREEN_FLIP.angle, SCREEN_TRANSITION.level]).toEqual([0, 0]);
  });

  test('an event about something that is already gone is fine', () => {
    for (const p of ALL) {
      const { a } = twoBrowsers(list, ALL);
      const { frame } = blindScreen(a, [p.view!()]);
      for (const side of [a.me, a.foe]) {
        a.startEffect(side, p.id, 1);
        a.endEffect(side, p.id);
        a.use(side, p.id);
        side.effects.clear();
        side.bullets = [];
      }
      expect(() => frame()).not.toThrow();
    }
  });
});
