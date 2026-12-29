// FREEZE, the look. Mine: a cold wave from my Cockpit, every word in a block of ice, frost at the edges of the view.
// The enemy's: a cloud of frost around their ship.
import type { PaletteColor } from '../../../render/AsciiRenderer';
import type { WordBulletState } from '../../../view/GameViewState';
import type { ArenaEvent, Bullet, PowerUpView, ViewFrame } from '../../types';
import { hash, iceDecor, icePad, seedOf } from './ice';
import { FREEZE, iceAge, rowOf } from './rules';

/** A grid cell is this much taller than wide. */
const ASPECT = 1.6;
const SHIP = { col: 64, row: 9 };
/** The part of the grid the round monitor shows. */
const SEEN = { left: 5, right: 122, top: 2 };
/** Nothing loose may fly over the Typed word, the Attack word or the slots. */
const inTyping = (col: number, row: number) => col > 41 && col < 87 && row > 34;

/** A splinter of ice or a drop, in cells and cells per second. */
interface Piece { col: number; row: number; vc: number; vr: number; fall: number; ch: string; scale: number; color: PaletteColor; age: number; life: number }
interface Box { col: number; row: number; w: number; h: number }
/** A word's block of ice: `dx`, `dy` = moved aside this far, `k` = how much of that already (0 to 1), `drip` = seconds to the next drop. */
interface Iced { box: Box; dx: number; dy: number; k: number; drip: number }

/** Columns per letter at this Flight, and rows / columns per letter height (measured on the flight path). */
const letterCols = (flight: number) => 17.8 * (0.03125 + 0.191 * flight);
const emOf = (flight: number) => ({ cols: letterCols(flight) / 0.6, rows: letterCols(flight) / 0.6 / ASPECT });

