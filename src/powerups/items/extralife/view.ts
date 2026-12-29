// EXTRA LIFE, the look: a tiny repair crew hammers at the dead lamp on my Lives console, or at the Enemy ship's wing.
import * as THREE from 'three';
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import { LIVES, type Side } from '../../Arena';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';
import { drawCrew, type CrewPlace } from './crew';
import type { RepairData } from './rules';
import { END, FIXED, FLEE, HITS } from './timing';

/** One repair being shown on one ship. */
interface Show {
  mine: boolean;
  /** Lives before it: the screen keeps showing that many until the crew is done. */
  from: number;
  /** False: nothing was broken. */
  repair: boolean;
  age: number;
  /** Seconds since a word hit the ship in the middle of the job, or null. */
  fled: number | null;
}

/** Lamp `i` on the Lives console, in its local space (see Cockpit.ts). */
const lampAt = (i: number) => new THREE.Vector3(-0.1 + i * 0.13, 0.05, 0.06);
/** The broken part of the Enemy ship, in its model's space (see EnemyDamageFx.ts). */
const RIGHT_WING = new THREE.Vector3(2.1, 0.1, 0.2);
const LEFT_WING = new THREE.Vector3(-2.6, 0.1, 0.4);
/** The Enemy ship's damage at this many Lives, as the session works it out. */
const damageOf = (lives: number) => Math.min(1, (LIVES - lives) * 0.4);

export class ExtraLifeView implements PowerUpView {
  private shows: Show[] = [];
  private readonly at = new THREE.Vector3();

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'fx' && e.id === 'extralife') {
      const mine = e.side === v.me;
      this.shows = this.shows.filter((s) => s.mine !== mine);
      this.shows.push({ mine, from: (e.data as RepairData).from, repair: e.name === 'repair', age: 0, fled: null });
    }
    if (e.type === 'lifeLost') this.hit(e.side, e.lives, v);
  }

  /** The rules give the Life at once; the lamp (or the enemy's wing) comes back when the crew is done. */
  before(v: ViewFrame) {
    for (const s of this.shows) {
      const was = s.age;
      s.age += v.dt;
      if (s.fled !== null) s.fled += v.dt;
      const passed = (at: number) => s.fled === null && was < at && s.age >= at;
      const place = this.place(s, v);
      HITS.forEach((at, i) => {
        if (!passed(at)) return;
        const side = i % 2 ? 1 : -1;
        v.parts.sparks.burst(place.col + side * place.halfWidth, place.row - place.halfHeight, { count: 7, reach: s.mine ? 3 : 2, life: 0.3, aim: side > 0 ? 0.6 : Math.PI - 0.6, spread: 1 });
      });
      if (passed(FIXED)) {
        v.arena.sound(s.repair ? 'extralife.fixed' : 'extralife.fine');
        if (s.repair) v.parts.sparks.burst(place.col, place.row, { count: 22, reach: s.mine ? 6 : 4, life: 0.5, color: s.mine ? 'green' : 'yellow' });
      }
      if (!s.repair || s.fled !== null || s.age >= FIXED) continue;
      if (s.mine) v.state.lives = Math.min(v.state.lives, s.from);
      else v.state.enemyDamage = Math.max(v.state.enemyDamage, damageOf(s.from));
    }
    this.shows = this.shows.filter((s) => s.age < END && (s.fled ?? 0) < FLEE);
  }

  draw(v: ViewFrame) {
    for (const s of this.shows) {
      const place = this.place(s, v);
      if (s.mine) this.clearWarning(v);
      if (s.mine && s.repair && s.fled === null) this.lampFlicker(s, place, v);
      drawCrew(v.text, place, s.age, s.fled);
      if (s.age >= FIXED && s.fled === null) this.say(s, v);
    }
  }

  dispose() {
    this.shows = [];
  }

  /** A word lands while they work: they run, and the Life just given is seen going out. */
  private hit(side: Side, lives: number, v: ViewFrame) {
    const s = this.shows.find((x) => x.mine === (side === v.me));
    if (!s || s.fled !== null) return;
    // One frame with the Life in place: the Cockpit's flicker and damage start from seeing it drop.
    if (s.mine && s.repair && s.age < FIXED) v.state.lives = Math.min(LIVES, lives + 1);
    s.fled = 0;
  }

  /** The HULL warning is written where the crew stands (see PlayerDamageFx.ts): blank it while they work. */
  private clearWarning(v: ViewFrame) {
    const { group } = v.parts.cockpit.damageParts.consoles.lives;
    const at = worldToGrid(group.localToWorld(this.at.set(0.02, 0.15, 0.05)), v.parts.camera);
    v.text.fill(Math.round(at.col) - 10, Math.round(at.row), 20, 1, ' ');
  }

  /** The dead lamp tries to light with each blow, more and more. */
  private lampFlicker(s: Show, p: CrewPlace, v: ViewFrame) {
    if (s.age >= FIXED) return;
    const i = HITS.filter((at) => s.age >= at).length - 1;
    if (i < 1 || s.age - HITS[i] > 0.02 + i * 0.016) return;
    [' @@@ ', '@@@@@', ' @@@ '].forEach((line, k) => {
      const cells = line.trim();
      v.text.write(Math.round(p.col - cells.length / 2), Math.round(p.row - 1.5) + k, cells, 'red');
    });
  }

  private say(s: Show, v: ViewFrame) {
    const line = s.repair ? (s.mine ? 'SHIP REPAIRED!' : 'ENEMY REPAIRED!') : s.mine ? 'SHIP OK!' : 'ENEMY SHIP OK';
    const age = s.age - FIXED;
    const scale = age < 0.08 ? 2.1 : 1.7;
    const center = s.mine ? 18 : 64;
    const row = s.mine ? 25 : 16;
    const col = center - (line.length * scale) / 2;
    v.text.fill(Math.floor(col), Math.floor(row), Math.ceil(line.length * scale) + 1, 2, ' ');
    const blink = age < 0.3 && Math.floor(age * 16) % 2 === 1;
    v.text.writeScaled(col, row, line, scale, blink ? 'fg' : s.mine ? 'green' : 'red');
  }

  private place(s: Show, v: ViewFrame): CrewPlace {
    const { cockpit, enemy, camera } = v.parts;
    if (s.mine) {
      const { group } = cockpit.damageParts.consoles.lives;
      group.updateWorldMatrix(true, false);
      const at = worldToGrid(group.localToWorld(this.at.copy(lampAt(Math.min(s.from, LIVES - 1)))), camera);
      // The right one comes from behind the yoke column, never as far as the Typed word screen.
      const [halfWidth, scale] = [2.8, 1.9];
      return { col: at.col, row: at.row, halfWidth, halfHeight: 1.7, scale, from: [18, Math.max(4, 39 - at.col - halfWidth - scale * 3)] };
    }
    const model = enemy.parts.hull.parent!;
    model.updateWorldMatrix(true, false);
    const at = worldToGrid(model.localToWorld(this.at.copy(s.from >= 2 ? LEFT_WING : RIGHT_WING)), camera);
    return { col: at.col, row: at.row, halfWidth: 1.5, halfHeight: -0.4, scale: 1.4, from: [10, 10] };
  }
}
