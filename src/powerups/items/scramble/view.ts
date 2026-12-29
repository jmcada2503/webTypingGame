// SCRAMBLE, the look: a lit bomb flies across and bursts; the letters jump to their new places.
import type { PaletteColor } from '../../../render/AsciiRenderer';
import { ASCII_STYLE } from '../../../render/asciiStyle';
import type { WordLook } from '../../../view/GameViewState';
import type { ArenaEvent, PowerUpView, ViewFrame } from '../../types';
import { BOMB_SECONDS, bombsAt, scrambleOf, type BurstData, type Shuffled } from './rules';

/** The letters are in their new places after this long: short, the player has to read them. */
const TUMBLE_SECONDS = 0.5;
const ASPECT = ASCII_STYLE.referenceCell.height / ASCII_STYLE.referenceCell.width;
const { ramp } = ASCII_STYLE;

type Spot = { col: number; row: number; r: number };
/** Where a bomb starts and bursts (cells, radius in rows): at me it grows, at them it shrinks into the distance. */
const PATH: Record<'atMe' | 'atThem', { from: Spot; to: Spot; bulge: number; wait: Spot }> = {
  atMe: { from: { col: 64, row: 10, r: 1.2 }, to: { col: 64, row: 21, r: 4.6 }, bulge: 15, wait: { col: 64, row: 18.5, r: 2 } },
  atThem: { from: { col: 64, row: 32, r: 4.6 }, to: { col: 64, row: 9.5, r: 1.4 }, bulge: -16, wait: { col: 92, row: 18.5, r: 1.6 } },
};

type Put = (col: number, row: number, s: string, color: PaletteColor, scale?: number) => void;
type Flying = { col: number; row: number; vc: number; vr: number; ch: string; color: PaletteColor };
type Blast = { at: Spot; onMe: boolean; age: number; bits: Flying[]; words: Shuffled[] };

/** From where it got to, to where it waits. */
const PARK_SECONDS = 0.3;
const BLAST_SECONDS = 0.6;
/** The part of the blast over the words: over before the letters settle. */
const FLASH_SECONDS = 0.16;
/** The words I shuffled, under my banner ("YOU USED SCRAMBLE"), going away with it. */
const REPORT = { col: 24, row: 15, size: 1.8, words: 3, seconds: 1.5, still: 0.3 };

export class ScrambleView implements PowerUpView {
  private blasts: Blast[] = [];

  /** The shuffled words: letters jump from their old places to the new ones, then stay a little uneven. */
  before(v: ViewFrame) {
    for (const w of v.state.wordBullets) {
      const b = v.me.bullets.find((x) => x.id === w.id);
      const s = b && scrambleOf(b);
      if (!s) continue;
      const k = Math.min(1, (v.arena.time - s.at) / TUMBLE_SECONDS);
      const look = (w.look ??= {});
      look.scale = (look.scale ?? 1) * (1 + 0.3 * Math.sin(Math.PI * k));
      look.decor = uneven(look.decor ?? null, s.order, k);
    }
  }

  on(e: ArenaEvent, v: ViewFrame) {
    if (e.type !== 'fx' || e.id !== 'scramble') return;
    if (e.name === 'wait') return v.arena.sound('scramble.wait');
    const onMe = e.side === v.me;
    const data = e.data as BurstData;
    v.arena.sound(onMe ? 'scramble.boom' : 'scramble.hit');
    if (!onMe) v.parts.enemy.flash();
    const path = PATH[onMe ? 'atMe' : 'atThem'];
    const at = data.waited ? path.wait : path.to;
    const letters = data.words.flatMap((w) => [...w.to]);
    const bits = Array.from({ length: 26 }, (_, i): Flying => {
      const a = (i / 26) * Math.PI * 2 + Math.random() * 0.3;
      const speed = (onMe ? 22 : 15) * (0.5 + Math.random() * 0.8);
      return { col: at.col, row: at.row, vc: Math.cos(a) * speed * ASPECT, vr: -Math.sin(a) * speed, ch: letters[i % letters.length].toUpperCase(), color: i % 3 === 0 ? 'fg' : 'yellow' };
    });
    this.blasts.push({ at, onMe, age: 0, bits, words: data.words });
  }

  draw(v: ViewFrame) {
    if (!v.arena.winner) for (const onMe of [true, false]) this.drawBombs(v, onMe);
    for (const b of this.blasts) {
      b.age += v.dt;
      drawBlast(v, b);
      if (!b.onMe) drawReport(v, b);
    }
    this.blasts = this.blasts.filter((b) => b.age < (b.onMe ? BLAST_SECONDS : REPORT.seconds));
  }

