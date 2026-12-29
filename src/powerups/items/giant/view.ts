// What happens around the Giant word on one player's screen: mine leaving, theirs breaking or crashing, its rumble.
import * as THREE from 'three';
import type { PaletteColor, TextGrid } from '../../../render/AsciiRenderer';
import { ASCII_STYLE } from '../../../render/asciiStyle';
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { WordLook } from '../../../view/GameViewState';
import type { ArenaEvent, Bullet, PowerUpView, ViewFrame } from '../../types';
import { EMBER_LOOP, giantAt, noise, rock } from './look';
import { FALL, wordCols, type Place } from './path';
import { isGiant } from './rules';

const LAUNCH_SECONDS = 0.95;
const BLAST_SECONDS = 0.9;
const CRACK_SECONDS = 1.6;
const SAY_SECONDS = 1.5;
const JOLT_SECONDS = 0.8;
/** Nothing of mine is drawn below this row: the Attack word and the Typed word are there. */
const FLOOR = 34;
const { cols: COLS, rows: ROWS } = ASCII_STYLE.grid;
const MIDDLE = COLS / 2;
/** A cell's height / width. */
const ASPECT = ASCII_STYLE.referenceCell.height / ASCII_STYLE.referenceCell.width;
/** Seconds until the first rumble, and between them: `slow` when it is far, down to `slow - faster` when it is near. */
const RUMBLE = { first: 0.6, slow: 3, faster: 1.8 };
const HEAT = '.+*#@';
const HEAT_COLORS: PaletteColor[] = ['red', 'red', 'yellow', 'yellow', 'fg'];

/** Mine leaving my ship. */
interface Launch { id: string; word: string; age: number }
interface Blast { col: number; row: number; w: number; h: number; age: number; seed: number }
/** Big words on the screen: what just happened. */
interface Say { text: string; scale: number; color: PaletteColor; age: number }
interface Later { in: number; run: (v: ViewFrame) => void }

export class GiantView implements PowerUpView {
  private launches: Launch[] = [];
  private blasts: Blast[] = [];
  private says: Say[] = [];
  private later: Later[] = [];
  private crack: { age: number; seed: number } | null = null;
  private jolt: { age: number; size: number } | null = null;
  private rumbleIn = RUMBLE.first;
  /** The ones whose fall was already heard. */
  private readonly fell = new WeakSet<Bullet>();

  on(e: ArenaEvent, v: ViewFrame) {
    if (!('bullet' in e) || !isGiant(e.bullet)) return;
    const atMe = e.side === v.me;
    if (e.type === 'fired' && e.bullet.power === 'giant') {
      // `side` is the one who fired it.
      if (atMe) this.launches.push({ id: `giant-launch-${e.bullet.id}`, word: e.bullet.word, age: 0 });
      else {
        const g = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
        v.parts.sparks.burst(g.col, g.row, { count: 26, reach: 7, life: 0.6, color: 'red' });
      }
    }
    if (e.type === 'destroyed') {
      if (atMe) this.broken(e.bullet, v);
      else this.say('THEY BROKE IT!', 1.6, 'dim');
    }
    if (e.type === 'arrived') {
      if (atMe) this.crashed(e.bullet, v);
      else this.hitThem(e.bullet, v);
    }
  }

  before(v: ViewFrame) {
    for (const l of this.launches) l.age += v.dt;
    this.launches = this.launches.filter((l) => l.age < LAUNCH_SECONDS);
    // Mine leaves my ship as a real flying word, only on this screen.
    for (const l of this.launches) v.state.wordBullets.push({ id: l.id, word: l.word, flight: 0, look: launchLook(l, v.t) });
    this.rumble(v);
    // The Cockpit's text is placed with the camera as last drawn: put it back first, or the text shakes too.
    if (this.jolt) {
      v.parts.hitFx.resetCamera();
      v.parts.camera.updateMatrixWorld();
    }
  }

  draw(v: ViewFrame) {
    for (const l of this.later) l.in -= v.dt;
    const due = this.later.filter((l) => l.in <= 0);
    this.later = this.later.filter((l) => l.in > 0);
    for (const l of due) l.run(v);

    if (this.jolt && (this.jolt.age += v.dt) >= JOLT_SECONDS) this.jolt = null;
    if (this.jolt) shakeWorld(v, this.jolt.age, this.jolt.size);
    for (const b of this.blasts) if ((b.age += v.dt) > 0) drawBlast(v.text, b);
    this.blasts = this.blasts.filter((b) => b.age < BLAST_SECONDS);
    if (this.crack && (this.crack.age += v.dt) >= CRACK_SECONDS) this.crack = null;
    if (this.crack) drawCrack(v.text, this.crack.age, this.crack.seed);
    for (const s of this.says) s.age += v.dt;
    this.says = this.says.filter((s) => s.age < SAY_SECONDS);
    const last = this.says.at(-1);
    if (last) drawSay(v.text, last);
  }

