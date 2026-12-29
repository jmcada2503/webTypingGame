// INK, the shapes: lumpy blots of characters, as row-long strings (no drawing here).
import { ASCII_STYLE } from '../../../render/asciiStyle';

/** The first row the ink never touches: Attack word, Lives and Typed word are from here down (what I hold is drawn over it). */
export const CLEAR_ROW = 29;
export const SKY = { cols: ASCII_STYLE.grid.cols, rows: CLEAR_ROW };
/** A cell is this much taller than wide. */
const ASPECT = ASCII_STYLE.referenceCell.height / ASCII_STYLE.referenceCell.width;
/** The rim (bright, two cells deep), then the body, which mixes the heavy ones. */
const RIM = '.:*%';
const BODY = '#@%@#@*@';
/** How far in the rim goes, in rows. */
const RIM_ROWS = 0.95;

interface Blot { x: number; y: number; r: number; lumps: { n: number; a: number; p: number }[] }

export interface Splat {
  cols: number;
  rows: number;
  /** The ink's character per cell; ' ' = none. */
  chars: string[];
  /** 1 where it is bright: the rim, and where the light catches the wet ink. */
  shine: Uint8Array;
  /** How late each column starts to run, 0 to 1. */
  lag: Float32Array;
  seed: number;
}

/** One row of ink: the cells to black out, the ink on them, and its bright spots (same length strings). */
export interface InkRow { row: number; spans: [col: number, width: number][]; dark: string; shine: string }

function randomOf(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Distances are in rows. */
function blot(x: number, y: number, r: number, rnd: () => number): Blot {
  return { x, y, r, lumps: [3, 5, 8, 13].map((n, i) => ({ n: n + Math.floor(rnd() * 2), a: [0.14, 0.12, 0.09, 0.06][i] * (0.6 + rnd() * 0.8), p: rnd() * 6.283 })) };
}

const edge = (b: Blot, a: number) => b.r * (1 + b.lumps.reduce((s, l) => s + l.a * Math.sin(l.n * a + l.p), 0));

/** `inside`: rows from the cell to the blots' edge (0 = outside). `shine`: the light catches it there. */
function inkAt(blots: Blot[], x: number, y: number, grow: number) {
  let inside = 0;
  let shine = false;
  for (const b of blots) {
    const dx = x - b.x;
    const dy = y - b.y;
    const d = Math.hypot(dx, dy);
    if (d > b.r * grow * 1.6) continue;
    const e = edge(b, Math.atan2(dy, dx)) * grow;
    if (d >= e) continue;
    inside = Math.max(inside, e - d);
    // A short curved glint near the upper left edge of the big ones, like on something wet.
    const k = d / e;
    const a = Math.atan2(dy, dx);
    if (b.r > 2.5 && k > 0.62 && k < 0.8 && a > -2.75 && a < -1.75) shine = true;
  }
  return { inside, shine };
}

/** How many times bigger the blots must be to reach this cell. */
function growToReach(blots: Blot[], x: number, y: number) {
  let best = Infinity;
  for (const b of blots) {
    const [dx, dy] = [x - b.x, y - b.y];
    const d = Math.hypot(dx, dy);
    if (d < best * b.r * 1.6) best = Math.min(best, d / edge(b, Math.atan2(dy, dx)));
  }
  return best;
}

/** `floor`: the ink stops above this row, per column. */
function rasterize(blots: Blot[], cols: number, rows: number, grow: number, seed: number, floor?: (c: number) => number): Splat {
  const chars = new Array<string>(cols * rows).fill(' ');
  const shine = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const at = inkAt(blots, (c + 0.5) / ASPECT, r + 0.5, grow);
      const inside = floor ? Math.min(at.inside, floor(c) - r - 0.5) : at.inside;
      if (inside <= 0) continue;
      const i = r * cols + c;
      const grain = Math.imul(Math.imul(c + 1, 73856093) ^ Math.imul(r + 1, 19349663) ^ seed, 2654435761) >>> 24;
      const rim = inside < RIM_ROWS;
      chars[i] = rim ? RIM[Math.floor((inside / RIM_ROWS) * RIM.length)] : BODY[grain % BODY.length];
      shine[i] = rim || at.shine ? 1 : 0;
    }
  const rnd = randomOf(seed + 99);
  const lag = new Float32Array(cols);
  let v = rnd();
  for (let c = 0; c < cols; c++) {
    if (c % 2 === 0) v = Math.min(1, Math.max(0, v + (rnd() - 0.5) * 0.7));
    lag[c] = v;
  }
  return { cols, rows, chars, shine, lag, seed };
}