  dispose() {
    this.blasts = [];
  }

  private drawBombs(v: ViewFrame, onMe: boolean) {
    const path = PATH[onMe ? 'atMe' : 'atThem'];
    const under: Put = (col, row, s, color) => v.text.write(Math.round(col), Math.round(row), s, color); // small: always at scale 1
    const over: Put = (col, row, s, color, scale = 1) => v.front.write(col, row, s, color, { scale, back: true });
    let queue = 0;
    for (const bomb of bombsAt(onMe ? v.me : v.foe)) {
      if (bomb.waiting) {
        const { col, row, r } = path.wait;
        const park = Math.min(1, -bomb.left / PARK_SECONDS);
        const slide = (a: number, b: number) => a + (b - a) * park * (2 - park);
        drawBomb(under, { col: slide(path.to.col, col + queue++ * r * 5), row: slide(path.to.row, row + Math.sin(v.t * 4) * 0.3), r: slide(path.to.r, r) }, v.t);
        if (queue > 1 || park < 1) continue;
        const s = onMe ? 'WAITING FOR A WORD' : 'WAITS FOR YOUR NEXT WORD';
        v.text.write(Math.round(col - s.length / 2), Math.round(row + r + 1.4), s, Math.floor(v.t * 3) % 2 === 0 ? 'yellow' : 'fg');
        continue;
      }
      const k = Math.min(1, 1 - bomb.left / BOMB_SECONDS); // online it may hang there until the opponent's browser answers
      const mid = (a: number, b: number, x = k) => a + (b - a) * x;
      drawBomb(over, {
        col: mid(path.from.col, path.to.col) + Math.sin(Math.PI * k) * path.bulge,
        row: mid(path.from.row, path.to.row),
        // Perspective: it changes size fastest near me.
        r: mid(path.from.r, path.to.r, onMe ? k * k : 1 - (1 - k) ** 2),
      }, v.t);
    }
  }
}

/** A shaded ball like the Enemy ship's hull, with a fizzing fuse and letters that keep changing places. */
function drawBomb(put: Put, { col, row, r }: Spot, t: number) {
  const top = Math.round(row - r);
  const bottom = Math.max(top, Math.round(row + r) - 1);
  for (let y = top; y <= bottom; y++) {
    const dy = (y + 0.5 - row) / r;
    const half = Math.max(1, Math.round(Math.sqrt(Math.max(0, 1 - dy * dy)) * r * ASPECT));
    const c0 = Math.round(col) - half;
    let s = '';
    for (let c = 0; c < half * 2; c++) {
      const dx = (c0 + c + 0.5 - col) / (r * ASPECT);
      const dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
      const light = Math.max(0, (-dx - 1.2 * dy + dz) / 1.86);
      s += ramp[Math.min(ramp.length - 1, 2 + Math.floor(light * light * 10.9))];
    }
    put(c0, y, s, 'fg');
  }
  const step = Math.floor(t * 14);
  if (r > 1.5) {
    const label = ['ABC', 'CAB', 'BCA', 'ACB', 'BAC'][Math.floor(t * 9) % 5];
    const size = Math.max(1, r / 2.1);
    put(col - (3 * size) / 2, row - size / 2, label, 'yellow', size);
  }
  const cx = Math.round(col);
  if (r > 1.5) {
    put(cx - 1, top - 1, '[=]', 'dim');
    put(cx + 1, top - 2, r > 3 ? '_/' : '/', 'fg');
  }
  const [fc, fr] = r > 1.5 ? [cx + (r > 3 ? 3 : 2), top - 3] : [cx, top - 1];
  put(fc, fr, '*+x#'[step % 4], step % 2 ? 'yellow' : 'fg');
  const around = [[-1, 0], [1, 0], [0, -1], [1, -1]];
  for (let i = 0; i < (r > 1.5 ? 2 : 1); i++) {
    const [dc, dr] = around[(step * 3 + i * 2) % 4];
    put(fc + dc, fr + dr, "'.+"[(step + i) % 3], i ? 'red' : 'yellow');
  }
}

