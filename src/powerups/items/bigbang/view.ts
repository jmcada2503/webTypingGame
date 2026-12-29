// Big Bang on one player's screen: the wave, mine or theirs. All grid text, so it passes behind the flying words: the ones it reaches break
// by themselves, and a word fired after the button stays readable. It never goes below the sky (the Cockpit starts there).
import type { PaletteColor } from '../../../render/AsciiRenderer';
import { ASCII_STYLE } from '../../../render/asciiStyle';
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';
import { CHARGE_SECONDS, WAVE_SECONDS, type BangData } from './rules';

const { cols: COLS } = ASCII_STYLE.grid;
const CELL_ASPECT = ASCII_STYLE.referenceCell.height / ASCII_STYLE.referenceCell.width;
const RAMP = ASCII_STYLE.ramp;
/** Last row of the sky: below it are the slots and the Cockpit. */
const SKY = 31;
/** Rows where words leave the Enemy ship and where they land: the crest is at a word's row when the rules destroy it. */
const PATH = { top: 9.9, bottom: 30.7 };
/** My wave: a half ring around the Cockpit, `flat` columns wide on each side before it bends down. */
const DOME = { col: 64, row: 41, flat: 20, stretch: 2.3 };
/** The enemy's wave dies out before it reaches me, this many rows from its ship: it isn't aimed at me. */
const FOE_REACH = 19;
/** Rows of fire behind the crest. */
const TAIL = 14;
/** The wave flies on past its end while it fades (s). */
const FADE_SECONDS = 0.3;
const CALM_SECONDS = 1.3;
/** My ship kicks back (s, world units, radians). Smaller than `hitFx.shake()`, which throws the Attack and Typed words about. */
const KICK = { seconds: 0.55, move: 0.045, roll: 0.03 };
const END = CHARGE_SECONDS + WAVE_SECONDS + CALM_SECONDS;

interface Wave extends BangData { mine: boolean; age: number; seed: number; burst: boolean; landed: boolean }
/** How a wave is painted: `fade` 1 = full strength, `tail` rows of fire in the color `body`. */
interface Look { t: number; seed: number; fade: number; tail: number; body: PaletteColor }
type Point = { col: number; row: number };

/** Always the same number (0..1) for the same input. */
const hash = (a: number, b: number, c = 0) => Math.abs(Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453) % 1;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const plural = (n: number) => `${n} WORD${n === 1 ? '' : 'S'}`;

/** One cell of the wave, `behind` rows behind its crest: white crest, burning body, dim smoke that breaks up. */
function put(v: ViewFrame, c: number, r: number, behind: number, { t, seed, fade, tail, body }: Look) {
  if (behind < 0 || behind > tail) return;
  const n = hash(c, r, seed + Math.floor(t * 24));
  const heat = (1 - behind / tail) * fade;
  if (n > heat * 1.7) return;
  const color = behind < 1.7 ? 'fg' : heat > 0.3 ? body : 'dim';
  const level = behind < 1.7 ? 0.86 + n * 0.14 : heat * 0.8 + n * 0.25;
  v.text.write(c, r, RAMP[Math.max(1, Math.min(RAMP.length - 1, Math.floor(level * RAMP.length)))], color);
}