export class FreezeView implements PowerUpView {
  private readonly iced = new Map<string, Iced>();
  private pieces: Piece[] = [];
  /** Seconds since each cold wave left. */
  private wave = Infinity;
  private foeWave = Infinity;
  /** 0 to 1: the frost at the edges of my view, and the cloud around the Enemy ship. */
  private frost = 0;
  private cloud = 0;
  private cracking = false;

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'used' && e.id === 'freeze') {
      if (e.side === v.me) this.wave = 0;
      else this.foeWave = 0;
    }
    if (e.type === 'effectEnded' && e.id === 'freeze') {
      const mine = e.side === v.me;
      v.arena.sound(mine ? 'freeze.melt' : 'freeze.thaw');
      if (!mine) return this.throwPieces({ ...SHIP, w: 46, h: 9 }, { count: 26, force: 9, big: 1.1 });
      // Only from the blocks' top and bottom, so the words inside stay readable.
      for (const i of this.iced.values()) this.throwPieces(boxNow(i), { count: 14, force: 6, big: 1.1, rim: true });
    }
    if (e.type === 'destroyed' && e.side === v.me && iceAge(e.bullet, v.me, v.arena) !== null) {
      const i = this.iced.get(e.bullet.id);
      if (!i) return;
      this.throwPieces(boxNow(i), { count: 64, force: 19, big: Math.max(1.3, emOf(e.bullet.flight).rows * 0.62) });
      v.arena.sound('freeze.shatter');
    }
  }

  before(v: ViewFrame) {
    const { wordBullets } = v.state;
    const alive = new Set(wordBullets.map((b) => b.id));
    for (const id of this.iced.keys()) if (!alive.has(id)) this.iced.delete(id);

    const crack = crackOf(v);
    if (crack > 0 && !this.cracking) v.arena.sound('freeze.crack');
    this.cracking = crack > 0;

    // The nearest first: it stays where it is, the ones behind it make room.
    for (const b of [...wordBullets].sort((x, y) => y.flight - x.flight)) {
      const bullet = v.me.bullets.find((x) => x.id === b.id);
      const age = bullet ? iceAge(bullet, v.me, v.arena) : null;
      if (bullet && age !== null && age >= 0) this.freeze(b, bullet, age, crack, v);
      else this.thaw(b.id, v.dt);
      this.moveAside(b);
    }
  }

  draw(v: ViewFrame) {
    this.wave += v.dt;
    this.foeWave += v.dt;
    const mine = v.arena.winner ? undefined : v.me.effects.get('freeze');
    const theirs = v.arena.winner ? undefined : v.foe.effects.get('freeze');
    const ease = (now: number, to: number, seconds: number) => (to > now ? Math.min(to, now + v.dt / seconds) : Math.max(to, now - v.dt / seconds));
    this.frost = ease(this.frost, mine ? 1 - 0.45 * crackOf(v) : 0, 0.45);
    this.cloud = ease(this.cloud, theirs ? 1 : 0, 0.35);

    if (this.cloud > 0) drawCloud(v, this.cloud);
    if (this.frost > 0) drawEdges(v, this.frost);
    drawWave(v, this.wave * FREEZE.wave.speed, { col: 64, row: FREEZE.wave.row }, 56, 1);
    drawWave(v, this.foeWave * 42, SHIP, 22, 1.5);

    // Theirs: only the frost on the ship and the seconds left. My own stopped words would look like words to type.
    if (theirs) drawCount(v, 'ENEMY FREEZE', theirs.left, 104, 2.4, 1.2);
    // A Giant word hangs where the label goes: then it goes low, and under the words, so it never hides one.
    if (mine && v.me.bullets.some((b) => b.lives > 1)) drawLowCount(v, mine.left);
    else if (mine) drawCount(v, 'FROZEN', mine.left, 64, 1.7, 2.3);
    this.drawPieces(v);
  }

  dispose() {
    this.iced.clear();
    this.pieces = [];
  }

  // ---- the words ----

  private freeze(b: WordBulletState, bullet: Bullet, age: number, crack: number, v: ViewFrame) {
    let i = this.iced.get(b.id);
    if (!i) {
      const box = boxOf(b, v);
      // A word another power-up holds in a place of its own stays there.
      this.iced.set(b.id, (i = { box, ...(b.look?.at ? { dx: 0, dy: 0 } : this.freePlace(box)), k: 0, drip: 0 }));
      v.arena.sound('freeze.snap');
    }
    i.k = Math.min(1, i.k + v.dt / 0.12);
    const seed = seedOf(b.id);
    const look = (b.look ??= {});
    look.decor = iceDecor({ seed, flight: b.flight, age, crack, glow: bullet.glow, t: v.t }, bullet.glow ? null : (look.decor ?? null));
    if (bullet.glow && !bullet.power) look.scale = 1.12; // the glow breathes, the ice doesn't
    look.scale = (look.scale ?? 1) * (1 + 0.16 * Math.max(0, 1 - age / 0.15));
    if (crack === 0) return;
    look.rotation = (look.rotation ?? 0) + (hash(seed, Math.floor(v.t * 24)) - 0.5) * 0.07 * crack;
    if ((i.drip -= v.dt) > 0) return;
    i.drip = 0.16 - 0.08 * crack;
    const em = emOf(b.flight);
    const { col, row, w, h } = boxNow(i);
    const at = { col: col + (Math.random() - 0.5) * w * 0.8, row: row + h / 2 - em.rows * 0.2 };
    this.pieces.push({ ...at, vc: 0, vr: 1.5, fall: 26, ch: "'.,"[Math.floor(Math.random() * 3)], scale: Math.max(1, em.rows * 0.5), color: 'fg', age: 0, life: 0.55 });
  }

  /** The ice is gone: the word slides back to its flight path. */
  private thaw(id: string, dt: number) {
    const i = this.iced.get(id);
    if (i && (i.k = Math.max(0, i.k - dt / 0.5)) === 0) this.iced.delete(id);
  }

  private moveAside(b: WordBulletState) {
    const i = this.iced.get(b.id);
    if (!i || (!i.dx && !i.dy) || b.look?.at) return;
    const em = emOf(b.flight);
    const k = i.k * i.k * (3 - 2 * i.k);
    const scale = b.look?.scale ?? 1;
    b.look = { ...b.look, dx: (b.look?.dx ?? 0) + (i.dx * k) / em.cols / scale, dy: (b.look?.dy ?? 0) - (i.dy * k) / em.rows / scale };
  }

  /** Blocks of ice are bigger than words: one that would cover another is set down in the nearest free place. */
  private freePlace(box: Box): { dx: number; dy: number } {
    const others = [...this.iced.values()].map(boxNow);
    const clear = (dx: number, dy: number) =>
      others.every((o) => Math.abs(o.col - box.col - dx) >= (o.w + box.w) / 2 || Math.abs(o.row - box.row - dy) >= (o.h + box.h) / 2);
    let best = { dx: 0, dy: 0 };
    let cost = Infinity;
    for (let dy = 0; dy <= 14; dy++)
      for (let dx = -70; dx <= 70; dx += 2) {
        const c = Math.abs(dx) / ASPECT + dy * 1.3;
        const off = box.col + dx - box.w / 2 < SEEN.left + 3 || box.col + dx + box.w / 2 > SEEN.right - 3 || (dy > 0 && box.row + dy + box.h / 2 > 31);
        // Straight on its path is fine even near an edge: it was already there.
        const allowed = !off || (dx === 0 && dy === 0);
        if (c < cost && allowed && clear(dx, dy)) [best, cost] = [{ dx, dy }, c];
      }
    return best;
  }

  // ---- loose pieces ----

  private throwPieces({ col, row, w, h }: Box, { count, force, big, rim = false }: { count: number; force: number; big: number; rim?: boolean }) {
    for (let i = 0; i < count; i++) {
      const x = Math.random() * 2 - 1;
      const y = rim ? (i % 2 ? 1 : -1) : Math.random() * 2 - 1;
      this.pieces.push({
        col: col + (x * w) / 2,
        row: row + (y * h) / 2,
        vc: (x * 1.2 + Math.random() - 0.5) * force * ASPECT,
        vr: (y - 0.7 + (Math.random() - 0.5) * 0.8) * force * 0.7,
        fall: 38,
        ch: '#/\\V<>*[]+'[Math.floor(Math.random() * 10)],
        scale: big * (0.6 + Math.random() * 0.8),
        color: Math.random() < 0.72 ? 'fg' : 'dim',
        age: 0,
        life: 0.5 + Math.random() * 0.45,
      });
    }
  }

  private drawPieces(v: ViewFrame) {
    for (const p of this.pieces) {
      p.age += v.dt;
      p.vr += p.fall * v.dt;
      p.col += p.vc * v.dt;
      p.row += p.vr * v.dt;
      const ch = p.age > p.life * 0.75 ? '.' : p.age > p.life * 0.5 && p.scale < 1.2 ? '+' : p.ch;
      if (!inTyping(p.col, p.row + p.scale)) v.front.write(p.col - p.scale / 2, p.row - p.scale / 2, ch, p.color, { scale: p.scale });
    }
    this.pieces = this.pieces.filter((p) => p.age < p.life && p.row < 45);
  }
}

