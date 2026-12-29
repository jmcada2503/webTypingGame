// HACK, the look: my Attack word turned into symbols, or code running over the Enemy ship.
import * as THREE from 'three';
import type { PaletteColor } from '../../../render/AsciiRenderer';
import { SCREEN_TRANSITION } from '../../../render/ScreenFilters';
import { gridRectOf, worldToGrid } from '../../../view/cockpit/gridProjection';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';
import { HACK, isHacked, secondsLeft } from './rules';

/** No letters: nothing the player types can ever match them. */
const SYMBOLS = '#%&@$!?*+=/<>';
/** The hidden Attack word is always this long, whatever its real length. */
const HIDDEN_LENGTH = 8;
const CODE = '01{}<>;/$#()=&*01';
const SLAM_SECONDS = 0.4;
const RESTORED_SECONDS = 1.3;
const TEAR_SECONDS = 0.3;
/** Light, so the Typed word stays readable while the screen tears. */
const TEAR_LEVEL = 0.12;
const LETTERS = 'HACKED';
const LEET = '#4(X3D';

const TERMINAL = { col: 9, row: 18, lines: 9, secondsPerLine: 0.62, lettersPerSecond: 60 };
const SCRIPT = [
  '> PASSWORD: "PASSWORD"',
  '> ACCESS GRANTED. LOL',
  '> HIDE ATTACK.WORD ... OK',
  '> READING YOUR DIARY',
  '> SELLING YOUR COOKIES',
  '> INSTALLING TOOLBAR 7/9',
  '> ORDERING 40 PIZZAS ... OK',
  '> MINING SPACECOINS',
  '> DOWNLOADING MORE RAM',
  '> RENAMING SHIP TO "BOB"',
  '> LAUGHING.EXE',
  '> 99% DONE (IT LIES)',
];

/** The same number in [0, 1) for the same two integers: the animation only depends on `v.t`. */
const noise = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const pick = (s: string, r: number) => s[Math.floor(r * s.length)];
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** HACKED, with a letter breaking now and then. */
const brokenHacked = (tick: number) => [...LETTERS].map((ch, i) => (noise(tick, i + 50) < 0.12 ? LEET[i] : ch)).join('');
const flicker = (tick: number): PaletteColor => (noise(tick, 9) < 0.14 ? 'fg' : noise(tick, 9) < 0.24 ? 'dim' : 'green');

export class HackView implements PowerUpView {
  /** Seconds since each thing started; null = not running. */
  private incoming: number | null = null;
  private outgoing: number | null = null;
  private slam: number | null = null;
  private restored: number | null = null;
  private lost: number | null = null;
  private tear: number | null = null;
  /** Seconds since the hack landed on me: the terminal types along. */
  private hackedFor = 0;
  private readonly ship = new ShipMask();

  on(e: ArenaEvent, v: ViewFrame) {
    if (!('id' in e) || e.id !== 'hack') return;
    const mine = e.side === v.me;
    if (e.type === 'used') {
      if (mine) this.outgoing = 0;
      else this.incoming = 0;
    }
    if (e.type === 'fx' && e.name === 'landed') {
      if (mine) {
        this.slam = this.tear = 0;
        this.hackedFor = 0;
        this.restored = null;
        v.arena.sound('hack.hit');
      } else {
        const at = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
        v.parts.sparks.burst(at.col, at.row, { count: 18, reach: 6, color: 'green', life: 0.45 });
        v.parts.enemy.flash();
        this.lost = null;
        v.arena.sound('hack.breach');
      }
    }
    if (e.type === 'effectEnded') {
      if (mine) this.restored = 0;
      else this.lost = 0;
      v.arena.sound(mine ? 'hack.restored' : 'hack.lost');
    }
  }

  before({ arena, dt, state, me, t }: ViewFrame) {
    if (arena.winner) return this.stop();
    this.tick(dt);
    if (!isHacked(me)) return;
    // Hidden on the screen only: `me` keeps the real word.
    const tick = Math.floor(t * 14);
    state.attackWord = Array.from({ length: HIDDEN_LENGTH }, (_, i) => pick(SYMBOLS, noise(tick + (i % 3), i))).join('');
    if (state.loaded) state.loaded = { ...state.loaded, color: noise(tick, 3) < 0.2 ? 'fg' : 'green' };
  }

