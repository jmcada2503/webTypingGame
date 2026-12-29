// The Rocket on one player's screen: the loaded Attack word, mine flying away, theirs coming.
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { ArenaEvent, Bullet, PowerUpView, ViewFrame } from '../../types';
import { CELL_ASPECT, drawFire, noise, rocketScale } from './look';
import { RocketModel } from './RocketModel';

/** The launch: smoke and fire out of my Cockpit, seconds. */
const LAUNCH_SECONDS = 0.8;
/** Nothing of the launch is drawn below this row: the Attack word and the Typed word are there. */
const LAUNCH_FLOOR = 33;
/** The Enemy ship is kicked back when it fires one. */
const KICK = { seconds: 0.5, back: 5 };
/** The blast on the Enemy ship (a normal hit is 3). */
const HIT_BOOM = 4.6;
/** The middle column: my Cockpit. */
const MIDDLE = 64;

type Flying = { model: RocketModel; word: string; age: number; side: number; at: { col: number; row: number } };

export class RocketView implements PowerUpView {
  /** My rockets on their way to the Enemy ship, by word id. */
  private readonly mine = new Map<string, Flying>();
  /** Where each rocket coming at me was drawn last. */
  private readonly theirs = new Map<string, { col: number; row: number }>();
  private launchAge = Infinity;
  private kickAge = Infinity;
  private kick = 0;
  private boom = false;
  private side = 1;
  private enemy: ViewFrame['parts']['enemy'] | null = null;

  on(e: ArenaEvent, v: ViewFrame) {
    if (!('bullet' in e) || e.bullet.power !== 'rocket') return;
    if (e.type === 'fired' && e.side === v.me) this.launch(v);
    if (e.type === 'fired' && e.side === v.foe) this.incoming(v);
    if (e.type === 'destroyed' && e.side === v.me) {
      this.fireworks(v, this.theirs.get(e.bullet.id));
      if (e.by === 'typed') v.arena.sound('rocket.burst');
    }
    if (e.type === 'destroyed' && e.side === v.foe) this.fireworks(v, this.mine.get(e.bullet.id)?.at, 0.45);
    if (e.type === 'arrived' && e.side === v.me) this.fireworks(v, this.theirs.get(e.bullet.id));
    if (e.type === 'arrived' && e.side === v.foe) {
      this.boom = true;
      v.arena.sound('rocket.boom');
    }
  }

  /** My rockets are part of the scene: not over the notes about a lost signal, nor around a ship that is gone. */
  before(v: ViewFrame) {
    for (const f of this.mine.values()) f.model.root.visible = !v.held && !v.arena.winner;
  }

  draw(v: ViewFrame) {
    this.enemy = v.parts.enemy;
    if (this.boom) v.parts.shotHitFx.hit(HIT_BOOM); // here, after the game started its normal, smaller one
    this.boom = false;
    this.drawLaunch(v);
    this.drawMine(v);
    this.drawTheirs(v);
    this.kickEnemy(v.dt);
  }

  /** My Attack word is a rocket lying on its launcher: engine and flames at the left, nose at the right. */
  drawLoaded(v: ViewFrame) {
    const { col, row, width, height: s } = v.attackRect;
    const { text, t } = v;
    const flick = Math.floor(t * 14);
    text.writeScaled(col - 1.3 * s, row, '[', s, 'yellow');
    text.writeScaled(col + width + 0.3 * s, row, ')>', s, 'yellow');
    const mid = row + s / 2;
    const from = col - 1.5 * s;
    drawFire(text, { col: from, row: mid, toCol: from - 10, toRow: mid, length: Math.min(10 + 3 * noise(flick, 1), (from - 35) / CELL_ASPECT), width: 1.2, endWidth: 0.8, heat: 1.15, rows: [Math.floor(row), Math.ceil(row + s) - 1] }, t);
  }

  dispose() {
    for (const f of this.mine.values()) f.model.dispose();
    this.mine.clear();
    this.theirs.clear();
    if (this.enemy) this.enemy.effectOffset.z -= this.kick;
    this.kick = 0;
  }

  // ---- mine ----

  private launch(v: ViewFrame) {
    this.launchAge = 0;
    v.arena.sound('rocket.launch');
    v.parts.attackSparks.fire(v.parts.enemy.root.position); // on top of the normal Shot's
    v.parts.sparks.burst(MIDDLE, LAUNCH_FLOOR - 1, { count: 34, reach: 13, life: 0.6, aim: Math.PI / 2, spread: 1.35 });
    v.parts.sparks.burst(MIDDLE, LAUNCH_FLOOR - 1, { count: 22, reach: 8, life: 0.7, color: 'red', aim: Math.PI / 2, spread: 1.4 });
  }

  /** Smoke rolls out to both sides of the Cockpit. */
  private drawLaunch(v: ViewFrame) {
    if (this.launchAge >= LAUNCH_SECONDS) return;
    this.launchAge += v.dt;
    const k = Math.min(1, this.launchAge / LAUNCH_SECONDS);
    const half = 34 * Math.sqrt(k);
    const step = Math.floor(v.t * 12);
    for (let c = Math.floor(MIDDLE - half); c <= MIDDLE + half; c++) {
      const out = Math.abs(c - MIDDLE) / Math.max(half, 1);
      const tall = (1.5 + 5.5 * Math.sqrt(k)) * (0.55 + 0.45 * Math.sin(out * 9 + k * 5)) * (1.1 - out * 0.6);
      for (let j = 0; j < tall; j++) {
        const thick = (1 - j / tall) * 0.6 + noise(c, j, step) * 0.6 - k * k * 0.7;
        if (thick < 0.12) continue;
        const hot = k < 0.35 && out < 0.5;
        v.text.write(c, LAUNCH_FLOOR - j, '.:oO@'[Math.min(4, Math.floor(thick * 5))], hot ? (thick > 0.6 ? 'yellow' : 'red') : thick > 0.55 ? 'fg' : 'dim');
      }
    }
  }