/** How cracked my ice is: 0 until the last second, then up to 1. */
function crackOf(v: ViewFrame) {
  const left = v.me.effects.get('freeze')?.left ?? 1;
  return Math.min(1, Math.max(0, 1 - left));
}

/** Where a word is on the grid on its flight path, and the size of its ice. */
function boxOf(b: WordBulletState, v: ViewFrame): Box {
  const em = emOf(b.flight);
  const pad = icePad(b.flight);
  return { col: 64 + v.parts.words.laneOf(b.id) * 28 * b.flight, row: rowOf(b.flight), w: [...b.word].length * letterCols(b.flight) + 2 * pad.x * em.cols, h: (1 + 2 * pad.y) * em.rows };
}

const boxNow = ({ box, dx, dy }: Iced): Box => ({ ...box, col: box.col + dx, row: box.row + dy });

/** FROZEN 4: it pops on every second and blinks in the last one. */
function drawCount(v: ViewFrame, label: string, left: number, col: number, row: number, scale: number) {
  const n = Math.max(1, Math.ceil(left));
  const last = left <= 1;
  const blink = last && Math.floor(v.t * 10) % 2 === 0;
  v.front.center(row, `* ${label} ${n} *`, blink ? 'yellow' : 'fg', { col, scale, back: true });
}

