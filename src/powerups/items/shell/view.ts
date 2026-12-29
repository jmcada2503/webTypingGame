// The Shell on one player's screen, but for the flying word: my Attack word in its shell, both launches, my shell breaking.
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';
import { TYPED_ROW } from './look';
import { isArmored } from './rules';
import { plateMiddle, shellCells, type ShellShape } from './shape';

/** The shell closes around the word / the ball (s). */
const CLOSE_SECONDS = 0.35;
/** Mine flies from the Attack word to the Enemy ship (s). */
const LAUNCH_SECONDS = 0.75;
/** "SHELL CRACKED!" at the Enemy ship (s). */
const BROKEN_SECONDS = 1;
const CELL = { cw: 1, ch: 1 };

export class ShellView implements PowerUpView {
  private mineAge = 0;
  private foeAge = 0;
  private launch: { age: number; word: string } | null = null;
  private broken: { age: number; col: number; row: number } | null = null;

  before({ me, foe, dt, state }: ViewFrame) {
    this.mineAge = me.loaded === 'shell' ? this.mineAge + dt : 0;
    this.foeAge = foe.loaded === 'shell' ? this.foeAge + dt : 0;
    if (me.loaded === 'shell' && state.loaded) state.loaded.rows = 1; // room for the shell above the Typed word
  }

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'loadedShotFired' && e.id === 'shell') {
      if (e.side === v.me) this.launched(e.bullets[0]?.word ?? '', v);
      else incoming(v);
    }
    if (e.type === 'absorbed' && e.by === 'shell') {
      if (e.side === v.me) v.arena.sound('shell.crack');
      else this.mineCracked(v);
    }
    // Destroyed or landed with the shell still on: the shell bursts with it.
    if ((e.type === 'destroyed' || e.type === 'arrived') && e.side === v.me && isArmored(e.bullet)) {
      const at = v.parts.words.placeOf(e.bullet.id, v.parts.camera);
      if (at) v.parts.sparks.burst(at.col, at.row, { count: 20, reach: 6, life: 0.45, color: 'green' });
    }
  }

  private launched(word: string, v: ViewFrame) {
    this.launch = { age: 0, word };
    v.parts.attackSparks.fire(v.parts.enemy.root.position); // on top of the normal ones: a heavier shot
    v.parts.sparks.burst(64, 36, { count: 26, reach: 7, life: 0.45, color: 'green', spread: 1.3 });
    v.arena.sound('shell.launch');
  }

  /** The opponent typed my word once. */
  private mineCracked(v: ViewFrame) {
    const g = enemyAt(v);
    this.broken = { age: 0, col: g.col, row: g.row + 4 };
    v.parts.sparks.burst(g.col, g.row + 4, { count: 16, reach: 5, life: 0.4, color: 'green' });
    v.arena.sound('shell.cracked');
  }

  draw(v: ViewFrame) {
    if (v.foe.loaded === 'shell' && !v.arena.winner) this.drawEnemyBall(v);
    if (this.launch && (this.launch.age += v.dt) >= LAUNCH_SECONDS) this.launch = null;
    if (this.launch) this.drawLaunch(v, this.launch);
    if (this.broken && (this.broken.age += v.dt) >= BROKEN_SECONDS) this.broken = null;
    if (this.broken) this.drawBroken(v, this.broken);
  }

  /** My Attack word already wears it. The rim leaves a gap for "TYPE IT TO FIRE!". */
  drawLoaded(v: ViewFrame) {
    const r = v.attackRect;
    const bottom = Math.round(r.row + r.height); // the row under the word: the edge of the Typed word's frame
    const half = Math.max([...v.state.attackWord].length * 1.05, 9);
    const shape: ShellShape = { A: half + 6, B: 2.3, a: half + 1.5, b: 1.2, evenRows: true, ...CELL };
    const open = (1 - Math.min(1, this.mineAge / CLOSE_SECONDS)) ** 2;
    const shut = open < 0.05 && this.mineAge < CLOSE_SECONDS + 0.12;
    const shine = ((v.t * 30) % (4 * shape.A)) - shape.A;
    plates(v, shape, r.col + r.width / 2, bottom - 1.5, open * 9, (x, y, row) => {
      if (row < bottom - 3 || (row === bottom - 3 && Math.abs(x) < 9)) return 'skip'; // the slots, "TYPE IT TO FIRE!"
      return shut || Math.abs(x + y - shine) < 1.5 ? 'fg' : 'green';
    });
  }

  /** The opponent has one ready: a shell closes in front of the Enemy ship. */
  private drawEnemyBall(v: ViewFrame) {
    const g = enemyAt(v);
    const open = (1 - Math.min(1, this.foeAge / CLOSE_SECONDS)) ** 2;
    const shine = ((v.t * 14) % 40) - 10;
    plates(v, { A: 6.5, B: 2.7, a: 0, b: 0, ...CELL }, g.col, g.row + 4, open * 8, (x, y) => (Math.abs(x + y - shine) < 1 ? 'fg' : 'green'));
  }

  /** The word in its shell flies away to the Enemy ship: slow and heavy at first. */
  private drawLaunch(v: ViewFrame, l: { age: number; word: string }) {
    const k = l.age / LAUNCH_SECONDS;
    const go = k * k;
    const to = enemyAt(v);
    const size = 1 - 0.85 * Math.sqrt(go);
    const col = 64 + (to.col - 64) * go;
    const row = 34 + (to.row + 3 - 34) * go;
    const half = [...l.word].length / 2;
    const layer = row > 29 ? v.front : v.text; // over the slots, then under the flying words
    plates(v, { A: (half + 5) * size, B: 3.2 * size, a: 0, b: 0, ...CELL }, col, row, 0, (x, y) => {
      if (size > 0.5 && Math.abs(x) < half + 1 && Math.abs(y) < 0.5) return 'skip'; // the word
      return l.age < 0.08 ? 'fg' : 'green';
    }, layer);
    if (size > 0.5) layer.write(Math.round(col - half), Math.round(row), l.word, 'fg');
    if (Math.floor(l.age * 40) !== Math.floor((l.age - v.dt) * 40)) v.parts.sparks.burst(col, row + 3 * size, { count: 3, reach: 2.5, life: 0.3, color: 'green', aim: -Math.PI / 2, spread: 0.7 });
  }

  /** The opponent typed it once: my shell falls to pieces at the Enemy ship. */
  private drawBroken(v: ViewFrame, b: { age: number; col: number; row: number }) {
    const { age } = b;
    if (age < 0.6) {
      plates(v, { A: 6.5, B: 2.7, a: 0, b: 0, ...CELL }, b.col, b.row + 9 * age * age, age * 16, (x, y) => {
        if (age > 0.35 && Math.abs(Math.round(x * 3 + y * 5)) % 3 !== 0) return 'skip';
        return age < 0.08 ? 'fg' : 'green';
      });
    }
    if (age < 0.1) return;
    const s = 'SHELL CRACKED!';
    const scale = 1.3;
    const width = s.length * scale;
    const at = { col: b.col - width / 2, row: Math.round(b.row + 1.5) };
    v.text.fill(Math.floor(at.col) - 1, at.row, Math.ceil(width) + 2, 2, ' ');
    v.text.writeScaled(at.col, at.row + 0.3, s, scale, Math.floor(age * 10) % 2 === 0 ? 'green' : 'fg');
  }
}

/** Theirs leaves the Enemy ship. */
function incoming(v: ViewFrame) {
  const g = enemyAt(v);
  v.parts.enemy.flash();
  v.parts.sparks.burst(g.col, g.row + 3, { count: 26, reach: 7, life: 0.5, color: 'green' });
  v.arena.sound('shell.incoming');
}

/** A shell in the grid, its plates `apart` cells away from their place. `paint` gives each cell's color or skips it. */
function plates(v: ViewFrame, shape: ShellShape, col: number, row: number, apart: number, paint: (x: number, y: number, row: number) => 'fg' | 'green' | 'skip', layer: Pick<ViewFrame['text'], 'write'> = v.text) {
  for (const c of shellCells(shape)) {
    const mid = plateMiddle(c.plate);
    const r = Math.round(row + c.y + mid.y * apart * 0.5);
    const color = r < TYPED_ROW ? paint(c.x, c.y, r) : 'skip';
    if (color !== 'skip') layer.write(Math.round(col + c.x + mid.x * apart), r, c.glyph, c.seam && color === 'green' ? 'dim' : color);
  }
}

const enemyAt = (v: ViewFrame) => worldToGrid(v.parts.enemy.root.position, v.parts.camera);
