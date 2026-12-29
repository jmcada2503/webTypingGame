// The look of the Giant word itself: red letters on a cracked, burning rock.
import { ASCII_STYLE } from '../../../render/asciiStyle';
import type { WordLook } from '../../../view/GameViewState';
import type { Arena, Side } from '../../Arena';
import type { Bullet } from '../../types';
import { fallOf, giantPlace, type Place } from './path';
import { isGiant, laneOf } from './rules';

const { palette, font } = ASCII_STYLE;
/** Animation steps per second of the embers (each one repaints the word), and how many before they repeat. */
const STEPS = 7;
export const EMBER_LOOP = 28;
const PAD = { x: 1.1, y: 1 };
/** Size of the rock's characters, in letter heights. */
const CELL = 0.27;

/** The same "random" number for the same cell every time. */
export const noise = (x: number, y: number, seed = 0) => Math.abs(Math.sin(x * 12.9898 + y * 78.233 + seed * 3.17) * 43758.5453) % 1;

/** Place and size right now, with the shake. A stopped word (Freeze) hangs dead still. */
export function giantAt(b: Bullet, me: Side, arena: Arena, t: number): Place {
  const at = giantPlace([...b.word].length, b.flight, laneOf(b));
  if (arena.rate(me, b) === 0) return at;
  const shake = 0.05 + 0.3 * fallOf(b.flight);
  return { ...at, col: at.col + Math.sin(t * 37) * shake * 1.6, row: at.row + Math.sin(t * 29 + 1) * shake };
}

export function giantLook(b: Bullet, me: Side, arena: Arena, t: number): Partial<WordLook> | null {
  if (!isGiant(b)) return null;
  const look: Partial<WordLook> = { at: giantAt(b, me, arena, t), rotation: 0, behind: true };
  if (arena.rate(me, b) === 0) return look; // Freeze gives it its own color
  const step = Math.floor(t * STEPS) % EMBER_LOOP;
  return { ...look, rotation: 0.012 * Math.sin(t * 2.1), color: 'red', decor: rock(step, fallOf(b.flight) > 0.15) };
}

/** Cracked rock behind the letters with embers rising from it; falling, it burns all over. */
export function rock(step: number, burning: boolean): NonNullable<WordLook['decor']> {
  return {
    key: `giant${step}${burning}`,
    padX: PAD.x,
    padY: PAD.y,
    draw(g, { x, y, w, h, em }) {
      const cw = em * CELL * 0.62;
      const ch = em * CELL;
      g.font = `400 ${ch}px "${font.family}"`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const [cx, cy] = [x + w / 2, y + h / 2];
      const [halfW, halfH] = [w / 2 + em * 0.55, h / 2 + em * 0.34];
      const cols = Math.ceil((w / 2 + em * PAD.x) / cw);
      const rows = Math.ceil((h / 2 + em * PAD.y) / ch);
      for (let r = -rows; r <= rows; r++)
        for (let c = -cols; c <= cols; c++) {
          const n = noise(c, r);
          // A flat, lumpy stone: straight along the word, ragged at the edges.
          const d = Math.max(Math.abs((c * cw) / halfW) ** 6 + Math.abs((r * ch) / halfH) ** 4, 0) + (n - 0.5) * 0.55;
          if (d < 1) {
            const crack = Math.abs(((c + 200 + 3 * Math.sin(r * 1.7)) % 13) - 6) < 0.9;
            const hot = crack && (burning || noise(c, r, step >> 1) > 0.35);
            const edge = d > 0.5;
            g.fillStyle = hot ? (noise(c, r, step) > 0.6 ? palette.yellow : palette.red) : edge ? palette.fg : palette.dim;
            g.fillText(crack ? '/\\|'[Math.floor(n * 3)] : edge ? '@#%'[Math.floor(noise(c, r, 2) * 3)] : n > 0.5 ? '%' : '=', cx + c * cw, cy + r * ch);
            continue;
          }
          // Embers: they climb one cell per step and thin out.
          if (r * ch > halfH * 0.6) continue;
          const high = (-r * ch - halfH) / (em * (PAD.y - 0.12));
          const chance = (burning ? 0.42 : 0.2) * (1 - Math.max(0, high));
          if (Math.abs(c * cw) > halfW + em * 0.2 || noise(c, (r + step) % EMBER_LOOP, 5) > chance) continue;
          g.fillStyle = noise(c, r + step, 9) > 0.55 ? palette.yellow : palette.red;
          g.fillText(high > 0.6 ? '.' : high > 0.25 ? '+' : '*', cx + c * cw, cy + r * ch);
        }
    },
  };
}
