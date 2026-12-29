// The Shell's shape: a ring of glyphs around the word, shaded like the game's 3D things and cut in plates.

export interface ShellShape {
  /** Outer half width and half height, and the hole's (0 = no hole). Any unit, y down, center at (0, 0). */
  A: number;
  B: number;
  a: number;
  b: number;
  /** Size of one glyph cell. */
  cw: number;
  ch: number;
  /** An even number of rows: the center falls between two. */
  evenRows?: boolean;
}
export interface ShellCell {
  x: number;
  y: number;
  glyph: string;
  /** Between two plates. */
  seam: boolean;
  plate: number;
}

const PLATES = 10;
/** Never emptier than ':' so the outline stays closed on the dark side. */
const RAMP = ':;=!*#$@';
const LIGHT = normalize([-0.45, -0.65, 0.62]);
/** Roundness: 2 = ellipse, higher = squarer. */
const POWER = 2.7;
/** The hole is nearly a box, so it never cuts the first and last letters. */
const HOLE_POWER = 8;

const radius = (x: number, y: number, a: number, b: number, power = POWER) => (Math.abs(x / a) ** power + Math.abs(y / b) ** power) ** (1 / power);

function plateAt(s: Pick<ShellShape, 'A' | 'B'>, x: number, y: number) {
  const turn = (Math.atan2(y / s.B, x / s.A) / (Math.PI * 2) + 1 + 0.5 / PLATES) % 1;
  return Math.floor(turn * PLATES) % PLATES;
}

/** Which way a plate flies when the shell breaks (its middle), -1..1 on each axis. */
export function plateMiddle(plate: number) {
  const turn = (plate / PLATES) * Math.PI * 2;
  return { x: Math.cos(turn), y: Math.sin(turn) };
}

export function shellCells(s: ShellShape): ShellCell[] {
  const cells: ShellCell[] = [];
  const nx = Math.floor(s.A / s.cw);
  const half = s.evenRows ? 0.5 : 0;
  const ny = Math.floor(s.B / s.ch - half) + half;
  for (let j = -ny; j <= ny; j++) {
    for (let i = -nx; i <= nx; i++) {
      const [x, y] = [i * s.cw, j * s.ch];
      const r = radius(x, y, s.A, s.B);
      if (r > 1 || (s.a > 0 && s.b > 0 && radius(x, y, s.a, s.b, HOLE_POWER) < 1)) continue;
      const plate = plateAt(s, x, y);
      const seam = plateAt(s, x + s.cw, y) !== plate;
      const n = normalize([x / s.A, y / s.B, Math.sqrt(Math.max(0, 1 - r * r)) + 0.15]);
      const light = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const slant = Math.abs(x / s.A) < 0.15 ? '|' : x * y > 0 ? '\\' : '/';
      cells.push({ x, y, glyph: seam ? slant : RAMP[Math.min(RAMP.length - 1, Math.floor((0.12 + light * 0.95) * RAMP.length))], seam, plate });
    }
  }
  return cells;
}

function normalize(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
