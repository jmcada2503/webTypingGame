// The look of the word in its Shell flying at me, on the word's own canvas.
import { ASCII_STYLE } from '../../../render/asciiStyle';
import { matchPrefix } from '../../../utils/matchPrefix';
import type { WordLook } from '../../../view/GameViewState';
import type { Arena, Side } from '../../Arena';
import type { Bullet } from '../../types';
import { crackOf, isArmored } from './rules';
import { plateMiddle, shellCells, type ShellCell, type ShellShape } from './shape';

const { palette, font } = ASCII_STYLE;
type Draw = NonNullable<WordLook['decor']>['draw'];

/** How long the plates fly, and how long "AGAIN!" stays (s). Nothing is left after that. */
const CRACK_SECONDS = 0.55;
export const AGAIN_SECONDS = 1;

/** In letter heights (em). The hole leaves room for the bar under the next word. */
const RIM = { out: 1.15, in: 0.3, B: 1.4, b: 0.82 };
const GLYPH = 0.36;
const CELL = { cw: GLYPH * 0.6, ch: GLYPH * 0.88 };
/** A plate over letters already typed comes loose: it moves out this much. */
const LOOSE = 0.13;
const FLIGHT = { vx: 3.6, vy: 1.7, up: 1.3, gravity: 8, spin: 5 };
/** The white shine that runs over the shell. */
const SHINE = { steps: 20, perSecond: 10 };

/** The first row of the Typed word's frame, and of the Attack word (when it is loaded, with its "TYPE IT TO FIRE!"). */
export const TYPED_ROW = 38;
export const ATTACK_ROW = 35;
/** Letter heights between the middle of a word and a row. Its row and size grow evenly with Flight (see `flightPath.ts`). */
export const roomAbove = (row: number, flight: number) => (row - (9.95 + 20.8 * flight)) / (0.58 + 3.54 * flight);
/**
 * "AGAIN!" goes under the word, or over it near the Cockpit. A nearer word less than `close` Flight ahead would hide it
 * there: then it goes over the word too, unless there is another one right behind.
 */
const AGAIN = { below: 1.2, above: -1.05, nearFrom: 0.7, close: 0.2 };

export const shapeFor = (w: number): ShellShape => ({ A: w / 2 + RIM.out, B: RIM.B, a: w / 2 + RIM.in, b: RIM.b, ...CELL });

export function shellLook(b: Bullet, me: Side, arena: Arena, t: number): Partial<WordLook> | null {
  if (isArmored(b)) {
    const typed = isTarget(b, me) ? matchPrefix(me.typed, b.word) : 0;
    const shine = Math.floor(t * SHINE.perSecond) % SHINE.steps;
    return { decor: { key: `shell-on-${typed}-${shine}`, padX: 1.3, padY: 1.15, draw: drawArmored(typed, shine) } };
  }
  const crack = crackOf(b, arena);
  if (!crack || crack.age >= AGAIN_SECONDS) return null;
  const { age } = crack;
  const close = (sign: number) => me.bullets.some((x) => x !== b && (x.flight - b.flight) * sign > 0 && (x.flight - b.flight) * sign < AGAIN.close);
  const over = crack.flight >= AGAIN.nearFrom || (close(1) && !close(-1));
  const frame = Math.floor(age * 30);
  const jolt = age < 0.25 ? Math.sin(age * 75) * 0.16 * (1 - age / 0.25) : 0;
  return { dx: jolt, decor: { key: `shell-crack-${frame}-${over}`, padX: 2.2, padY: 2, draw: drawCracked(age, roomAbove(ATTACK_ROW, b.flight), over) } };
}

/** The word a submit would hit: the nearest that the Typed word starts (the same choice as `Arena.submit`). */
function isTarget(b: Bullet, me: Side) {
  const len = [...me.typed].length;
  if (len === 0) return false;
  return me.bullets.filter((x) => matchPrefix(me.typed, x.word) === len).sort((x, y) => y.flight - x.flight)[0] === b;
}