  dispose() {
    this.launches = [];
    this.blasts = [];
    this.says = [];
    this.later = [];
    this.crack = null;
    this.jolt = null;
  }

  // ---- what happened to it ----

  /** It was destroyed on its way at me. */
  private broken(b: Bullet, v: ViewFrame) {
    const at = giantAt(b, v.me, v.arena, v.t);
    const letters = [...b.word];
    this.blast(at, letters.length, 1);
    this.debris(at, wordCols(letters.length, at.rows) * 0.7, 3);
    // Its letters fly off as big as they were (the normal effect adds its own small ones).
    v.parts.destroyFx.burst({ letters, center: onGrid(v, at.col, at.row), em: (at.rows / ROWS) * viewHeight(v) });
    this.jolt = { age: 0, size: 0.04 };
    v.arena.sound('giant.broken');
  }

  /** It crashed onto my ship. */
  private crashed(b: Bullet, v: ViewFrame) {
    const at = giantAt(b, v.me, v.arena, v.t);
    this.blast(at, [...b.word].length, 1.05);
    this.debris({ ...at, row: 26 }, 70, 5);
    this.jolt = { age: 0, size: 0.08 };
    this.crack = { age: 0, seed: Math.random() * 100 };
    this.say(`-${b.lives} LIVES`, 5, 'red');
    v.arena.sound('giant.crash');
  }

  /** Mine crashed onto the Enemy ship. */
  private hitThem(b: Bullet, v: ViewFrame) {
    // Not now: this frame's normal hit effect would replace it.
    this.later.push({ in: 0, run: ({ parts }) => (parts.shotHitFx.hit(5), parts.enemy.flash()) });
    this.later.push({ in: 0.3, run: ({ parts }) => parts.enemy.flash() });
    this.jolt = { age: 0, size: 0.03 };
    this.say(`-${b.lives} LIVES`, 3, 'green');
    v.arena.sound('giant.hit');
  }

  private say(text: string, scale: number, color: PaletteColor) {
    this.says.push({ text, scale, color, age: 0 });
  }

  /** One big blast in the middle and a chain of smaller ones along the word. */
  private blast(at: Place, letters: number, size: number) {
    const w = (wordCols(letters, at.rows) / 2) * size;
    this.blasts.push({ col: at.col, row: at.row, w: w * 0.75, h: at.rows * 1.9 * size, age: 0, seed: Math.random() * 100 });
    for (const [i, x] of [-0.85, 0.85, -0.45, 0.5].entries())
      this.blasts.push({ col: at.col + x * w, row: at.row + (i % 2 ? 1 : -1) * at.rows * 0.3, w: w * 0.36, h: at.rows * 1.15 * size, age: -0.09 * (i + 1), seed: Math.random() * 100 });
  }

  private debris(at: Place, spread: number, count: number) {
    for (let i = 0; i < count; i++) {
      const x = (i / (count - 1) - 0.5) * spread;
      this.later.push({ in: 0.07 * Math.abs(i - (count - 1) / 2), run: (v) => v.parts.hitFx.explode(onGrid(v, at.col + x, at.row)) });
    }
  }

  /** The rumble while it hangs, faster as it gets near, and the whistle of the fall. */
  private rumble(v: ViewFrame) {
    const near = v.me.bullets.filter((b) => isGiant(b) && v.arena.rate(v.me, b) > 0).sort((a, b) => b.flight - a.flight)[0];
    if (!near) this.rumbleIn = RUMBLE.first;
    else if (near.flight >= FALL) {
      if (!this.fell.has(near)) v.arena.sound('giant.fall');
      this.fell.add(near);
    } else if ((this.rumbleIn -= v.dt) <= 0) {
      v.arena.sound('giant.rumble');
      this.rumbleIn = RUMBLE.slow - RUMBLE.faster * near.flight;
    }
  }
}

/** Under the flying words, so it never hides the one being typed. */
function drawSay(text: TextGrid, s: Say) {
  if (s.age <= 0.3 && Math.floor(s.age * 14) % 2 === 1) return; // it blinks in
  const pop = s.scale * (1 + 0.6 * Math.max(0, 1 - s.age / 0.12));
  const [w, row] = [s.text.length * pop, 17 - pop / 2];
  text.fill(Math.floor(MIDDLE - w / 2) - 1, Math.floor(row), Math.ceil(w) + 2, Math.ceil(pop) + 1, ' ');
  text.writeScaled(MIDDLE - w / 2, row, s.text, pop, s.color);
}

