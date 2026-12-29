// The Shield on one player's screen: my bubble over the Cockpit, theirs around the Enemy ship, and a word breaking on it.
import type { PaletteColor } from '../../../render/AsciiRenderer';
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { WordPlace } from '../../../view/words/WordBulletSprites';
import type { ArenaEvent, Bullet, PowerUpView, ViewFrame } from '../../types';
import { isUp } from './rules';

/** My bubble: a flat dome over the Cockpit, in grid cells. It stays above the Cockpit's own readouts. */
const DOME = { left: 6, right: 122, top: 25.6, foot: 33.5, limit: 33 };
/** Theirs: an ellipse around the Enemy ship. */
const RING = { rx: 41, ry: 8.8 };
/** Where my Shot hits it, from the ship's center: its left shoulder, clear of the words leaving the ship. */
const SHOULDER = { col: -20, row: RING.ry * Math.sqrt(1 - (20 / RING.rx) ** 2) };
const RISE = 0.45;
/** After a hit: the edge swings, then breaks up. */
const HIT = { swing: 0.32, end: 0.85, text: 1.5 };
/** My Shot is shown flying into their bubble for its last moments. */
const RAM = 0.5;
/** A cell's height / width. */
const CELL_ASPECT = 1.6;
const TITLE = 'BLOCKED!';

type Point = { col: number; row: number };
/** `push`: how far the word dents the edge, in rows. */
interface Hit { mine: boolean; age: number; at: Point & { halfW: number }; push: number }
interface Pen { color: (p: Point, i: number) => PaletteColor; glyph?: (i: number) => string | null; skip?: (i: number) => boolean }

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mixN = (a: number, b: number, k: number) => a + (b - a) * k;
const backOut = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const hash = (a: number, b = 0) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;

