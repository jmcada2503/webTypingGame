// SCREEN FLIP, the look: a ring of arrows flies over, then the whole picture (or the Enemy ship) turns over.
import * as THREE from 'three';
import type { PaletteColor } from '../../../render/AsciiRenderer';
import { ASCII_STYLE } from '../../../render/asciiStyle';
import { SCREEN_FLIP } from '../../../render/ScreenFilters';
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { EnemyShip } from '../../../view/enemy/EnemyShip';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';
import { FLIP, isFlipped } from './rules';
import { Turner } from './turner';

const { cols, rows } = ASCII_STYLE.grid;
const CELL_ASPECT = ASCII_STYLE.referenceCell.height / ASCII_STYLE.referenceCell.width;
/** The Typed word screen with its frame, in cells: this part of the Cockpit stays the right way up, or nobody could type. */
const TYPED = { width: 41, height: 5 };
/** After it lands, the ring opens and is gone in this long. */
const RING_OPEN = 0.22;
const RING_CELLS = 36;
const BELLY_GLOW = 0.3;
/** No ring over the Attack word and the Typed word. */
const RING_LAST_ROW = 34;

/** The flying arrows. `mine`: I used it, so it flies at the Enemy ship. */
interface Ring { mine: boolean; age: number }

export class FlipView implements PowerUpView {
  /** My picture, and the Enemy ship. */
  private mine = new Turner();
  private readonly theirs = new Turner();
  private rings: Ring[] = [];
  private wasFlipped = false;
  private ship: EnemyShip | null = null;

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'used' && e.id === 'flip') this.rings.push({ mine: e.side === v.me, age: 0 });
    if (e.type !== 'fx' || e.id !== 'flip' || e.name !== 'turned') return;
    const me = e.side === v.me;
    if (e.data.again) (me ? this.mine : this.theirs).kick(); // already upside down: it wobbles, so you see it counted
    v.arena.sound(me ? 'flip.turned' : 'flip.gotThem');
    if (!me) {
      const at = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
      v.parts.sparks.burst(at.col, at.row, { count: 16, reach: 5, color: 'green' });
    }
  }

  before(v: ViewFrame) {
    // The Match is over: everything turns back at once.
    const over = v.arena.winner !== null;
    if (over) this.rings = [];
    const flipped = !over && isFlipped(v.me);
    if (this.wasFlipped && !flipped && !over) v.arena.sound('flip.back');
    this.wasFlipped = flipped;
    // The signal is lost: its messages must be read the right way up. My view turns over again when the Match goes on.
    if (v.held) this.mine = new Turner();
    this.mine.update(flipped, v.dt);
    this.theirs.update(!over && isFlipped(v.foe), v.dt);

    SCREEN_FLIP.angle = this.mine.angle;
    const { col, row } = v.parts.cockpit.centerCell;
    Object.assign(SCREEN_FLIP.upright, { x: col / cols, y: 1 - row / rows, halfW: TYPED.width / 2 / cols, halfH: TYPED.height / 2 / rows });
    this.ship = v.parts.enemy;
    this.ship.root.rotation.z = this.theirs.angle;
  }

  draw(v: ViewFrame) {
    for (const r of this.rings) r.age += v.dt;
    this.rings = this.rings.filter((r) => r.age < FLIP.launch + RING_OPEN);
    const ship = worldToGrid(v.parts.enemy.root.position, v.parts.camera);
    for (const r of this.rings) this.drawRing(v, r, ship);
    this.drawDizzy(v, ship);
  }

  dispose() {
    SCREEN_FLIP.angle = 0;
    if (this.ship) this.ship.root.rotation.z = 0;
  }

  /** The Enemy ship while upside down: its dark belly glows a queasy green and it sees stars. */
  private drawDizzy(v: ViewFrame, ship: { col: number; row: number }) {
    const over = Math.max(0, -Math.cos(this.theirs.angle));
    if (over === 0) return;
    // Set after the ship's own update, which starts from its firing flash again every frame: nothing to undo.
    const { material } = v.parts.enemy.parts.hull;
    if (material instanceof THREE.MeshLambertMaterial) material.emissive.g += BELLY_GLOW * over;
    for (let i = 0; i < 6; i++) {
      const a = v.t * 4 + (i / 6) * Math.PI * 2;
      const [c, r] = [ship.col + Math.cos(a) * 24, ship.row + 1 + Math.sin(a) * 6];
      v.text.writeScaled(c, r, i % 2 ? '?' : '*', Math.sin(a) > 0 ? 2 : 1.4, i % 2 ? 'fg' : 'yellow');
    }
  }

  /** Two arrows chasing each other round a circle: mine shrinks toward the Enemy ship, theirs grows at me. */
  private drawRing(v: ViewFrame, r: Ring, ship: { col: number; row: number }) {
    const k = Math.min(1, r.age / FLIP.launch);
    const open = Math.max(0, r.age - FLIP.launch) / RING_OPEN;
    const mix = (a: number, b: number) => a + (b - a) * k * k;
    const col = r.mine ? mix(64, ship.col) : mix(ship.col, 64);
    const row = r.mine ? mix(29, ship.row) : mix(ship.row, 20);
    const radius = (r.mine ? mix(4, 6.5) : mix(2, 11)) + open * (r.mine ? 5 : 22);
    const scale = r.mine ? 1.9 : mix(1.2, 2.8);
    const color: PaletteColor = open > 0 && Math.floor(r.age * 30) % 2 ? 'fg' : 'green';
    const spin = -r.age * 14;
    for (let i = 0; i < RING_CELLS; i++) {
      const j = i % (RING_CELLS / 2);
      if (j > RING_CELLS / 2 - 4) continue; // the gap in front of each arrow
      const a = spin - (i / RING_CELLS) * Math.PI * 2;
      const y = row + Math.sin(a) * radius;
      if (y + scale > RING_LAST_ROW || y < 0) continue;
      const ch = j === RING_CELLS / 2 - 4 ? head(a) : line(a);
      v.front.write(col + Math.cos(a) * radius * CELL_ASPECT - scale / 2, y - scale / 2, ch, color, { scale });
    }
  }
}

/** One of 8 characters by direction: `a` = 0 is right, a quarter turn is down (rows grow downward). */
const by = (chars: string, a: number) => chars[((Math.round((a / Math.PI) * (chars.length / 2)) % chars.length) + chars.length) % chars.length];
/** The line of a circle at angle `a`. */
const line = (a: number) => by('|/-\\|/-\\', a);
/** The arrow head there, going round against the clock. */
const head = (a: number) => by('^>v<', a);
