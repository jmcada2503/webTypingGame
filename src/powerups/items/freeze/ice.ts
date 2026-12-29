// FREEZE: the block of ASCII ice around a frozen word, drawn on the word's own canvas.
import { ASCII_STYLE } from '../../../render/asciiStyle';
import type { WordLook } from '../../../view/GameViewState';

type Decor = NonNullable<WordLook['decor']>;
const { fg, dim, bg, yellow } = ASCII_STYLE.palette;

/** A repeatable random number 0..1 for up to three integers. */
export function hash(a: number, b = 0, c = 0) {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
/** A number for each word, so every block of ice is different. */
export const seedOf = (id: string) => [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 9973, 7);

export interface IceLook {
  seed: number;
  /** Where the word stopped: far words are small, so their ice needs bigger characters (in letter heights). */
  flight: number;
  /** Seconds since the ice closed. */
  age: number;
  /** 0 = whole, 1 = about to fall apart. */
  crack: number;
  /** Its word wins a power-up: something golden is caught inside. */
  glow: boolean;
  t: number;
}

const MARGIN = { x: 0.4, y: 0.34 };
const charSize = (flight: number) => Math.max(0.36, 0.78 - 0.62 * flight);
/** Room around the letters, in letter heights. */
export const icePad = (flight: number) => {
  const s = charSize(flight);
  return { x: MARGIN.x + 1.5 * s, y: MARGIN.y + 1.25 * s };
};

/** `under`: what another power-up draws around the word; it stays, inside the ice. */
export function iceDecor(o: IceLook, under: Decor | null): Decor {
  const s = charSize(o.flight);
  const pad = icePad(o.flight);
  const flash = o.age < 0.13;
  const cracks = Math.ceil(o.crack * 6);
  const step = Math.floor(o.t * (o.crack > 0 ? 8 : 3)) % 24;
  return {
    key: `ice${s.toFixed(2)}|${flash}|${cracks}|${step}|${o.glow}|${under?.key}`,
    padX: Math.max(pad.x, under?.padX ?? 0),
    padY: Math.max(pad.y, under?.padY ?? 0),
    letter: under?.letter,
    draw(g, box) {
      const { em } = box;
      const size = em * s;
      const cw = size * 0.6;
      const x0 = box.x - MARGIN.x * em;
      const x1 = box.x + box.w + MARGIN.x * em;
      const y0 = box.y - MARGIN.y * em;
      const y1 = box.y + box.h + MARGIN.y * em;
      const deep = { x: cw * 1.3, y: size * 0.72 };
      const cols = Math.max(4, Math.round((x1 - x0) / cw));
      const rows = Math.max(2, Math.round((y1 - y0) / (size * 0.9)));
      const px = (c: number) => x0 + ((x1 - x0) * c) / cols;
      const py = (r: number) => y0 + ((y1 - y0) * r) / rows;
      g.font = `400 ${size}px "${ASCII_STYLE.font.family}"`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const put = (ch: string, x: number, y: number, color: string) => {
        g.fillStyle = color;
        g.fillText(ch, x, y);
      };
      // The block is solid: nothing behind it gets in the way of reading the word.
      g.fillStyle = bg;
      g.beginPath();
      [[x0, y0], [x0 + deep.x, y0 - deep.y], [x1 + deep.x, y0 - deep.y], [x1 + deep.x, y1 - deep.y], [x1, y1], [x0, y1]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.fill();
      // Top and right side: the block's thickness.
      const gone = (i: number) => cracks > 0 && hash(o.seed, i, 3) < o.crack * 0.35;
      for (let c = 0; c <= cols; c++) if (!gone(c)) put(flash ? '*' : hash(o.seed, c) < 0.25 ? '*' : '_', px(c) + deep.x, y0 - deep.y * 1.15, fg);
      for (let c = 0; c <= cols; c++) put('/', px(c) + deep.x * 0.5, y0 - deep.y * 0.45, c === cols || c === 0 ? fg : dim);
      for (let r = 0; r < rows; r++) put('/', x1 + deep.x * 0.5, py(r + 0.55) - deep.y * 0.3, dim);
      for (let r = 0; r < rows; r++) put('|', x1 + deep.x, py(r + 0.2) - deep.y * 0.45, fg);
      // Frost inside.
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const h = hash(o.seed, c, r + 10);
          if (h < 0.34) put(flash ? '*' : ".'+:"[Math.floor(h * 40) % 4], px(c + 0.5), py(r + 0.5), flash ? fg : dim);
        }
      // On a small word a crack next to a letter reads as a letter: there they stay above and below it.
      const small = o.flight < 0.45;
      const split = (ch: string, x: number, y: number) => {
        const beside = y > box.y + em * 0.1 && y < box.y + em * 0.95 && x > box.x - cw * 1.2 && x < box.x + box.w + cw * 1.2;
        if (!(small && beside)) put(ch, x, y, fg);
      };
      // Cracks run down from the top, one more every moment.
      for (let k = 0; k < cracks; k++) {
        let c = Math.floor(((k * 0.37 + hash(o.seed, k, 5) * 0.2) % 1) * cols);
        for (let r = 0; r < rows; r++) {
          const right = hash(o.seed, k, r + 20) < 0.5;
          split(right ? '\\' : '/', px(c + 0.5), py(r + 0.5));
          split(right ? '_' : "'", px(c + (right ? 1.4 : -0.4)), py(r + 0.5));
          c += right ? 1 : -1;
        }
      }
      // The front edges, hard and white; icicles hang below.
      for (let c = 0; c <= cols; c++) {
        if (!gone(c + 50)) put(flash ? '#' : '=', px(c), y0, fg);
        if (!gone(c + 90)) put(flash ? '#' : '=', px(c), y1, fg);
        const h = hash(o.seed, c, 77);
        if (h < 0.55 && c > 0 && c < cols) put(h < 0.2 ? 'V' : h < 0.4 ? 'v' : "'", px(c), y1 + size * (h < 0.4 ? 0.62 : 0.72), h < 0.3 ? fg : dim);
      }
      for (let r = 1; r < rows; r++) for (const x of [x0, x1]) put(flash ? '#' : '|', x, py(r), fg);
      for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) put('#', x, y, fg);
      // A glint that jumps from corner to corner.
      if (step % 6 < 2) put('+', step % 12 < 6 ? x0 : x1 + deep.x, y0 - deep.y * 0.5, fg);
      if (o.glow) for (let i = 0; i < 6; i++) put('*+.'[(step + i) % 3], px(((i + 0.5) / 6) * cols), i % 2 ? y1 - size * 0.45 : y0 + size * 0.45, yellow);
      under?.draw(g, box);
    },
  };
}