export class ShieldView implements PowerUpView {
  private readonly age = { me: 0, foe: 0 };
  private hits: Hit[] = [];

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'used' && e.id === 'shield') {
      this.age[e.side.name] = 0;
      if (e.side === v.me) v.parts.sparks.burst(64, 31, { count: 26, reach: 9, life: 0.45, color: 'fg' });
      else v.parts.enemy.flash();
    }
    if (e.type === 'blocked' && e.by === 'shield') this.hit(e.bullet, e.side === v.me, v);
  }

  private hit(b: Bullet, mine: boolean, v: ViewFrame) {
    const ship = shipAt(v);
    const word = mine ? v.parts.words.placeOf(b.id, v.parts.camera) : null;
    const at = word ?? { col: mine ? 64 : ship.col + SHOULDER.col, row: mine ? 30.5 : ship.row + SHOULDER.row, halfW: [...b.word].length };
    const push = word ? Math.max(3, foot(word) - dome(word.col)) : 3;
    this.hits.push({ mine, age: 0, at, push });
    v.arena.sound(mine ? 'shield.saved' : 'shield.blocked');
    v.parts.sparks.burst(at.col, mine ? at.row - 1 : at.row, { count: 22, reach: 7, life: 0.4, color: 'yellow' });
    if (mine) {
      const snap = v.parts.words.take(b.id);
      if (snap) v.parts.destroyFx.burst(snap);
    }
  }

  draw(v: ViewFrame) {
    for (const side of [v.me, v.foe]) this.age[side.name] += v.dt;
    if (isUp(v.foe) && !v.arena.winner) {
      this.drawRing(v);
      for (const b of v.foe.bullets) this.drawRam(b, v);
    }
    if (isUp(v.me)) this.drawDome(v);
    for (const h of this.hits) h.age += v.dt;
    this.hits = this.hits.filter((h) => h.age < HIT.text);
    for (const h of this.hits) {
      if (h.age < HIT.end) this.drawHit(h, v);
      this.drawHitText(h, v);
    }
  }

  dispose() {
    this.hits = [];
  }

  // ---- the bubbles ----

  private drawDome(v: ViewFrame) {
    const rise = backOut(clamp01(this.age.me / RISE));
    const fresh = this.age.me < RISE + 0.12;
    // The edge gives way under every word that presses on it.
    const words = v.me.bullets.map((b) => v.parts.words.placeOf(b.id, v.parts.camera)).filter((w) => w !== null);
    const row = (col: number) => {
      const rest = mixN(DOME.foot + 3, dome(col), rise);
      return Math.max(rest, ...words.map((w) => rest + Math.max(0, foot(w) + 0.4 - dome(w.col)) * dent(col, w)));
    };
    const pressed = (col: number) => words.some((w) => foot(w) > dome(w.col) && Math.abs(col - w.col) < w.halfW + 4);
    stroke(v, (u) => ({ col: mixN(DOME.left, DOME.right, u), row: row(mixN(DOME.left, DOME.right, u)) }), {
      color: (p) => (fresh || pressed(p.col) || shimmer(p.col, v.t) ? 'fg' : 'dim'),
    });
    // The glints of a bubble, inside its shoulders.
    for (const [from, to] of [[20, 34], [100, 106]]) if (!pressed((from + to) / 2)) stroke(v, (u) => ({ col: mixN(from, to, u), row: row(mixN(from, to, u)) + 1.5 }), { color: () => 'fg' });
    // The film under the edge: a few specks, coming and going.
    for (let c = DOME.left + 2; c < DOME.right - 1; c++) {
      const step = Math.floor(v.t * 2.5 + hash(c) * 5);
      if (hash(c, step) < 0.16) put(v, c, Math.floor(row(c)) + 1 + Math.floor(hash(step, c) * 2), ".:'"[step % 3], 'dim');
    }
  }

  private drawRing(v: ViewFrame) {
    const size = backOut(clamp01(this.age.foe / RISE));
    const fresh = this.age.foe < RISE + 0.12;
    stroke(v, ring(v, size), { color: (p) => (fresh || shimmer(p.col + p.row * 2, v.t) ? 'fg' : 'dim') });
    // The glint of a bubble, top left.
    stroke(v, (u) => ring(v, size * 0.88)(0.59 + u * 0.07), { color: () => 'fg' });
  }

  private drawHit(h: Hit, v: ViewFrame) {
    const swing = h.push * Math.exp(-h.age * 5) * Math.cos(h.age * 26);
    const gone = clamp01((h.age - HIT.swing) / (HIT.end - HIT.swing));
    const flash = h.age < 0.14;
    const pen: Pen = {
      color: (p) => (Math.abs(p.col - h.at.col) < 5 + h.age * 160 && h.age < HIT.swing ? (Math.floor(h.age * 24) % 2 === 0 ? 'fg' : 'yellow') : gone > 0.5 ? 'dim' : 'fg'),
      glyph: (i) => (flash ? '#@*'[i % 3] : gone > 0 ? '*+:.'[Math.min(3, Math.floor(gone * 4))] : null),
      skip: (i) => hash(i) < gone * 1.1,
    };
    if (h.mine) stroke(v, (u) => {
      const col = mixN(DOME.left, DOME.right, u);
      return { col, row: dome(col) + swing * dent(col, h.at) - gone * (2 + 3 * hash(Math.floor(col))) };
    }, pen);
    else stroke(v, (u) => {
      const p = ring(v, 1 + gone * (0.12 + 0.2 * hash(Math.floor(u * 200))))(u);
      const under = p.row > shipAt(v).row;
      return { col: p.col, row: p.row - (under ? swing * dent(p.col, h.at) : 0) };
    }, pen);
  }

  // ---- the word ----

  /** My Shot in its last moments: I see it go into their bubble. */
  private drawRam(b: Bullet, v: ViewFrame) {
    const left = v.arena.timeLeft(v.foe, b);
    if (left > RAM) return;
    const k = 1 - left / RAM;
    const ship = shipAt(v);
    const scale = mixN(3.4, 1.8, k);
    const n = [...b.word].length;
    v.text.writeScaled(mixN(64, ship.col + SHOULDER.col, k) - (n * scale) / 2, mixN(29, ship.row + SHOULDER.row, k * k), b.word, scale, 'red');
  }

  private drawHitText(h: Hit, v: ViewFrame) {
    const color: PaletteColor = h.mine ? 'green' : 'red';
    const pop = backOut(clamp01(h.age / 0.16));
    // Beside the place it hit.
    const col = h.mine ? Math.min(104, Math.max(24, h.at.col + (h.at.col <= 64 ? -20 : 20))) : 22;
    const row = h.mine ? 20.5 : 21;
    const scale = Math.max(0.5, 3.4 * pop);
    if (h.age < HIT.end) {
      [...TITLE].forEach((ch, i) => {
        const hop = Math.abs(Math.sin(h.age * 14 - i * 0.6)) * 1.6 * Math.exp(-h.age * 3);
        v.front.write(col + (i - TITLE.length / 2) * scale, row - scale / 2 - hop, ch, color, { scale });
      });
    }
    const line = h.mine ? 'YOUR SHIELD SAVED YOU' : 'THEIR SHIELD STOPPED IT';
    v.text.writeScaled(col - (line.length * 1.2) / 2, row + 2.4, line, 1.2, 'fg');
  }
}