/** Blots over the whole sky, sized so that 63 to 71% of it is covered. `grow` below 1: still bursting open. */
export function splatMaker(seed: number): (grow: number) => Splat {
  const rnd = randomOf(seed);
  const W = SKY.cols / ASPECT;
  const blots: Blot[] = [];
  // One big blot over the middle, where the words come from, the others around it.
  blots.push(blot(W / 2 + (rnd() - 0.5) * 8, 12 + rnd() * 6, 8.5 + rnd() * 1.5, rnd));
  for (const [cx, cy] of [[0.1, 0.25], [0.13, 0.8], [0.32, 0.2], [0.3, 0.85], [0.69, 0.18], [0.7, 0.82], [0.9, 0.28], [0.88, 0.8]])
    blots.push(blot((cx + (rnd() - 0.5) * 0.09) * W, (cy + (rnd() - 0.5) * 0.2) * SKY.rows, 4.5 + rnd() * 3.5, rnd));
  for (let i = 0; i < 16; i++) blots.push(blot(rnd() * W, rnd() * SKY.rows, 0.7 + rnd() * 1.1, rnd));
  const want = 0.63 + rnd() * 0.08;
  // The lower edge is ragged, not a ruler's line along the Cockpit.
  const [p, q] = [rnd() * 6.283, rnd() * 6.283];
  const floor = (c: number) => SKY.rows - 1.6 + 1.3 * Math.sin(c * 0.21 + p) + 0.9 * Math.sin(c * 0.53 + q);
  // How much the blots must grow to reach each cell: the size that covers `want` of them follows directly.
  const reach: number[] = [];
  for (let r = 0; r < SKY.rows; r++)
    for (let c = 0; c < SKY.cols; c++) if (floor(c) - r - 0.5 > 0) reach.push(growToReach(blots, (c + 0.5) / ASPECT, r + 0.5));
  const size = reach.sort((m, n) => m - n)[Math.floor(want * SKY.cols * SKY.rows)];
  return (grow) => rasterize(blots, SKY.cols, SKY.rows, size * grow, seed, floor);
}

/** One lumpy blob of `radius` rows in the middle of a box of cells (in flight, and on the Enemy ship). */
export function makeBlob(seed: number, radius: number, { wide = 1, drops = 0 } = {}): Splat {
  const rnd = randomOf(seed);
  const rows = Math.ceil(radius * 3) | 1;
  const cols = Math.ceil(radius * 3 * ASPECT * wide) | 1;
  const [x, y] = [cols / ASPECT / 2, rows / 2];
  const blots = [blot(x, y, radius, rnd)];
  if (wide > 1) for (const s of [-1, 1]) blots.push(blot(x + s * radius * wide * 0.72, y + (rnd() - 0.5) * radius * 0.6, radius * (0.55 + rnd() * 0.2), rnd));
  for (let i = 0; i < drops; i++) {
    const a = rnd() * 6.283;
    blots.push(blot(x + Math.cos(a) * radius * 1.3 * wide, y + Math.sin(a) * radius * 1.25, 0.6 + rnd() * 0.5, rnd));
  }
  return rasterize(blots, cols, rows, 1, seed);
}

/** `melt` 0 to 1: every column runs down on its own until nothing is left. */
export function meltedRows(s: Splat, melt: number): InkRow[] {
  if (melt >= 1) return [];
  const drop = Array.from(s.lag, (l) => Math.floor(Math.max(0, melt * 1.45 - l * 0.45) ** 1.6 * (s.rows + 2)));
  return inkRows(s, (r, c) => (r < drop[c] ? -1 : (r - drop[c]) * s.cols + c));
}

/**
 * How my sky clears, `part` 0 to 1: the ink tears open down the middle and slides off to both sides, running down as it
 * goes. The words come down the middle, so they show long before the ink is gone.
 */
export function partedRows(s: Splat, part: number): InkRow[] {
  if (part >= 1) return [];
  const mid = s.cols / 2;
  const drop = Array.from(s.lag, (l) => Math.floor(Math.max(0, part * 1.3 - 0.35 - l * 0.3) ** 1.8 * (s.rows + 2)));
  // Each row slides at its own pace, so the edge of the tear is ragged and wet, not a curtain.
  const slide = Array.from({ length: s.rows }, (_, r) => part ** 0.85 * (mid + 8) * (0.86 + 0.14 * Math.sin(r * 0.9 + s.seed) + 0.1 * Math.sin(r * 2.3 + s.seed * 0.7)) + part * 4);
  const from = (r: number, c: number) => {
    const side = c < mid ? -1 : 1;
    const out = Math.abs(c + 0.5 - mid) - (part > 0 ? slide[r] : 0);
    if (out < 0) return -1;
    const col = Math.floor(mid + side * out);
    const row = r - drop[Math.min(s.cols - 1, Math.max(0, col))];
    return row < 0 || col < 0 || col >= s.cols ? -1 : row * s.cols + col;
  };
  return inkRows(s, from, (r, c) => part > 0 && Math.abs(c + 0.5 - mid) - slide[r] < 2);
}

/** The rows as strings: `from` says which cell of the splat shows at (r, c), -1 for none; `wet`: the torn edge, it shines. */
function inkRows(s: Splat, from: (r: number, c: number) => number, wet: (r: number, c: number) => boolean = () => false): InkRow[] {
  const out: InkRow[] = [];
  for (let r = 0; r < s.rows; r++) {
    let dark = '';
    let shine = '';
    const spans: [number, number][] = [];
    for (let c = 0; c < s.cols; c++) {
      const i = from(r, c);
      const edge = i >= 0 && s.chars[i] !== ' ' && wet(r, c);
      const ch = i < 0 ? ' ' : edge ? '%*'[(r + c) % 2] : s.chars[i];
      const lit = ch !== ' ' && (edge || s.shine[i] === 1);
      dark += lit ? ' ' : ch;
      shine += lit ? ch : ' ';
      if (ch === ' ') continue;
      const last = spans.at(-1);
      if (last && last[0] + last[1] === c) last[1]++;
      else spans.push([c, 1]);
    }
    if (spans.length > 0) out.push({ row: r, spans, dark, shine });
  }
  return out;
}
