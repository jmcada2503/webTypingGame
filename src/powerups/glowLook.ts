import { ASCII_STYLE } from '../render/asciiStyle';
import type { WordLook } from '../view/GameViewState';

/** Animation steps per second of the sparks (each one repaints the word), and how many before they repeat. */
const STEPS = 8;
const LOOP = 24;
const SPARKS = 7;

/** A glowing word (typing it wins a power-up): yellow, breathing, with sparks twinkling around it. `t` in seconds. */
export function glowLook(t: number): Partial<WordLook> {
  const step = Math.floor(t * STEPS) % LOOP;
  return {
    color: 'yellow',
    scale: 1.12 + 0.06 * Math.sin(t * 7),
    decor: {
      key: `glow${step}`,
      padX: 0.9,
      padY: 0.5,
      draw(g, { x, y, w, h, em }) {
        g.font = `400 ${em * 0.55}px "${ASCII_STYLE.font.family}"`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (let i = 0; i < SPARKS; i++) {
          const a = ((i + step / 3.4) / SPARKS) * Math.PI * 2;
          g.fillStyle = (step + i) % 3 === 0 ? '#ffffff' : ASCII_STYLE.palette.yellow;
          g.fillText('*+.'[(step + i) % 3], x + w / 2 + Math.cos(a) * (w / 2 + em * 0.45), y + h / 2 + Math.sin(a) * h * 0.72);
        }
      },
    },
  };
}
