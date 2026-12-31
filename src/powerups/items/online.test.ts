// The seven power-ups that send, turn back or stop words, between two browsers; and their views when something is missing.
import * as THREE from 'three';
import { beforeAll, describe, expect, test } from 'vitest';
import { createAttackWordSource } from '../../match/attackWords';
import { readNetEvent } from '../../match/readNetEvent';
import type { NetEvent } from '../../match/types';
import type { FrontText } from '../../render/FrontText';
import type { TextGrid } from '../../render/AsciiRenderer';
import type { ViewParts } from '../../view/AsciiGameView';
import { EnemyShip } from '../../view/enemy/EnemyShip';
import { NOT_IDLE } from '../../view/GameViewState';
import { loadWordList, type WordList } from '../../words/wordLists';
import { Arena, type Side } from '../Arena';
import type { ArenaEvent, Bullet, PowerUp, ViewFrame } from '../types';
import bigbang from './bigbang';
import { CHARGE_SECONDS, WAVE_SECONDS } from './bigbang/rules';
import giant from './giant';
import back from './return';
import rocket from './rocket';
import shell from './shell';
import shield from './shield';
import triple from './triple';

const ITEMS: readonly PowerUp[] = [rocket, shell, triple, giant, shield, bigbang, back];
let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

/** Two browsers, `a` and `b`. Messages wait until `deliver`, and pass the same check as real ones. */
function pair() {
  const wires: { to: () => Arena; e: unknown }[] = [];
  const browser = (seed: number, to: () => Arena) =>
    new Arena({ list, powerUps: ITEMS, random: () => 0.99, online: { attackWords: createAttackWordSource(seed, list), send: (e: NetEvent) => void wires.push({ to, e: JSON.parse(JSON.stringify(e)) }) } });
  const a: Arena = browser(1, () => b);
  const b: Arena = browser(2, () => a);
  const deliver = () => {
    for (let w = wires.shift(); w; w = wires.shift()) {
      const e = readNetEvent(w.e);
      expect(e, JSON.stringify(w.e)).not.toBeNull();
      w.to().receive(e!);
    }
  };
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 50); i++) {
      a.update(0.02);
      b.update(0.02);
      deliver();
    }
  };
  return { a, b, deliver, run };
}
const fire = (arena: Arena) => arena.submit(arena.me, arena.me.attackWord);
const words = (s: Side) => s.bullets.map((x) => x.word);
/** What both browsers must agree on: the words at each player, and the Lives. */
const expectSame = (a: Arena, b: Arena) => {
  expect(words(a.me)).toEqual(words(b.foe));
  expect(words(a.foe)).toEqual(words(b.me));
  expect([a.me.lives, a.foe.lives]).toEqual([b.foe.lives, b.me.lives]);
};
const types = (events: ArenaEvent[]) => events.map((e) => (e.type === 'fx' ? `${e.id}.${e.name}` : e.type));