function drawArmored(typed: number, shine: number): Draw {
  return (g, { x, y, w, h, em }) => {
    const shape = shapeFor(w / em);
    const typedTo = -w / em / 2 + typed * (w / em / Math.max(1, Math.round(w / em / 0.6)));
    g.translate(x + w / 2, y + h / 2);
    // Black inside, so the letters read clearly.
    g.fillStyle = palette.bg;
    g.beginPath();
    g.ellipse(0, 0, (shape.a + 0.12) * em, (shape.b + 0.1) * em, 0, 0, Math.PI * 2);
    g.rect((-w / 2) - 0.1 * em, -shape.b * em, w + 0.2 * em, 2 * shape.b * em);
    g.fill();
    const at = (shine / SHINE.steps) * 2 * (2 * shape.A + 3) - shape.A - 1.5; // the second half is a rest
    glyphs(g, em, GLYPH);
    for (const c of shellCells(shape)) {
      const mid = plateMiddle(c.plate);
      const loose = typed > 0 && mid.x * shape.A < typedTo;
      const lit = Math.abs(c.x + c.y * 0.6 - at) < 0.28;
      const move = loose ? LOOSE : 0;
      put(g, em, c, c.x + mid.x * move, c.y + mid.y * move, lit || (loose && c.seam) ? palette.fg : color(c));
    }
    label(g, em, 'x2', 0, -(RIM.B + RIM.b) / 2 - 0.02, 0.62, palette.fg);
  };
}

/** `room`: letter heights free below the middle of the word; the plates stop there. `over`: where "AGAIN!" goes. */
function drawCracked(age: number, room: number, over: boolean): Draw {
  return (g, { x, y, w, h, em }) => {
    const shape = shapeFor(w / em);
    g.translate(x + w / 2, y + h / 2);
    g.beginPath();
    g.rect(-w - 9 * em, -9 * em, 2 * w + 18 * em, (9 + room) * em);
    g.clip();
    const k = age / CRACK_SECONDS;
    if (k < 1) {
      const plates = new Map<number, ShellCell[]>();
      for (const c of shellCells(shape)) plates.set(c.plate, [...(plates.get(c.plate) ?? []), c]);
      for (const [plate, cells] of plates) {
        const mid = plateMiddle(plate);
        const cx = cells.reduce((n, c) => n + c.x, 0) / cells.length;
        const cy = cells.reduce((n, c) => n + c.y, 0) / cells.length;
        g.save();
        g.translate((cx + (LOOSE + FLIGHT.vx * age) * mid.x) * em, (cy + LOOSE * mid.y + (FLIGHT.vy * mid.y - FLIGHT.up) * age + (FLIGHT.gravity * age * age) / 2) * em);
        g.rotate((mid.x >= 0 ? 1 : -1) * FLIGHT.spin * age * (0.6 + (plate % 3) * 0.3));
        glyphs(g, em, GLYPH);
        cells.forEach((c, i) => {
          if (k > 0.6 && (i * 7 + plate) % 10 < (k - 0.6) * 25) return; // it crumbles
          const shown = k > 0.85 ? { ...c, glyph: '.' } : k > 0.7 ? { ...c, glyph: '*' } : c;
          put(g, em, shown, c.x - cx, c.y - cy, k < 0.15 ? palette.fg : color(c));
        });
        g.restore();
      }
    }
    const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (age - 0.12) * 1.5);
    label(g, em, 'AGAIN!', 0, over ? AGAIN.above : AGAIN.below, 0.8 * pop, Math.floor(age * 10) % 2 === 0 ? palette.yellow : palette.fg);
  };
}

const color = (c: ShellCell) => (c.seam ? palette.dim : palette.green);

function glyphs(g: CanvasRenderingContext2D, em: number, size: number) {
  g.font = `400 ${em * size}px "${font.family}"`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
}

function put(g: CanvasRenderingContext2D, em: number, c: ShellCell, x: number, y: number, fill: string) {
  g.fillStyle = fill;
  g.fillText(c.glyph, x * em, y * em);
  // Bolder: thin green glyphs get lost beside the white letters.
  g.strokeStyle = fill;
  g.lineWidth = em * 0.022;
  g.strokeText(c.glyph, x * em, y * em);
}

/** Outlined like the word itself. */
function label(g: CanvasRenderingContext2D, em: number, s: string, x: number, y: number, size: number, fill: string) {
  glyphs(g, em, size);
  g.lineJoin = 'round';
  g.lineWidth = em * 0.26;
  g.strokeStyle = palette.bg;
  g.strokeText(s, x * em, y * em);
  g.fillStyle = fill;
  g.fillText(s, x * em, y * em);
}