  private drawMine(v: ViewFrame) {
    const rockets = v.foe.bullets.filter((b) => b.power === 'rocket');
    for (const [id, f] of this.mine) {
      if (rockets.some((b) => b.id === id)) continue;
      f.model.dispose();
      this.mine.delete(id);
    }
    for (const b of rockets) {
      let f = this.mine.get(b.id);
      if (!f) {
        this.side = -this.side;
        f = { model: new RocketModel(v.parts.scene), word: b.word, age: 0, side: this.side, at: { col: MIDDLE, row: LAUNCH_FLOOR } };
        this.mine.set(b.id, f);
      }
      f.age += v.dt;
      this.fly(f, b, v);
    }
  }

  private fly(f: Flying, b: Bullet, v: ViewFrame) {
    const { camera, enemy } = v.parts;
    f.model.place(Math.min(1, b.flight), f.side, enemy.root.position, v.t);
    f.at = worldToGrid(f.model.root.position, camera);
    const tail = worldToGrid(f.model.tail(), camera);
    const long = Math.hypot((f.at.col - tail.col) / CELL_ASPECT, f.at.row - tail.row);
    drawFire(v.text, { col: tail.col, row: tail.row, toCol: tail.col * 2 - f.at.col, toRow: tail.row * 2 - f.at.row, length: long * 3.2, width: long * 0.45, endWidth: long * 0.9, rows: [2, LAUNCH_FLOOR] }, v.t);
    // My word is painted on it while it is close enough to read.
    const scale = long * 0.42;
    if (f.age < LAUNCH_SECONDS && scale > 0.6) {
      // Under the flying words: it must not cover one I have to type.
      const width = [...f.word].length * scale;
      const [col, row] = [f.at.col - width / 2, f.at.row - scale / 2];
      if (row + scale <= LAUNCH_FLOOR + 1) {
        v.text.fill(Math.floor(col), Math.floor(row), Math.ceil(width) + 1, Math.ceil(scale), ' ');
        v.text.writeScaled(col, row, f.word, scale, 'red');
      }
    }
  }

  // ---- theirs ----

  private incoming(v: ViewFrame) {
    this.kickAge = 0;
    v.arena.sound('rocket.incoming');
    const g = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    v.parts.sparks.burst(g.col, g.row, { count: 26, reach: 8, life: 0.55 });
    v.parts.sparks.burst(g.col, g.row, { count: 20, reach: 5, life: 0.7, color: 'red' });
  }

  /** The Enemy ship jumps back from the blast and eases home. Only its own share is added, other effects move it too. */
  private kickEnemy(dt: number) {
    if (!this.enemy || this.kickAge >= KICK.seconds) return;
    this.kickAge += dt;
    const k = Math.min(1, this.kickAge / KICK.seconds);
    const now = k >= 1 ? 0 : -KICK.back * Math.sin(Math.PI * Math.sqrt(k));
    this.enemy.effectOffset.z += now - this.kick;
    this.kick = now;
    if (k >= 1 && Math.abs(this.enemy.effectOffset.z) < 1e-9) this.enemy.effectOffset.z = 0; // no rounding left over
  }

  /** Fire and smoke from each rocket back along its path, toward the ship that sent it. */
  private drawTheirs(v: ViewFrame) {
    const { words, camera, enemy } = v.parts;
    const rockets = v.me.bullets.filter((b) => b.power === 'rocket');
    for (const id of this.theirs.keys()) if (!rockets.some((b) => b.id === id)) this.theirs.delete(id);
    const ship = worldToGrid(enemy.root.position, camera);
    for (const b of rockets) {
      const at = words.placeOf(b.id, camera);
      if (!at) continue;
      this.theirs.set(b.id, at);
      if (v.arena.rate(v.me, b) <= 0) continue;
      const em = at.em / rocketScale(b); // the fire is as big as for a normal word
      const away = Math.hypot((at.col - ship.col) / CELL_ASPECT, at.row - ship.row);
      const half = ([...b.word].length * em * 0.6) / 2;
      drawFire(v.text, { col: at.col, row: at.row - em * 0.5, toCol: ship.col, toRow: ship.row, length: Math.min(away * 0.85, 4 + em * 5), width: Math.max(0.8, half * 1.1), endWidth: Math.max(0.5, half * 0.35), rows: [1, 34] }, v.t);
    }
  }

  // ---- both ----

  /** It bursts where it was. */
  private fireworks(v: ViewFrame, at: { col: number; row: number } | undefined, size = 1) {
    if (!at) return;
    v.parts.sparks.burst(at.col, at.row, { count: Math.round(28 * size), reach: 9 * size, life: 0.6 });
    v.parts.sparks.burst(at.col, at.row, { count: Math.round(20 * size), reach: 5.5 * size, life: 0.8, color: 'red' });
    v.parts.sparks.burst(at.col, at.row, { count: Math.round(10 * size), reach: 3 * size, life: 0.4, color: 'fg' });
  }
}