  draw(v: ViewFrame) {
    if (v.arena.winner) return;
    if (isHacked(v.foe)) this.drawEnemyHacked(v);
    else if (this.lost !== null) this.drawEnemyBack(v);
    if (isHacked(v.me)) this.drawHacked(v);
    else if (this.restored !== null) this.drawRestored(v);
    if (this.outgoing !== null) this.drawStream(v, this.outgoing, true);
    if (this.incoming !== null) this.drawStream(v, this.incoming, false);
  }

  dispose() {
    this.stop();
  }

  private stop() {
    this.incoming = this.outgoing = this.slam = this.restored = this.lost = null;
    this.setTear(null);
  }

  private tick(dt: number) {
    const age = (x: number | null, end: number) => (x === null || x + dt >= end ? null : x + dt);
    this.incoming = age(this.incoming, HACK.launch * 1.7);
    this.outgoing = age(this.outgoing, HACK.launch * 1.7);
    this.slam = age(this.slam, SLAM_SECONDS);
    this.restored = age(this.restored, RESTORED_SECONDS);
    this.lost = age(this.lost, RESTORED_SECONDS);
    this.hackedFor += dt;
    this.setTear(dt > 0 ? age(this.tear, TEAR_SECONDS) : null); // time stopped (the signal is lost): never stay torn
  }

  /**
   * The picture tears for a moment when the hack lands. The screen changes and the lost signal use the same filter, so it
   * is touched only during my own tear.
   */
  private setTear(tear: number | null) {
    if (this.tear === null) return;
    this.tear = tear;
    SCREEN_TRANSITION.quiet = tear !== null;
    if (tear !== null) SCREEN_TRANSITION.mode = 4;
    SCREEN_TRANSITION.level = tear === null ? 0 : TEAR_LEVEL * (1 - tear / TEAR_SECONDS);
  }

  // ---- code flying between the ships ----

  private drawStream(v: ViewFrame, age: number, up: boolean) {
    const ship = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    const head = age / HACK.launch;
    const [top, bottom] = [Math.round(ship.row), 35];
    const tick = Math.floor(v.t * 24);
    for (let i = 0; i < 11; i++) {
      const side = i / 5 - 1; // -1..1
      const late = noise(i, 1) * 0.15;
      for (let row = top; row <= bottom; row++) {
        const down = (row - top) / (bottom - top);
        const behind = head - late - (up ? 1 - down : down); // how long ago the head passed here
        if (behind < 0 || behind > 0.55) continue;
        const col = lerp(ship.col + side * 5, 64 + side * 19, down);
        const code = pick(CODE, noise(row + (up ? tick : -tick), i)) + pick(CODE, noise(row, i + tick));
        v.text.write(Math.round(col), row, code, behind < 0.1 ? 'fg' : behind < 0.4 ? 'green' : 'dim');
      }
    }
  }

  // ---- I'm hacked ----

  private drawHacked(v: ViewFrame) {
    const tick = Math.floor(v.t * 14);
    const left = secondsLeft(v.me);
    this.drawTerminal(v);
    this.drawNoise(v, tick);

    const bar = 20;
    const full = Math.ceil((left / HACK.seconds) * bar);
    const line = `[${'|'.repeat(full)}${'.'.repeat(bar - full)}] BACK IN ${Math.ceil(left)}S`;
    v.text.fill(45, 34, 39, 1, ' ');
    v.text.write(64 - Math.floor(line.length / 2), 34, line, left < 2 && Math.floor(v.t * 6) % 2 === 0 ? 'fg' : 'green');

    const jitter = noise(tick, 4) < 0.15 ? (noise(tick, 5) - 0.5) * 2 : 0;
    if (v.me.loaded) {
      // The power-up's word keeps the middle, so HACKED goes on both sides of it.
      for (const col of [45, 74]) v.text.writeScaled(col + jitter, 36.1, brokenHacked(tick + col), 1.5, flicker(tick + col));
      return;
    }
    const k = this.slam === null ? 1 : (this.slam / SLAM_SECONDS) ** 2;
    const scale = lerp(9, 2.5, k);
    v.text.writeScaled(63 - 3 * scale + jitter, lerp(20, 34.9, k), brokenHacked(tick), scale, k < 1 ? 'green' : flicker(tick));
  }

  /** The intruder's terminal, in the empty sky on the left (under the flying words). */
  private drawTerminal(v: ViewFrame) {
    const { col, row, lines, secondsPerLine, lettersPerSecond } = TERMINAL;
    const current = Math.floor(this.hackedFor / secondsPerLine);
    v.text.write(col, row - 2, 'ROOT@YOUR-SHIP', 'fg');
    v.text.write(col, row - 1, '-'.repeat(26), 'green');
    const first = Math.max(0, current - lines + 1);
    for (let i = first; i <= current; i++) {
      const s = SCRIPT[i % SCRIPT.length];
      const typed = i < current ? s : `${s.slice(0, Math.floor((this.hackedFor - i * secondsPerLine) * lettersPerSecond))}_`;
      v.text.write(col, row + i - first, typed, i === current ? 'fg' : 'green');
    }
  }

