import * as THREE from 'three';
import { beforeAll, describe, expect, test } from 'vitest';
import { loadWordList, type WordList } from '../../../words/wordLists';
import { Arena, type Side } from '../../Arena';
import type { BulletSpec, ArenaEvent, PowerUp, ViewFrame } from '../../types';
import shield from './index';
import { ShieldView } from './view';

let list: WordList;
beforeAll(async () => {
  list = await loadWordList('en');
});

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const plain = (id: PowerUp['id'], more: Partial<PowerUp> = {}): PowerUp => ({ id, name: id, blurb: '', warning: '', strength: 'medium', color: 'fg', kind: 'instant', sounds: { use: { bus: 'effects', render: () => new Float32Array(1) } }, ...more });
const setup = (powerUps: PowerUp[] = [shield, plain('ink')]) => new Arena({ list, powerUps, random: seeded() });
const run = (arena: Arena, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 20); i++) arena.update(0.05);
};
/** A word that lands on `to` at the next update. */
const hit = (arena: Arena, to: Side, spec: Partial<BulletSpec> = {}) => {
  const b = arena.sendBullet(to, { word: 'planet', flight: 0.999, ...spec });
  arena.update(0.05);
  return b;
};
const up = (s: Side) => s.effects.has('shield');
const ofType = <T extends ArenaEvent['type']>(events: ArenaEvent[], type: T) => events.filter((e): e is Extract<ArenaEvent, { type: T }> => e.type === type);

describe('stopping a word', () => {
  test('the next word takes no Life and is gone: nothing flies back', () => {
    const arena = setup();
    arena.use(arena.me, 'shield');
    hit(arena, arena.me);
    expect(arena.me.lives).toBe(3);
    expect(arena.me.bullets).toEqual([]);
    expect(arena.foe.bullets).toEqual([]);
  });

  test('it works once: the word after it takes a Life', () => {
    const arena = setup();
    arena.use(arena.me, 'shield');
    hit(arena, arena.me);
    expect(up(arena.me)).toBe(false);
    hit(arena, arena.me);
    expect(arena.me.lives).toBe(2);
  });

  test('two words landing at the same instant: it stops one', () => {
    const arena = setup();
    arena.use(arena.me, 'shield');
    arena.sendBullet(arena.me, { word: 'river', flight: 0.999 });
    hit(arena, arena.me);
    expect(arena.me.lives).toBe(2);
    expect(arena.foe.bullets).toEqual([]);
  });

  test('it never ends by itself, and a typed word does not use it up', () => {
    const arena = setup();
    arena.use(arena.me, 'shield');
    run(arena, 1200);
    arena.sendBullet(arena.me, { word: 'planet' });
    arena.submit(arena.me, 'planet');
    expect(up(arena.me)).toBe(true);
    expect(ofType(arena.drain().events, 'effectEnded')).toEqual([]);
  });

  test("it saves the last Life, and works for the computer's side too", () => {
    const arena = setup();
    arena.foe.lives = 1;
    arena.use(arena.foe, 'shield');
    hit(arena, arena.foe);
    expect(arena.winner).toBeNull();
    expect(arena.me.bullets).toEqual([]);
  });

  test('a Giant word is stopped like any other', () => {
    const arena = setup();
    arena.use(arena.me, 'shield');
    hit(arena, arena.me, { lives: 2, power: 'giant' });
    expect([arena.me.lives, arena.me.bullets.length, arena.foe.bullets.length]).toEqual([3, 0, 0]);
  });
});

describe('winning one', () => {
  const canWin = (arena: Arena) => shield.canWin!(arena.me, arena.foe, arena);

  test('not while one is held or up; again once it was hit', () => {
    const arena = setup();
    expect(canWin(arena)).toBe(true);
    arena.win(arena.me, 'shield');
    expect(canWin(arena)).toBe(false);
    arena.useNext(arena.me);
    expect(canWin(arena)).toBe(false);
    hit(arena, arena.me);
    expect(canWin(arena)).toBe(true);
  });

  test("the opponent's Shield does not matter", () => {
    const arena = setup();
    arena.use(arena.foe, 'shield');
    expect(canWin(arena)).toBe(true);
  });

  test('the roll never gives a second one', () => {
    const arena = setup();
    arena.use(arena.me, 'shield');
    expect(Array.from({ length: 200 }, () => arena.roll(arena.me))).not.toContain('shield');
  });
});

test('one hit leaves nothing behind', () => {
  const arena = setup();
  arena.use(arena.me, 'shield');
  hit(arena, arena.me);
  expect([arena.me.effects.size, arena.foe.effects.size, arena.me.bullets.length, arena.foe.bullets.length]).toEqual([0, 0, 0, 0]);
});

test('my words on their way to their Shield are not drawn: they left long ago, it would look like firing them again', () => {
  const arena = setup();
  arena.use(arena.foe, 'shield');
  arena.sendBullet(arena.foe, { word: 'planet', flight: 0.99 });
  const said: string[] = [];
  const text = { write() {}, writeScaled: (_c: number, _r: number, s: string) => void said.push(s) };
  const camera = new THREE.PerspectiveCamera();
  camera.updateMatrixWorld();
  const root = new THREE.Object3D();
  root.position.set(0, 0, -20);
  const v = { arena, me: arena.me, foe: arena.foe, dt: 0.02, t: 0, text, attackRect: { col: 40, row: 34, width: 10, height: 2 }, parts: { camera, enemy: { root } } };
  new ShieldView().draw(v as unknown as ViewFrame);
  expect(said).toEqual([]);
});

test('the texts fit', () => {
  expect(shield.name.length).toBeLessThanOrEqual(12);
  expect(shield.blurb.length).toBeLessThanOrEqual(40);
  expect(shield.warning.length).toBeLessThanOrEqual(40);
});

test.each(Object.entries(shield.sounds))('sound %s: finite, heard, not clipped, under a second', (_name, def) => {
  const out = def.render();
  for (const samples of Array.isArray(out) ? out : [out]) {
    let peak = 0;
    for (const x of samples) {
      if (!Number.isFinite(x)) throw new Error('not finite');
      peak = Math.max(peak, Math.abs(x));
    }
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThanOrEqual(1);
    expect(samples.length / 44100).toBeLessThan(1.05);
  }
});
