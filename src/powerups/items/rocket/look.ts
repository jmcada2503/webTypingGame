// The look of a rocket word flying at me, and the ASCII fire everything here is drawn with.
import type { PaletteColor, TextGrid } from '../../../render/AsciiRenderer';
import { ASCII_STYLE } from '../../../render/asciiStyle';
import type { WordLook } from '../../../view/GameViewState';
import type { Arena, Side } from '../../Arena';
import type { Bullet } from '../../types';

const { palette, font, referenceCell } = ASCII_STYLE;
export const CELL_ASPECT = referenceCell.height / referenceCell.width;
/** Steps of the flames per second. */
const FLICKER_HZ = 14;
const HEAT_GLYPHS = '.:*#@';

/** Steady noise 0..1 per cell and step. */
export const noise = (a: number, b: number, c = 0) => Math.abs(Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453) % 1;

/** Extra size while far away, where a normal word is too small to notice; close by it is nearly a normal word. */
const FAR = 1.5;
const NEAR = 1.15;
/** A word less than this much Flight behind a rocket is where its flames would be. */
const RIGHT_BEHIND = 0.25;

/** 1 = just fired, 0 = here. */
const farness = (b: Bullet) => (1 - Math.min(1, b.flight)) ** 2;

/** How much bigger than a normal word it is drawn. */
export const rocketScale = (b: Bullet) => NEAR + FAR * farness(b);

/** A number of its own for each word, so that two rockets don't shake together. */
const seedOf = (id: string) => [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 997, 7);

/** The flames are part of the word, so they cover the words behind it: low ones when there is a word right there. */
function flameHeight(b: Bullet, me: Side) {
  if (me.bullets.some((x) => x !== b && x.flight <= b.flight && b.flight - x.flight < RIGHT_BEHIND)) return 0.2;
  // Tall only while far: close by they would cover other words, and the fire behind it (`drawFire`) is big enough.
  return b.flight < 0.25 ? 1 : 0.55;
}

export function rocketLook(bullet: Bullet, me: Side, arena: Arena, t: number): Partial<WordLook> | null {
  if (bullet.power !== 'rocket') return null;
  const burning = arena.rate(me, bullet) > 0;
  const far = farness(bullet);
  const seed = seedOf(bullet.id);
  // It shakes in small steps, more while it is small.
  const step = burning ? Math.floor(t * 28) : 0;
  const jitter = (n: number) => (burning ? noise(step, seed, n) * 2 - 1 : 0);
  const amount = 0.055 + 0.12 * far;
  const height = flameHeight(bullet, me);
  const flame = burning ? Math.floor(t * FLICKER_HZ) % 1000 : -1;
  return {
    color: 'red',
    scale: rocketScale(bullet),
    dx: jitter(1) * amount,
    dy: jitter(2) * amount,
    rotation: jitter(3) * (0.025 + 0.04 * far),
    decor: { key: `rocket${flame}|${height}`, padX: 1, padY: 2.1, draw: (g, box) => drawFlames(g, box, flame + seed * 7, burning ? height : 0) },
  };
}

/** Flames out of the top of the word (it flies down at me) and a fin on each side. */
function drawFlames(g: CanvasRenderingContext2D, { x, y, w, h, em }: { x: number; y: number; w: number; h: number; em: number }, step: number, height: number) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = em * 0.6;
  g.font = `400 ${size}px "${font.family}"`;
  if (height > 0) {
    const cols = Math.max(3, Math.round(w / (size * 0.62)));
    for (let i = 0; i < cols; i++) {
      const middle = 1 - Math.abs((i + 0.5) / cols - 0.5) * 2;
      const tall = (1.4 + 2.2 * middle + 1.4 * noise(i, step)) * height;
      for (let j = 0; j < tall; j++) {
        const heat = 1 - j / tall;
        g.fillStyle = heat > 0.85 ? palette.fg : heat > 0.45 ? palette.yellow : palette.red;
        g.fillText('.^*#@'[Math.min(4, Math.floor(heat * 4 + noise(i, j, step)))], x + ((i + 0.5) / cols) * w, y - em * 0.2 - j * size * 0.68);
      }
    }
  }
  g.font = `400 ${em * 1.15}px "${font.family}"`;
  g.fillStyle = palette.fg;
  g.fillText('\\', x - em * 0.38, y + h * 0.5);
  g.fillText('/', x + w + em * 0.38, y + h * 0.5);
}

export interface Fire {
  /** Where it burns from, in grid cells, and which way it goes (any length). */
  col: number;
  row: number;
  toCol: number;
  toRow: number;
  /** Grid rows. */
  length: number;
  /** Half its width at the start and at the end, grid rows. */
  width: number;
  endWidth: number;
  /** 0..1 */
  heat?: number;
  /** Rows it may draw on. */
  rows?: [number, number];
}

/** A tongue of fire in grid cells: white and yellow where it starts, then red, then dim smoke. */
export function drawFire(text: TextGrid, f: Fire, t: number) {
  const dx = (f.toCol - f.col) / CELL_ASPECT;
  const dy = f.toRow - f.row;
  const n = Math.hypot(dx, dy);
  if (n < 0.01 || f.length <= 0) return;
  const [ux, uy] = [dx / n, dy / n];
  const reach = f.length + Math.max(f.width, f.endWidth);
  const [top, bottom] = f.rows ?? [0, text.rows - 1];
  const flow = Math.floor(t * 22);
  for (let r = Math.max(top, Math.floor(f.row - reach)); r <= Math.min(bottom, f.row + reach); r++) {
    for (let c = Math.max(0, Math.floor(f.col - reach * CELL_ASPECT)); c <= Math.min(text.cols - 1, f.col + reach * CELL_ASPECT); c++) {
      const px = (c + 0.5 - f.col) / CELL_ASPECT;
      const py = r + 0.5 - f.row;
      const along = (px * ux + py * uy) / f.length;
      if (along < 0 || along > 1) continue;
      const across = Math.abs(px * uy - py * ux) / (f.width + (f.endWidth - f.width) * along);
      if (across > 1) continue;
      // The noise moves along the fire, so it seems to stream.
      const grain = noise(c, r - Math.sign(uy || 1) * flow);
      const heat = (1 - along) * (1.15 - 0.6 * across) * (f.heat ?? 1) + (grain - 0.55) * 0.55;
      if (heat < 0.08) continue;
      const color: PaletteColor = heat > 0.85 ? 'fg' : heat > 0.48 ? 'yellow' : heat > 0.2 ? 'red' : 'dim';
      text.write(c, r, HEAT_GLYPHS[Math.min(HEAT_GLYPHS.length - 1, Math.floor(heat * HEAT_GLYPHS.length))], color);
    }
  }
}