export class BigBangView implements PowerUpView {
  private waves: Wave[] = [];
  private kicked = false;

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type !== 'fx' || e.id !== 'bigbang' || e.name !== 'bang') return;
    const { count, back } = e.data as unknown as BangData;
    this.waves.push({ mine: e.side === v.me, count, back, age: 0, seed: (v.t * 13.7) % 100, burst: false, landed: false });
  }

  before({ parts: { hitFx, camera } }: ViewFrame) {
    if (!this.kicked) return;
    // The Cockpit places its texts with the matrix of the last frame drawn: undo the kick there, or they would jolt too.
    hitFx.resetCamera();
    camera.updateMatrixWorld();
    this.kicked = false;
  }

  draw(v: ViewFrame) {
    for (const w of this.waves) this.drawWave(v, w);
    this.waves = this.waves.filter((w) => w.age < END);
  }

  dispose() {
    this.waves = [];
  }

  private drawWave(v: ViewFrame, w: Wave) {
    const ship = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    w.age += v.dt;
    /** Seconds since the burst. */
    const t = w.age - CHARGE_SECONDS;
    if (t < 0) return drawCharge(v, w, w.mine ? { col: DOME.col, row: SKY + 1 } : ship);
    if (!w.burst && !w.mine) v.parts.enemy.flash();
    w.burst = true;
    if (w.mine) this.kick(v, t);
    if (t < WAVE_SECONDS + FADE_SECONDS) {
      if (w.mine) drawMine(v, w, t);
      else drawFoe(v, w, t, ship);
    }
    if (!w.mine) drawRadar(v, w, t);
    if (t < WAVE_SECONDS) return;
    if (!w.landed) land(v, w, ship);
    w.landed = true;
    drawCalm(v, w, t - WAVE_SECONDS, ship);
  }

  /** Only for this frame's drawing: the Cockpit's texts are already placed, so they stay still while the rest jolts. */
  private kick({ parts: { camera } }: ViewFrame, t: number) {
    if (t >= KICK.seconds) return;
    this.kicked = true;
    const fall = (1 - t / KICK.seconds) ** 2;
    camera.position.x += Math.sin(t * 52) * KICK.move * fall;
    camera.position.y += Math.cos(t * 68) * KICK.move * fall;
    camera.rotation.z += Math.sin(t * 36) * KICK.roll * fall;
  }
}

/** The wave got to the other end. */
function land(v: ViewFrame, w: Wave, ship: Point) {
  if (w.mine) {
    v.parts.enemy.flash();
    v.parts.sparks.burst(ship.col, ship.row, { count: 30, reach: 11, life: 0.6 });
  }
  if (w.count > 0) v.arena.sound(w.mine ? 'bigbang.clear' : 'bigbang.gone');
}

/** Specks of the whole sky sucked into the ship that is about to burst. */
function drawCharge(v: ViewFrame, w: Wave, to: Point) {
  const k = clamp(w.age / CHARGE_SECONDS);
  for (let i = 0; i < 90; i++) {
    const a = hash(i, 1, w.seed) * Math.PI * 2;
    const from = (w.mine ? 16 : 7) + hash(i, 2, w.seed) * (w.mine ? 26 : 10);
    const p = clamp(k * 1.25 - hash(i, 3, w.seed) * 0.25);
    const d = from * (1 - p * p);
    const c = Math.floor(to.col + Math.cos(a) * d * CELL_ASPECT);
    const r = Math.floor(to.row - Math.abs(Math.sin(a)) * d * (w.mine ? 1 : Math.sign(Math.sin(a))));
    if (r >= 0 && r <= SKY && c >= 0 && c < COLS) v.text.write(c, r, p < 0.4 ? '.' : p < 0.75 ? '+' : '*', p < 0.4 ? 'dim' : p < 0.75 ? 'fg' : w.mine ? 'yellow' : 'red');
  }
  if (!w.mine) return;
  // The charge piles up along the edge of my ship.
  const half = 6 + 40 * k * k;
  for (let c = Math.ceil(DOME.col - half); c < DOME.col + half; c++) {
    const near = 1 - Math.abs(c - DOME.col) / half;
    if (hash(c, Math.floor(v.t * 30), w.seed) < 0.35 + near) v.text.write(c, SKY, RAMP[Math.min(RAMP.length - 1, 3 + Math.floor(near * k * 11))], near > 0.6 ? 'fg' : 'yellow');
  }
}

function drawMine(v: ViewFrame, w: Wave, t: number) {
  const crest = DOME.row - (PATH.bottom - (PATH.bottom - PATH.top) * (t / WAVE_SECONDS));
  const look: Look = { t: v.t, seed: w.seed, fade: 1 - clamp((t - WAVE_SECONDS) / FADE_SECONDS), tail: TAIL, body: 'yellow' };
  const flash = t < 0.08;
  for (let r = 0; r <= SKY; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = Math.max(0, Math.abs(c + 0.5 - DOME.col) - DOME.flat) / DOME.stretch;
      const d = Math.hypot(x, DOME.row - r - 0.5);
      const ragged = 1.6 * hash(Math.floor(c / 3), Math.floor(v.t * 20), w.seed);
      const behind = crest - ragged - d;
      if (behind >= 0) put(v, c, r, behind, look);
      else if (flash && hash(c, r, w.seed) < 0.4) v.text.write(c, r, hash(r, c) < 0.5 ? ':' : '+', 'fg');
    }
  }
}

