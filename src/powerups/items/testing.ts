// For the tests of the power-ups: two browsers playing each other, and a screen that draws nothing.
import * as THREE from 'three';
import { createAttackWordSource } from '../../match/attackWords';
import { readNetEvent } from '../../match/readNetEvent';
import { EnemyShip } from '../../view/enemy/EnemyShip';
import { NOT_IDLE, type GameViewState } from '../../view/GameViewState';
import type { WordList } from '../../words/wordLists';
import { Arena } from '../Arena';
import type { PowerUp, PowerUpView, ViewFrame } from '../types';

/** The same dice every time. */
export const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const FRAME = 1 / 60;

/**
 * Two browsers, `a` and `b`: in each one, `me` is the player there and `foe` its copy of the other. Messages cross as JSON,
 * in order, `latency` seconds late, and are checked on arrival like in a Match.
 */
export function twoBrowsers(list: WordList, powerUps: readonly PowerUp[], { latency = 0.1, seed = 1 } = {}) {
  let now = 0;
  const wire: { at: number; to: 'a' | 'b'; json: string }[] = [];
  const browser = (to: 'a' | 'b', n: number) =>
    new Arena({
      list,
      powerUps,
      random: seeded(seed + n),
      online: { attackWords: createAttackWordSource(seed + n, list), send: (event) => wire.push({ at: now + latency, to, json: JSON.stringify(event) }) },
    });
  const a = browser('b', 1);
  const b = browser('a', 2);
  const both = { a, b };
  /** Moves time in both. `lose`: drop this message. */
  const run = (seconds: number, { lose }: { lose?: (json: string) => boolean } = {}) => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      now += FRAME;
      a.update(FRAME);
      b.update(FRAME);
      while (wire.length > 0 && wire[0].at <= now) {
        const { to, json } = wire.shift()!;
        const event = lose?.(json) ? null : readNetEvent(JSON.parse(json));
        if (event) both[to].receive(event);
      }
    }
  };
  /** `wire`: the messages still on their way. */
  return { a, b, run, wire };
}

/** Everything a view may draw with, without a browser: it only remembers the sounds. */
export function blindScreen(arena: Arena, views: readonly PowerUpView[]) {
  const nothing = () => {};
  const enemy = new EnemyShip();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  camera.position.z = 7;
  camera.updateMatrixWorld();
  const canvas = { write: nothing, writeScaled: nothing, fill: nothing, center: nothing };
  const parts = {
    enemy,
    camera,
    sparks: { burst: nothing },
    words: { laneOf: () => 0, placeOf: () => null },
    cockpit: { centerCell: { col: 64, row: 40 }, attackRect: { col: 90, row: 36, width: 8, height: 1 }, damageParts: { consoles: { lives: { group: new THREE.Group() } } } },
  };
  let t = 0;
  const sounds: string[] = [];
  /** One frame, as the page does it: the events, then `before`, then `draw`. */
  const frame = (dt = FRAME, { held = false } = {}) => {
    t += dt;
    const { me, foe } = arena;
    const state: GameViewState = {
      lives: me.lives,
      typedWord: me.typed,
      attackWord: me.attackWord,
      wordBullets: me.bullets.map((b) => ({ id: b.id, word: b.word, flight: b.flight })),
      shots: foe.bullets.map((b) => ({ id: b.id, word: b.word, flight: b.flight })),
      enemyDamage: 0,
      pace: { player: 0, enemy: 0 },
      idle: NOT_IDLE,
    };
    const v = { dt, t, arena, held, me, foe, state, text: canvas, front: canvas, parts, attackRect: parts.cockpit.attackRect } as unknown as ViewFrame;
    const heard = arena.drain();
    for (const e of heard.events) for (const view of views) view.on?.(e, v);
    for (const view of views) view.before?.(v);
    for (const view of views) view.draw?.(v);
    sounds.push(...heard.sounds, ...arena.drain().sounds);
    return v;
  };
  return { frame, sounds, enemy };
}