  /** Broken cells on the Cockpit, around the Typed word screen but never on it. */
  private drawNoise(v: ViewFrame, tick: number) {
    for (let i = 0; i < 7; i++) {
      const n = (k: number) => noise(tick, i * 10 + k);
      const length = 3 + Math.floor(n(1) * 8);
      const [from, to] = n(2) < 0.4 ? [33, 43] : [86, 120];
      const col = Math.min(to - length, from + Math.floor(n(3) * (to - from)));
      const row = 34 + Math.floor(n(4) * 9);
      v.text.write(Math.max(from, col), row, Array.from({ length }, (_, j) => pick(SYMBOLS, noise(tick + j, i))).join('').slice(0, to - from), n(5) < 0.6 ? 'green' : 'dim');
    }
  }

  private drawRestored(v: ViewFrame) {
    const age = this.restored!;
    const lit = Math.floor(age * 8) % 2 === 0;
    const s = 'ACCESS RESTORED';
    v.text.writeScaled(64 - (s.length * 1.3) / 2, 33.9, s, 1.3, lit || age > 0.6 ? 'green' : 'fg');
    // Arrows run into the word: it is back, here.
    const r = v.attackRect;
    const step = Math.floor(age * 10) % 3;
    if (!v.me.loaded) v.text.writeScaled(r.col - 5.5 + step * 0.5, r.row, '>>>', r.height, lit ? 'yellow' : 'green');
  }

  // ---- the Enemy ship is hacked ----

  private drawEnemyHacked(v: ViewFrame) {
    const tick = Math.floor(v.t * 12);
    const rows = this.ship.rows(v, tick);
    for (const [row, cols] of rows) {
      const tear = noise(tick, row) < 0.16 ? Math.round((noise(tick, row + 99) - 0.5) * 12) : 0;
      if (tear) for (const c of cols) v.text.write(c, row, ' ');
      for (const c of cols) {
        // Code falls down each column at its own speed.
        const fall = Math.floor(v.t * (7 + noise(c, 1) * 9));
        const n = noise(c, row - fall);
        if (!tear && n < 0.25) continue; // the ship shows through
        v.text.write(c + tear, row, pick(CODE, noise(row - fall, c + 7)), n > 0.93 ? 'fg' : n > 0.4 ? 'green' : 'dim');
      }
    }
    const { col } = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    const tag = `[${brokenHacked(tick)}]`;
    v.text.writeScaled(col - (tag.length * 1.8) / 2, 16.2, tag, 1.8, flicker(tick));
    const s = `CAN'T ATTACK: ${Math.ceil(secondsLeft(v.foe))}S`;
    v.text.write(Math.round(col - s.length / 2), 18, s, 'green');
  }

  private drawEnemyBack(v: ViewFrame) {
    const { col } = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    const s = 'HACK OVER';
    if (Math.floor(this.lost! * 8) % 2 === 0 || this.lost! > 0.6) v.text.writeScaled(col - (s.length * 1.3) / 2, 16.4, s, 1.3, 'dim');
  }
}

/** Which grid cells the Enemy ship covers, a few times per second (it only sways slowly). */
class ShipMask {
  private at = -1;
  private cells = new Map<number, number[]>();
  private readonly ray = new THREE.Raycaster();
  private readonly point = new THREE.Vector2();

  rows({ parts: { enemy, camera } }: ViewFrame, tick: number) {
    if (tick === this.at) return this.cells;
    this.at = tick;
    this.cells = new Map();
    if (!enemy.root.visible) return this.cells;
    const r = gridRectOf(enemy.root, camera, true);
    for (let row = Math.max(0, r.r0); row <= r.r1; row++) {
      const cols: number[] = [];
      for (let col = Math.max(0, r.c0); col <= Math.min(127, r.c1); col++) {
        this.ray.setFromCamera(this.point.set(((col + 0.5) / 128) * 2 - 1, 1 - ((row + 0.5) / 45) * 2), camera);
        if (this.ray.intersectObject(enemy.root, true).some((h) => h.object.visible)) cols.push(col);
      }
      if (cols.length) this.cells.set(row, cols);
    }
    return this.cells;
  }
}