/**
 * Shakes everything but the Cockpit's text, which is already on the grid: the Typed word must stay still to be read.
 * (`before` puts the camera back every frame.)
 */
function shakeWorld(v: ViewFrame, age: number, size: number) {
  const k = size * (1 - age / JOLT_SECONDS) ** 2;
  v.parts.camera.position.x += Math.sin(age * 53) * k;
  v.parts.camera.position.y += Math.sin(age * 67 + 1) * k;
}

/** From my ship to the Enemy ship: it heaves itself off the Cockpit, then shoots away. */
function launchLook(l: Launch, t: number): Partial<WordLook> {
  const k = Math.min(1, l.age / LAUNCH_SECONDS);
  const go = k ** 3;
  const shake = 0.35 * (1 - k);
  // The size follows the distance, like everything else that flies away.
  const rows = 1 / (1 / 6 + (1 / 0.5 - 1 / 6) * go);
  return {
    at: { col: MIDDLE + Math.sin(t * 41) * shake * ASPECT, row: 30 + (9.5 - 30) * (1 - (rows - 0.5) / 5.5) + Math.sin(t * 33) * shake, rows },
    color: 'red',
    decor: rock(Math.floor(t * 14) % EMBER_LOOP, true),
  };
}

/** How far from the camera (at z = 7) a word placed on the grid is, in world units, and how high the view is there. */
const DEPTH = 5;
const viewHeight = (v: ViewFrame) => 2 * DEPTH * Math.tan(THREE.MathUtils.degToRad(v.parts.camera.fov / 2));

/** The world point at a grid cell, where the shared effects can start. */
function onGrid(v: ViewFrame, col: number, row: number) {
  const viewH = viewHeight(v);
  return new THREE.Vector3((col / COLS - 0.5) * viewH * v.parts.camera.aspect, (0.5 - row / ROWS) * viewH, 7 - DEPTH);
}

/** A lumpy fireball in grid characters that grows fast, then breaks apart. */
function drawBlast(text: TextGrid, b: Blast) {
  const k = b.age / BLAST_SECONDS;
  const grow = Math.min(1, Math.sqrt(k / 0.3));
  const [w, h] = [b.w * grow, b.h * grow];
  for (let r = Math.max(0, Math.floor(b.row - h * 1.4)); r <= Math.min(FLOOR - 1, b.row + h * 1.4); r++)
    for (let c = Math.max(0, Math.floor(b.col - w * 1.4)); c <= Math.min(COLS - 1, b.col + w * 1.4); c++) {
      const [x, y] = [(c + 0.5 - b.col) / w, (r + 0.5 - b.row) / h];
      const a = Math.atan2(y, x);
      const d = Math.hypot(x, y) / (1 + 0.22 * Math.sin(3 * a + b.seed) + 0.14 * Math.sin(7 * a + b.seed * 2));
      if (d >= 1) continue;
      const heat = (1 - d) * (1.25 - k) + noise(c, r, b.seed) * 0.35 - k * 0.6;
      if (heat <= 0.05) continue;
      const i = Math.min(HEAT.length - 1, Math.floor(heat * HEAT.length));
      text.write(c, r, HEAT[i], HEAT_COLORS[i]);
    }
}

/** My windshield cracks where it hit, then the cracks go one by one. */
function drawCrack(text: TextGrid, age: number, seed: number) {
  const reach = Math.min(1, age / 0.12);
  const fade = Math.max(0, (age - 0.7) / (CRACK_SECONDS - 0.7));
  const RAYS = 11;
  for (let i = 0; i < RAYS; i++) {
    // Upwards and sideways only: below is the Cockpit's text.
    let a = Math.PI * (0.02 + (0.96 * (i + 0.5 * noise(i, 1, seed))) / RAYS);
    let [x, y] = [MIDDLE, 30];
    const steps = (22 + 34 * noise(i, 2, seed)) * reach;
    for (let s = 0; s < steps; s++) {
      if (s % 5 === 4) a += (noise(i, s, seed) - 0.5) * 0.9;
      x += Math.cos(a) * 1.25;
      y -= Math.sin(a) / 1.3;
      if (y < 0 || y >= FLOOR || x < 0 || x >= COLS) break;
      if (noise(i, s, seed + 4) < fade) continue;
      const dir = ((a % Math.PI) + Math.PI) % Math.PI;
      const ch = dir < 0.4 || dir > 2.74 ? '_' : dir < 1.2 ? '/' : dir < 1.94 ? '|' : '\\';
      text.write(Math.floor(x), Math.floor(y), ch, s < 5 && age < 0.4 ? 'red' : 'fg');
    }
  }
}
