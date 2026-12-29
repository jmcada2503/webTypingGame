// INK, the look: blots over my sky, a splattered Enemy ship, and the blobs flying between them.
import { worldToGrid } from '../../../view/cockpit/gridProjection';
import type { Side } from '../../Arena';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';
import { CLEAR, COVER, FLY, inkOn, meltOf } from './rules';
import { CLEAR_ROW, makeBlob, meltedRows, partedRows, splatMaker, type InkRow, type Splat } from './splat';

/** The burst opens in this many seconds. */
const BURST = 0.2;
/** Steps of the burst and of the melting: `v.front` repaints only when one changes. */
const BURST_STEPS = 5;
const MELT_STEPS = 40;
/** The blob in the air is drawn at one of these sizes (rows). */
const SIZES = [1, 1.5, 2, 2.6, 3.3, 4.2, 5.4, 7, 9];
const ENEMY_CENTER = { col: 64, row: 9 };

export class InkView implements PowerUpView {
  /** The ink on my sky, built once per blob: the string rows of the current step. */
  private seed = 0;
  private make: ((grow: number) => Splat) | null = null;
  private full: Splat | null = null;
  private step = '';
  private rows: InkRow[] = [];
  /** The ink on the Enemy ship. */
  private shipSeed = 0;
  private ship: Splat | null = null;
  /** A blob in the air, small to big. */
  private readonly blobs = SIZES.map((r, i) => makeBlob(31 + i, r, { drops: i > 2 ? 5 : 0 }));
  /** The sound of my sky clearing was played for this ink. */
  private cleared = false;

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type === 'used' && e.id === 'ink') {
      if (e.side === v.me) v.parts.sparks.burst(64, CLEAR_ROW - 1, { count: 12, reach: 5, color: 'fg', spread: 0.9 });
      else v.parts.enemy.flash();
    }
    if (e.type !== 'fx' || e.id !== 'ink' || e.name !== 'splat') return;
    if (e.side === v.me) {
      this.cleared = false;
      v.arena.sound('ink.splat');
    } else {
      const at = this.shipAt(v);
      v.parts.sparks.burst(at.col, at.row, { count: 26, reach: 8, life: 0.5, color: 'fg' });
      v.parts.enemy.flash();
      v.arena.sound('ink.hit');
    }
  }

  draw(v: ViewFrame) {
    if (v.arena.winner) return;
    this.drawShip(v);
    this.drawSky(v);
    this.drawBlobs(v, v.foe, true);
    this.drawBlobs(v, v.me, false);
  }

  // ---- my sky ----

  private drawSky(v: ViewFrame) {
    const data = inkOn(v.me)?.data;
    if (!data || data.age === null || data.age >= COVER) return;
    if (data.seed !== this.seed || !this.make) {
      this.seed = data.seed;
      this.make = splatMaker(data.seed);
      this.full = this.make(1);
      this.step = '';
    }
    const open = Math.min(BURST_STEPS, 1 + Math.floor((data.age / BURST) * BURST_STEPS));
    const melt = Math.floor(meltOf(data.age) * MELT_STEPS);
    const step = `${open}/${melt}`;
    if (step !== this.step) {
      this.step = step;
      this.rows = partedRows(open < BURST_STEPS ? this.make(0.35 + (0.65 * open) / BURST_STEPS) : this.full!, melt / MELT_STEPS);
    }
    if (data.age > COVER - CLEAR && !this.cleared) {
      this.cleared = true;
      v.arena.sound('ink.clear');
    }
    this.cover(v, this.rows, 0, 0);
  }

  /** Over the flying words: black under every inked cell, then the ink. */
  private cover(v: ViewFrame, rows: InkRow[], col: number, row: number) {
    for (const r of rows) {
      if (row + r.row < 0 || row + r.row >= CLEAR_ROW) continue; // it comes from, and runs down, behind the Cockpit
      for (const [c, w] of r.spans) v.front.fill(col + c, row + r.row, w, 1);
      v.front.write(col, row + r.row, r.dark, 'dim');
      if (r.shine.trim()) v.front.write(col, row + r.row, r.shine, 'fg');
    }
  }

  /** Under the flying words: my own ink, and what sticks to the Enemy ship, must not hide the words flying at me. */
  private under(v: ViewFrame, rows: InkRow[], col: number, row: number) {
    for (const r of rows) {
      if (row + r.row < 0 || row + r.row >= CLEAR_ROW) continue;
      for (const [c, w] of r.spans) {
        v.text.write(col + c, row + r.row, r.dark.slice(c, c + w), 'dim');
        for (let i = c; i < c + w; i++) if (r.shine[i] !== ' ') v.text.write(col + i, row + r.row, r.shine[i], 'fg');
      }
    }
  }

  // ---- in the air ----

  private drawBlobs(v: ViewFrame, target: Side, mine: boolean) {
    for (const left of inkOn(target)?.data.blobs ?? []) {
      const k = Math.min(1, Math.max(0, 1 - left / FLY));
      // Mine shrinks away to the Enemy ship; theirs starts tiny there and swells right up to the glass.
      const near = mine ? (1 - k) ** 1.5 : k ** 1.6;
      const size = Math.round(mine ? 1 + near * 4 : near * 8.4);
      const blob = this.blobs[Math.min(this.blobs.length - 1, size)];
      const from = mine ? { col: 64, row: CLEAR_ROW + 1 } : ENEMY_CENTER;
      const to = mine ? this.shipAt(v) : { col: 64, row: 15 };
      const e = mine ? 1 - (1 - k) ** 1.6 : k;
      const row = from.row + (to.row - from.row) * e - (mine ? 0 : Math.sin(k * Math.PI) * 3);
      const col = from.col + (to.col - from.col) * e;
      const [c, r] = [Math.round(col - blob.cols / 2), Math.round(row - blob.rows / 2)];
      if (mine) this.under(v, meltedRows(blob, 0), c, r);
      else this.cover(v, meltedRows(blob, 0), c, r);
    }
  }

  // ---- the Enemy ship ----

  private shipAt(v: ViewFrame) {
    return worldToGrid(v.parts.enemy.root.position, v.parts.camera);
  }

  private drawShip(v: ViewFrame) {
    const data = inkOn(v.foe)?.data;
    if (!data || data.age === null || data.age >= COVER) return;
    if (data.seed !== this.shipSeed || !this.ship) {
      this.shipSeed = data.seed;
      this.ship = makeBlob(data.seed, 5.2, { wide: 1.9, drops: 10 });
    }
    const at = this.shipAt(v);
    const col = Math.round(at.col - this.ship.cols / 2);
    const row = Math.round(at.row - this.ship.rows / 2);
    this.under(v, meltedRows(this.ship, meltOf(data.age)), col, row);
    // It has no idea what is going on.
    if (meltOf(data.age) > 0.5) return;
    for (let i = 0; i < 3; i++) {
      const up = Math.floor(v.t * 5 + i * 1.7) % 3 === 0 ? 1 : 0;
      v.text.writeScaled(at.col - 9 + i * 8, Math.max(0, row - 1 - up), '?', 2, 'yellow');
    }
  }
}