describe('between two browsers', () => {
  test('Big Bang: the words wait only on the side that used it, and each goes back or is destroyed once', () => {
    const { a, b, deliver, run } = pair();
    for (let i = 0; i < 4; i++) {
      fire(b);
      run(0.5);
    }
    const flying = words(a.me);
    a.drain();
    b.drain();
    a.use(a.me, 'bigbang');
    const waiting = a.me.bullets.map((x) => x.flight);
    const copy = b.foe.bullets.map((x) => x.flight);
    a.update(0.1);
    b.update(0.1);
    expect(a.me.bullets.map((x) => x.flight)).toEqual(waiting);
    expect(b.foe.bullets.every((x, i) => x.flight > copy[i])).toBe(true);
    deliver();
    run(CHARGE_SECONDS + WAVE_SECONDS + 0.1);
    expectSame(a, b);
    expect(words(a.me)).toEqual([]);
    expect(words(b.me)).toEqual(flying.slice(0, 3));
    const seen = b.drainEvents();
    expect(seen.find((e) => e.type === 'fx')).toMatchObject({ id: 'bigbang', name: 'bang', side: b.foe, data: { count: 4, back: 3 } });
    expect(types(seen).filter((t) => t === 'destroyed')).toHaveLength(1);
    expect(types(seen).filter((t) => t === 'fired')).toHaveLength(3);
  });

  test('Big Bang: a word typed before the wave gets there does not go back too', () => {
    const { a, b, run } = pair();
    fire(b);
    run(0.2);
    a.use(a.me, 'bigbang');
    a.submit(a.me, a.me.bullets[0].word);
    run(1);
    expectSame(a, b);
    expect(words(b.me)).toEqual([]);
  });

  test('Return: the opponent sees which word, from its own copy, and gets it once', () => {
    const { a, b, run } = pair();
    fire(b);
    run(1);
    const [word] = words(a.me);
    b.drain();
    a.use(a.me, 'return');
    run(0.1);
    expectSame(a, b);
    expect(words(b.me)).toEqual([word]);
    expect(b.me.bullets[0].data.returned).toBe(true);
    expect(b.drainEvents().find((e) => e.type === 'fx')).toMatchObject({ id: 'return', name: 'back', side: b.foe, data: { word } });
  });

  test('Return with nothing flying stays in its slot, and the opponent hears nothing', () => {
    const { a, b, run } = pair();
    a.win(a.me, 'return');
    a.useNext(a.me);
    run(0.1);
    expect(a.me.slots).toEqual(['return']);
    expect(types(a.drainEvents())).toContain('notYet');
    expect(b.drainEvents()).toEqual([]);
  });

  test('Giant word: both have the same word, once, worth 2 Lives', () => {
    const { a, b, run } = pair();
    a.use(a.me, 'giant');
    run(0.1);
    expectSame(a, b);
    expect(b.me.bullets).toHaveLength(1);
    expect(b.me.bullets[0]).toMatchObject({ power: 'giant', lives: 2 });
    run(18);
    expectSame(a, b);
    expect(b.me.lives).toBe(1);
  });

  test('Shield: it breaks on both screens, and no Life is lost', () => {
    const { a, b, run } = pair();
    a.use(a.me, 'shield');
    fire(b);
    run(11);
    expectSame(a, b);
    expect([a.me.lives, a.me.effects.size, b.foe.effects.size]).toEqual([3, 0, 0]);
    expect(types(b.drainEvents())).toContain('blocked');
  });

  test('Shell and Triple shot: one typing cracks the shell, or takes one of the three, on both screens', () => {
    const { a, b, run } = pair();
    a.use(a.me, 'shell');
    a.use(a.me, 'triple');
    fire(a);
    fire(a);
    run(0.5);
    expect(words(b.me)).toHaveLength(4);
    const [shelled, one] = words(b.me);
    b.submit(b.me, shelled);
    b.submit(b.me, one);
    run(0.1);
    expectSame(a, b);
    expect(words(b.me)).toEqual([shelled, one, one]);
    expect(types(a.drainEvents())).toEqual(expect.arrayContaining(['absorbed', 'destroyed']));
    b.submit(b.me, shelled);
    run(0.1);
    expect(words(a.foe)).toEqual([one, one]);
  });

  test.each([null, 7, 'x', [], {}, { id: 3 }, { id: 'nowhere', word: 'planet' }])('Return ignores a message that makes no sense: %j', (data) => {
    const { a } = pair();
    expect(back.heard!('back', data, a.foe, a)).toBeNull();
  });

  test.each([null, 7, 'x', {}, { count: 2 }, { count: 1, back: 2 }, { count: -1, back: -1 }, { count: 1e9, back: 0 }, { count: 2.5, back: 1 }, { count: '2', back: '1' }])('Big Bang ignores a message that makes no sense: %j', (data) => {
    const { a } = pair();
    expect(bigbang.heard!('bang', data, a.foe, a)).toBeNull();
  });
});

