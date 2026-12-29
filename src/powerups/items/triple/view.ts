// The Triple shot on one player's screen: the loaded Attack word, both launches, and the bar that ties theirs together.
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { ArenaEvent, Bullet, PowerUpView, ViewFrame } from '../../types';
import { depthOf, layout } from './look';
import { left, memberOf, volleyAt } from './rules';

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const PLACES = [0, 1, 2];

/** My launch: the word leaves three times, one right after the other. */
const LAUNCH = { gap: 0.08, seconds: 0.55 };
/** Their launch: three muzzle blasts, in step with the sound. */
const BLAST_GAP = 0.1;
/** One muzzle flash, drawn at each barrel for this long (s). */
const MUZZLE = { rows: ['\\ | /', '- @ -', '/ | \\'], seconds: 0.16 };
const POP_SECONDS = 0.35;
const LOAD_SECONDS = 0.3;
/** The loaded Attack word at the top of its pulse (the page draws it), and the room on each side of it, in columns. */
const BIGGEST = 2.08;
const GHOST = 1.2;
const YOKE_HALF = 20;

export class TripleView implements PowerUpView {
  private launch: { word: string; age: number } | null = null;
  private blasts: { age: number; done: number } | null = null;
  /** Each volley's count as last drawn, and how long ago it changed. */
  private readonly counts = new Map<object, { n: number; age: number }>();
  private loadedFor = 0;

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'loadedShotFired' && e.id === 'triple') {
      if (e.side === v.me) {
        this.launch = { word: e.bullets[0]?.word ?? '', age: 0 };
        v.arena.sound('triple.fire');
      } else {
        this.blasts = { age: 0, done: 0 };
        v.arena.sound('triple.volley');
      }
    }
    if (e.type === 'destroyed' && e.side === v.me && e.by === 'typed' && memberOf(e.bullet)) {
      this.breakUp(e.bullet, v);
      v.arena.sound(['triple.clear', 'triple.one', 'triple.two'][left(e.bullet, v.me)]);
    }
    // The last Life went with the first or second of them: the rest hit in the same moment, they don't stay hanging.
    if (e.type === 'over') {
      for (const b of v.me.bullets.filter(landed)) {
        const snap = v.parts.words.take(b.id);
        if (snap) v.parts.hitFx.explode(snap.center);
      }
    }
  }

  before(v: ViewFrame) {
    if (!v.arena.winner) return;
    const gone = new Set(v.me.bullets.filter(landed).map((b) => b.id));
    v.state.wordBullets = v.state.wordBullets.filter((b) => !gone.has(b.id));
  }

  draw(v: ViewFrame) {
    if (v.me.loaded !== 'triple') this.loadedFor = 0;
    if (v.foe.loaded === 'triple' && !v.arena.winner) this.drawBarrels(v);
    this.drawBlasts(v);
    this.drawLaunch(v);
    this.drawCounts(v);
  }

  /**
   * The usual flying letters, but as far away as the word looks: `at` in its look puts it near the camera, and there
   * the normal effect throws letters far bigger than the word's.
   */
  private breakUp(b: Bullet, v: ViewFrame) {
    const snap = v.parts.words.take(b.id);
    if (!snap) return;
    const { depth, scale } = depthOf(b.flight, [...b.word].length);
    const camera = v.parts.camera.position;
    const center = snap.center.clone().sub(camera);
    center.multiplyScalar(depth / -center.z).add(camera);
    v.parts.destroyFx.burst({ ...snap, center, em: snap.em * scale });
  }

  /** My Attack word with a copy of itself on each side, sliding out from behind it. */
  drawLoaded(v: ViewFrame) {
    this.loadedFor += v.dt;
    const out = 1 - (1 - clamp(this.loadedFor / LOAD_SECONDS)) ** 3;
    if (out < 0.6) return; // still behind the word
    // From the state, not the arena: Hack hides it there, so the copies don't give it away.
    const word = [...v.state.attackWord];
    const r = v.attackRect;
    const middle = r.col + r.width / 2;
    const row = r.row + r.height - 0.95 - GHOST / 2; // the word pulses, the copies stay still
    const edge = (word.length * BIGGEST) / 2 + 1.5;
    // Between the word and the yoke's grips. A long one shows only the end that sticks out from behind the word.
    const n = Math.min(word.length, Math.floor((YOKE_HALF - edge) / GHOST));
    if (n <= 0) return;
    const color = Math.floor(v.t * 6) % 2 === 0 ? 'red' : 'dim';
    const slide = (1 - out) * n * GHOST;
    v.text.writeScaled(middle - edge - n * GHOST + slide, row, word.slice(0, n).join(''), GHOST, color);
    v.text.writeScaled(middle + edge - slide, row, word.slice(word.length - n).join(''), GHOST, color);
  }

  /** The Enemy ship has it loaded: three hot barrels under its nose. */
  private drawBarrels(v: ViewFrame) {
    const g = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    const hot = Math.floor(v.t * 9) % 3;
    for (const i of PLACES) v.text.writeScaled(g.col + (i - 1) * 11 - 0.75, g.row + 2.2, i === hot ? '@' : 'o', 1.5, i === hot ? 'yellow' : 'red');
  }

  private drawBlasts(v: ViewFrame) {
    const b = this.blasts;
    if (!b) return;
    b.age += v.dt;
    const g = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    while (b.done < 3 && b.age >= b.done * BLAST_GAP) {
      const k = b.done++ - 1;
      v.parts.enemy.flash();
      v.parts.sparks.burst(g.col + k * 11, g.row + 4, { count: 14, reach: 6, life: 0.4, color: 'red', aim: -Math.PI / 2 + k * 0.7, spread: 0.45 });
      v.parts.sparks.burst(g.col + k * 11, g.row + 3, { count: 8, reach: 2 });
    }
    for (const i of PLACES) {
      const age = b.age - i * BLAST_GAP;
      if (age < 0 || age > MUZZLE.seconds) continue;
      const color = age < MUZZLE.seconds / 2 ? 'yellow' : 'red';
      MUZZLE.rows.forEach((s, j) => v.text.writeScaled(g.col + (i - 1) * 11 - 4, g.row + 1.5 + j * 1.6, s, 1.6, color));
    }
    if (b.age > 2 * BLAST_GAP + MUZZLE.seconds) this.blasts = null;
  }

  /** The word flies out of my Cockpit three times, in a fan that closes on the Enemy ship. */
  private drawLaunch(v: ViewFrame) {
    const l = this.launch;
    if (!l) return;
    l.age += v.dt;
    const letters = [...l.word].length;
    for (const i of PLACES) {
      const p = (l.age - i * LAUNCH.gap) / LAUNCH.seconds;
      if (p < 0 || p > 1) continue;
      const at = (q: number) => ({ col: 64 + (i - 1) * (Math.sin(Math.PI * q ** 0.8) * 24 + 5), row: mix(33.5, 13, q) });
      const scale = mix(1.7, 0.45, p);
      for (const [j, ch] of ['*', '+', '.'].entries()) {
        const q = p - (j + 1) * 0.07;
        if (q > 0) v.text.write(Math.round(at(q).col), Math.round(at(q).row + 1), ch, 'yellow');
      }
      const { col, row } = at(p);
      v.text.writeScaled(col - (letters * scale) / 2, row, l.word, scale, 'red');
    }
    if (l.age > LAUNCH.seconds + 2 * LAUNCH.gap) this.launch = null;
  }

  /** A bar over the ones still flying at me that ties them together, with how many are left. */
  private drawCounts(v: ViewFrame) {
    const seen = new Set<object>();
    for (const b of v.me.bullets) {
      const volley = memberOf(b)?.volley;
      if (!volley || seen.has(volley) || landed(b)) continue;
      seen.add(volley);
      const all = volleyAt(volley, v.me);
      const c = this.counts.get(volley) ?? { n: 0, age: 0 };
      this.counts.set(volley, c);
      c.age += v.dt;
      if (c.n !== all.length) Object.assign(c, { n: all.length, age: 0 });
      if (all.length > 1) drawBar(v, all, 1 - clamp(c.age / POP_SECONDS));
    }
    for (const key of this.counts.keys()) if (!seen.has(key)) this.counts.delete(key);
  }
}

const landed = (b: Bullet) => memberOf(b) !== null && b.flight >= 1;

function drawBar(v: ViewFrame, all: Bullet[], pop: number) {
  const at = all.map((b) => layout(b.flight, [...b.word].length, memberOf(b)?.place ?? 1));
  const from = Math.min(...at.map((a) => a.col));
  const to = Math.max(...at.map((a) => a.col));
  const row = Math.floor(Math.min(...at.map((a) => a.row - a.rows * 0.6))) - 1;
  const flight = all[0].flight;
  const size = 1.3 + 1.2 * flight + 1.2 * pop;
  const tag = `x${all.length}`;
  const mid = (from + to) / 2;
  const c0 = Math.round(from);
  const c1 = Math.round(to);
  if (c1 - c0 > 4) v.text.write(c0, row, `.${'-'.repeat(c1 - c0 - 1)}.`, 'red');
  v.text.fill(Math.floor(mid - size) - 1, row, Math.ceil(size * 2) + 2, 1, ' ');
  v.text.writeScaled(mid - size, row + 0.5 - size / 2, tag, size, pop > 0 ? 'yellow' : 'red');
}