/** The same, smaller and under the words. */
function drawLowCount(v: ViewFrame, left: number) {
  const s = `* FROZEN ${Math.max(1, Math.ceil(left))} *`;
  const blink = left <= 1 && Math.floor(v.t * 10) % 2 === 0;
  v.text.writeScaled(64 - (s.length * 2) / 2, 25.5, s, 2, blink ? 'yellow' : 'fg');
}

/** A growing circle of cold: a hard white front, with frost trailing behind it. */
function drawWave(v: ViewFrame, radius: number, from: { col: number; row: number }, reach: number, thin: number) {
  if (radius > reach + 8) return;
  for (let row = 1; row < 35; row++)
    for (let col = 4; col < 124; col++) {
      const behind = radius - Math.hypot((col + 0.5 - from.col) / ASPECT, row + 0.5 - from.row);
      if (behind < 0 || behind > 8 || radius - behind > reach) continue;
      const h = hash(col, row, Math.floor(v.t * 20));
      if (behind < 1.1 / thin) v.text.write(col, row, '#', 'fg');
      else if (behind < 2.4 / thin) v.text.write(col, row, h < 0.5 ? '*' : '+', 'fg');
      else if (h < 0.42 * (1 - behind / 8)) v.text.write(col, row, "*+.'"[Math.floor(h * 97) % 4], h < 0.1 ? 'fg' : 'dim');
    }
}

/** How far the frost reaches in at a point along an edge: long fingers with bare glass between them. */
function finger(along: number, edge: number) {
  const slow = along / 7 + edge * 13;
  const a = Math.floor(slow);
  const f = slow - a;
  const wide = hash(a, edge) * (1 - f) + hash(a + 1, edge) * f;
  return Math.max(0, wide * 5 - 1.6) + hash(along, edge, 1) * 1.8;
}

/** Frost growing in from the edges of the view, thickest in the corners. */
function drawEdges(v: ViewFrame, level: number) {
  for (let row = SEEN.top; row < 34; row++)
    for (let col = SEEN.left; col < SEEN.right; col++) {
      // The monitor's glass bulges: its corners are rounder than the grid's.
      const u = (col + 0.5 - 64) / 64;
      const w = (row + 0.5 - 22.5) / 22.5;
      const side = Math.min(col - SEEN.left, SEEN.right - 1 - col) / ASPECT - 1.6 * w * w;
      const top = row - SEEN.top - 1.6 * u * u;
      const edge = Math.min(side, top);
      if (edge > 11 || edge < 0) continue;
      const corner = Math.max(0, 1 - Math.hypot(Math.max(0, side), Math.max(0, top)) / 15);
      const reach = side < top ? finger(row, col < 64 ? 1 : 2) : finger(col, 3);
      const depth = (reach + 9 * corner) * level;
      if (edge >= depth) continue;
      const k = edge / depth;
      const h = hash(col, row);
      if (h < 0.12 + k * 0.6) continue;
      const sparkle = hash(col, row, Math.floor(v.t * 3)) < 0.02;
      const ch = k < 0.3 && h > 0.7 ? '#' : k < 0.45 ? '*' : k < 0.7 ? '+' : h < 0.8 ? "'" : '.';
      v.text.write(col, row, sparkle ? '*' : ch, sparkle || k < 0.45 ? 'fg' : 'dim');
    }
}

/** A cloud of frost hanging around the Enemy ship. */
function drawCloud(v: ViewFrame, level: number) {
  for (let row = 2; row < 20; row++)
    for (let col = 22; col < 106; col++) {
      const q = Math.hypot((col - SHIP.col) / 30, (row - SHIP.row) / 6.5);
      if (q < 0.8 || q > 1.45) continue;
      const near = 1 - Math.abs(q - 1.05) / 0.42;
      const h = hash(col + Math.floor(v.t * 1.5) * (row % 2 ? 1 : -1), row, 9);
      if (h < 0.4 * near * level) v.text.write(col, row, "*+.'"[Math.floor(h * 113) % 4], h < 0.12 ? 'fg' : 'dim');
    }
}