/** A ring and letters thrown everywhere, all under the words: they must be readable at once. */
function drawBlast(v: ViewFrame, b: Blast) {
  const k = b.age / BLAST_SECONDS;
  if (k >= 1) return;
  const { col, row } = b.at;
  const reach = b.onMe ? 13 : 8;
  if (b.age < FLASH_SECONDS) drawFlash(v, b.at, (b.onMe ? 5.5 : 3) * (0.6 + (0.4 * b.age) / FLASH_SECONDS));
  const rad = 1 + reach * Math.sqrt(k);
  const ch = k < 0.25 ? '@' : k < 0.5 ? '*' : k < 0.75 ? '+' : '.';
  for (let deg = 0; deg < 360; deg += Math.max(5, 40 / rad)) {
    if (k > 0.4 && Math.sin(deg * 7) > 0.3) continue;
    const a = (deg * Math.PI) / 180;
    put(v, col + Math.cos(a) * rad * ASPECT, row - Math.sin(a) * rad, ch, 'yellow');
  }
  for (const f of b.bits) {
    f.col += f.vc * v.dt;
    f.row += f.vr * v.dt;
    put(v, f.col, f.row, k > 0.8 ? '.' : f.ch, f.color);
  }
  if (b.onMe && b.age < FLASH_SECONDS + 0.06) v.front.center(row - 1.5, 'KABOOM!', 'fg', { col, scale: 3, back: true });
}

function drawFlash(v: ViewFrame, { col, row }: Spot, r: number) {
  for (let y = Math.ceil(row - r); y < row + r; y++) {
    const half = Math.round(Math.sqrt(Math.max(0, r * r - (y + 0.5 - row) ** 2)) * ASPECT);
    if (half > 0) v.front.write(Math.round(col) - half, y, '#@*@'.repeat(half).slice(0, half * 2), 'yellow', { back: true });
  }
}

/** The words I shuffled, seen changing; red, like the Attack words they are. */
function drawReport(v: ViewFrame, b: Blast) {
  const { col, size } = REPORT;
  const k = Math.min(1, Math.max(0, (b.age - REPORT.still) / TUMBLE_SECONDS));
  const words = b.words.slice(0, REPORT.words);
  words.forEach((w, line) => {
    const left = col - (w.order.length * size) / 2;
    const row = REPORT.row + line * 2.6;
    [...w.to].forEach((ch, i) => {
      const at = place(i, w.order[i], k);
      v.text.writeScaled(left + (i + at.dx) * size, row - at.up * size * 0.6, ch, size, 'red');
    });
  });
  const more = b.words.length - words.length;
  if (more > 0) v.text.write(col - 3, Math.round(REPORT.row + words.length * 2.6), `+${more} MORE`, 'red');
}

const put = (v: ViewFrame, col: number, row: number, ch: string, color: PaletteColor) => {
  const [c, r] = [Math.floor(col), Math.floor(row)];
  // Never over the Attack word and the Typed word.
  if (c >= 0 && c < 128 && r >= 0 && r < 34) v.text.write(c, r, ch, color);
};

/** Letter `i` on its way from place `from` (k 0) to its own (k 1), in letters: it jumps over or under the others. */
function place(i: number, from: number, k: number) {
  const ease = k * k * (3 - 2 * k);
  const way = i % 2 ? 1 : -1;
  // Lower jumps downwards: the next word's bar is there. One whole turn, so it starts and ends upright.
  return { dx: (from - i) * (1 - ease), up: Math.sin(Math.PI * k) * (way > 0 ? 0.8 : -0.4), turn: (1 - ease) * way * Math.PI * 2 };
}

/** Where a letter of a shuffled word rests: enough to notice, not enough to slow the reading. */
const REST = [
  { up: 0.07, turn: -0.12 },
  { up: -0.06, turn: 0.1 },
  { up: 0.03, turn: 0.13 },
  { up: -0.08, turn: -0.08 },
  { up: 0.08, turn: 0.07 },
];

/** The letters one by one: on their way while the word is being shuffled, then a little out of line. */
function uneven(old: WordLook['decor'], order: number[], k: number): WordLook['decor'] {
  return {
    key: `${old?.key ?? ''}|scramble${k < 1 ? k.toFixed(3) : ''}${order.join()}`,
    padX: Math.max(old?.padX ?? 0, 0.15),
    padY: Math.max(old?.padY ?? 0, k < 1 ? 0.9 : 0.12),
    draw: (g, box) => old?.draw(g, box),
    letter(i) {
      const jump = place(i, order[i], k);
      const rest = REST[i % REST.length];
      return { dx: jump.dx, up: jump.up + rest.up, turn: jump.turn + rest.turn };
    },
  };
}