// ---- shapes ----

const dome = (col: number) => {
  const x = Math.abs((col - 64) / (DOME.right - 64));
  return DOME.foot - (DOME.foot - DOME.top) * Math.max(0, 1 - x ** 2.6) ** 0.6;
};

/** How much of a word's push reaches this column: all of it under the word, easing off beside it. */
const dent = (col: number, w: { col: number; halfW: number }) => Math.exp(-((Math.max(0, Math.abs(col - w.col) - w.halfW) / 7) ** 2));

/** The row where a word's letters end. */
const foot = (w: WordPlace) => w.row + w.em / 2;

const shipAt = (v: ViewFrame) => {
  const { col, row } = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
  return { col, row };
};

const ring = (v: ViewFrame, size: number) => {
  const c = shipAt(v);
  return (u: number): Point => ({ col: c.col + Math.cos(u * Math.PI * 2) * RING.rx * size, row: c.row + Math.sin(u * Math.PI * 2) * RING.ry * size });
};

/** Two slow bands of light running along the edge, against each other. */
const shimmer = (x: number, t: number) => Math.sin(x * 0.11 + t * 1.7) + 0.7 * Math.sin(x * 0.23 - t * 2.6) > 0.1;

/** One cell of grid text, never over the Cockpit's readouts, the Attack word or the Typed word. */
function put(v: ViewFrame, col: number, row: number, ch: string, color: PaletteColor) {
  if (row >= Math.min(DOME.limit, v.attackRect.row - 1) || row < 0 || col < 0 || col > 127) return;
  v.text.write(col, row, ch, color);
}

/** A curve as characters: the glyph follows its slope and its height inside the cell. */
function stroke(v: ViewFrame, at: (u: number) => Point, pen: Pen, steps = 420) {
  let last = '';
  let prev = at(0);
  for (let i = 1; i <= steps; i++) {
    const p = at(i / steps);
    const [c, r] = [Math.floor(p.col), Math.floor(p.row)];
    const key = `${c},${r}`;
    if (key !== last && !pen.skip?.(i)) {
      const dc = p.col - prev.col;
      const dr = (p.row - prev.row) * CELL_ASPECT;
      const steep = Math.abs(dr) / Math.max(1e-6, Math.abs(dc));
      const flat = '"=_'[Math.min(2, Math.floor((p.row - r) * 3))];
      const glyph = steep < 0.45 ? flat : steep < 2.6 ? (dr * dc < 0 ? '/' : '\\') : p.col < 64 ? '(' : ')';
      put(v, c, r, pen.glyph?.(i) ?? glyph, pen.color(p, i));
    }
    last = key;
    prev = p;
  }
}