function drawFoe(v: ViewFrame, w: Wave, t: number, ship: Point) {
  const k = clamp(t / (WAVE_SECONDS + FADE_SECONDS));
  const crest = 2 + FOE_REACH * Math.sqrt(k);
  const look: Look = { t: v.t, seed: w.seed, fade: 1 - k * k, tail: 7, body: 'red' };
  for (let r = 0; r <= SKY; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = (c + 0.5 - ship.col) / CELL_ASPECT;
      const y = r + 0.5 - ship.row;
      const ragged = 1.8 * hash(Math.floor(Math.atan2(y, x) * 9), Math.floor(v.t * 20), w.seed);
      put(v, c, r, crest - ragged - Math.hypot(x, y), look);
    }
  }
}

/** The same wave on my Radar, where my words are: it leaves `<@>` and sweeps them all away. */
function drawRadar(v: ViewFrame, w: Wave, t: number) {
  const { radar } = v.parts.cockpit;
  const b = radar.innerBox(v.parts.camera);
  const cx = (b.c0 + b.c1 + 1) / 2;
  const cy = (b.r0 + b.r1 + 1) / 2;
  const R = Math.min((b.r1 - b.r0 + 1) / 2, (b.c1 - b.c0 + 1) / 2 / CELL_ASPECT) - 0.3;
  const crest = 0.8 + (R - 0.8) * (t / WAVE_SECONDS);
  if (t < WAVE_SECONDS + 0.1) {
    for (let r = b.r0; r <= b.r1; r++) {
      for (let c = b.c0; c <= b.c1; c++) {
        const behind = crest - Math.hypot((c + 0.5 - cx) / CELL_ASPECT, r + 0.5 - cy);
        if (behind > -0.5 && behind < 0.5) v.text.write(c, r, '#', 'fg');
        else if (behind >= 0.5 && behind < 1.4) v.text.write(c, r, '*', 'red');
      }
    }
  } else if (w.count > 0 && Math.floor(v.t * 8) % 3 > 0) v.text.write(Math.floor(cx) + 3, Math.floor(cy), w.back ? 'BACK!' : 'GONE!', 'red');
}

/** After the storm: a few embers sink through an empty sky, and what it did. */
function drawCalm(v: ViewFrame, w: Wave, t: number, ship: Point) {
  const k = t / CALM_SECONDS;
  for (let i = 0; i < 26; i++) {
    if (hash(i, 7, w.seed) < k) continue;
    const row = (w.mine ? 4 : ship.row - 4) + hash(i, 4, w.seed) * (w.mine ? 22 : 14) + k * 4;
    const col = w.mine ? hash(i, 5, w.seed) * COLS : ship.col + (hash(i, 5, w.seed) - 0.5) * 60;
    v.text.write(Math.floor(col + Math.sin(v.t * 2 + i) * 1.5), Math.min(SKY, Math.floor(row)), k < 0.35 && i % 3 === 0 ? '+' : '.', k < 0.35 && i % 3 === 0 ? (w.mine ? 'yellow' : 'red') : 'dim');
  }
  const s = summary(w);
  const scale = w.mine && w.count === w.back ? 2 : 1.5;
  const row = w.mine ? 20 : 18;
  if (k > 0.85 && Math.floor(v.t * 16) % 2 === 0) return; // flickers out
  v.text.fill(Math.floor(64 - (s.length * scale) / 2) - 1, row, Math.ceil(s.length * scale) + 2, 2, ' ');
  v.text.writeScaled(64 - (s.length * scale) / 2, row, s, scale, t < 0.12 ? 'fg' : w.mine || w.count === 0 ? 'yellow' : 'red');
}

/** What it did, in words. */
function summary({ mine, count, back }: Wave) {
  if (count === 0) return mine ? 'BOOM! BUT NOTHING WAS FLYING' : 'HA! IT DESTROYED NOTHING';
  const sent = mine ? `${plural(back)} SENT BACK` : `YOUR ${plural(back)} ${back === 1 ? 'IS' : 'ARE'} COMING BACK`;
  return `${sent}${count > back ? `, ${count - back} DESTROYED` : ''}!`;
}