// ---- the views ----

/** A screen on which no flying word can be found. */
function emptyScreen(arena: Arena): ViewFrame {
  const nothing = () => {};
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  camera.position.set(0, 0, 7);
  camera.updateMatrixWorld();
  const parts = {
    scene: new THREE.Scene(),
    camera,
    enemy: new EnemyShip(),
    cockpit: { radar: { innerBox: () => ({ c0: 105, r0: 36, c1: 118, r1: 41 }) } },
    words: { placeOf: () => null, laneOf: () => 0, take: () => null },
    sparks: { burst: nothing },
    attackSparks: { fire: nothing },
    hitFx: { explode: nothing, resetCamera: nothing },
    shotHitFx: { hit: nothing },
    destroyFx: { burst: nothing },
  } as unknown as ViewParts;
  const text = { cols: 128, rows: 45, write: nothing, writeScaled: nothing, picture: nothing, fill: nothing } as unknown as TextGrid;
  const front = { write: nothing, center: nothing, picture: nothing, fill: nothing } as unknown as FrontText;
  return {
    dt: 0.05, t: 1, held: false, arena, me: arena.me, foe: arena.foe, text, front, parts, attackRect: { col: 58, row: 35, width: 12, height: 2 },
    state: { lives: 3, typedWord: '', attackWord: arena.me.attackWord, wordBullets: [], shots: [], enemyDamage: 0, pace: { player: 0, enemy: 0 }, idle: NOT_IDLE, loaded: { scale: 2, color: 'red', rows: 0 } },
  };
}

describe.each(ITEMS.map((p) => [p.id, p] as const))('the view of %s', (id, item) => {
  const gone = (side: Side): Bullet => ({ id: `gone-${side.name}`, word: 'planet', flight: 1, flightSeconds: 10, glow: false, lives: id === 'giant' ? 2 : 1, power: id, data: { shell: 'on', volley: {}, place: 1, returned: true }, warned: true });

  test('hears of words, uses and ends it never saw begin, and never throws', () => {
    const arena = new Arena({ list, powerUps: ITEMS });
    const v = emptyScreen(arena);
    const view = item.view!();
    const frame = () => {
      view.before?.(v);
      view.draw?.(v);
      view.drawLoaded?.(v);
    };
    for (const side of [arena.me, arena.foe]) {
      const bullet = gone(side);
      const events: ArenaEvent[] = [
        { type: 'fired', side, bullet },
        { type: 'destroyed', side, bullet, by: 'typed' },
        { type: 'destroyed', side, bullet, by: 'bigbang' },
        { type: 'arrived', side, bullet },
        { type: 'blocked', side, bullet, by: 'shield' },
        { type: 'absorbed', side, bullet, by: 'shell' },
        { type: 'loadedShotFired', side, id, bullets: [] },
        { type: 'used', side, id },
        { type: 'notYet', side, id },
        { type: 'effectEnded', side, id },
        { type: 'fx', side, id: 'bigbang', name: 'bang', data: { count: 2, back: 2 } },
        { type: 'fx', side, id: 'bigbang', name: 'back', data: { id: bullet.id, word: bullet.word } },
        { type: 'fx', side, id: 'return', name: 'back', data: { id: bullet.id, word: bullet.word } },
        { type: 'over', winner: side },
      ];
      for (const e of events) {
        view.on?.(e, v);
        for (let i = 0; i < 30; i++) frame();
      }
    }
    // Words that are in the sky but not on the screen yet, on both sides.
    arena.me.bullets.push(gone(arena.me));
    arena.foe.bullets.push(gone(arena.foe));
    for (const b of [...arena.me.bullets, ...arena.foe.bullets]) item.wordLook?.(b, arena.me, arena, 1);
    frame();
    view.dispose?.();
  });
});
