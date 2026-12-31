import { FakeBackend } from '../flow/FakeNetwork';
import { ScreenFlow } from '../flow/ScreenFlow';
import type { MatchKind, PracticeKind } from '../flow/types';
import type { PaletteColor, TextGrid } from '../render/AsciiRenderer';
import { COLS, ROWS } from './draw';
import type { Screen } from './Screen';

/** Helpers for the screen tests: a grid that keeps what was drawn as text, and flows brought to a given screen. */

/** Drawn over on purpose: frame lines and the victory sparks. */
const BACKGROUND = ' +-|.*';

/**
 * A text grid that can be read back. Scaled text is written once, at normal size, from its own left edge, and the
 * area it really covers is kept. `problems` lists text that falls outside the grid or on top of other text.
 */
export class GridText implements TextGrid {
  readonly cols = COLS;
  readonly rows = ROWS;
  readonly problems: string[] = [];
  private cells: string[][] = [];
  private colors: (PaletteColor | undefined)[][] = [];
  private scaled: { text: string; col: number; row: number; w: number; h: number }[] = [];

  constructor() {
    this.clear();
  }

  clear() {
    this.cells = Array.from({ length: ROWS }, () => Array<string>(COLS).fill(' '));
    this.colors = Array.from({ length: ROWS }, () => Array<PaletteColor | undefined>(COLS).fill(undefined));
    this.scaled = [];
  }

  write(col: number, row: number, text: string, color?: PaletteColor) {
    const chars = [...text];
    if (col < 0 || row < 0 || row >= ROWS || col + chars.length > COLS) this.problems.push(`outside the grid: "${text}" at ${col},${row}`);
    let hit = false;
    chars.forEach((c, i) => {
      const old = this.cells[row]?.[col + i];
      if (old === undefined) return;
      hit ||= c !== ' ' && c !== old && !BACKGROUND.includes(old) && !BACKGROUND.includes(c);
      this.cells[row][col + i] = c;
      this.colors[row][col + i] = color;
    });
    if (hit) this.problems.push(`over other text: "${text}" at ${col},${row}`);
  }

  writeScaled(col: number, row: number, text: string, scale: number) {
    const w = [...text].length * scale;
    if (col < 0 || row < 0 || col + w > COLS || row + scale > ROWS) this.problems.push(`outside the grid: "${text}" at ${col},${row}`);
    this.scaled.push({ text, col, row, w, h: scale });
  }

  picture() {}

  fill(col: number, row: number, width: number, height: number, char = ' ') {
    for (let r = Math.max(0, Math.round(row)); r < Math.min(ROWS, row + height); r++) for (let c = Math.max(0, Math.round(col)); c < Math.min(COLS, col + width); c++) this.cells[r][c] = char;
  }

  /** The normal-size text, one line per row. */
  lines() {
    return this.cells.map((r) => r.join('').trimEnd());
  }

  /** Everything drawn, scaled text included (shown as normal text where it starts). */
  dump() {
    const all = this.cells.map((r) => [...r]);
    for (const s of this.scaled) [...s.text].forEach((c, i) => c !== ' ' && (all[Math.round(s.row + s.h / 2 - 0.5)][Math.round(s.col + (s.w - s.text.length) / 2) + i] = c));
    return all.map((r) => r.join('').trimEnd()).join('\n');
  }

  has(text: string) {
    return this.lines().some((l) => l.includes(text)) || this.scaled.some((s) => s.text.includes(text));
  }

  /** The color of the first normal-size `text`. */
  colorOf(text: string) {
    for (const [r, line] of this.lines().entries()) if (line.includes(text)) return this.colors[r][line.indexOf(text)];
    return undefined;
  }

  /** Normal-size text inside the area of scaled text. */
  covered() {
    return this.scaled.filter((s) => {
      for (let r = Math.floor(s.row + 0.2); r < s.row + s.h - 0.2; r++) for (let c = Math.floor(s.col); c < s.col + s.w; c++) if (!BACKGROUND.includes(this.cells[r][c])) return true;
      return false;
    }).map((s) => s.text);
  }
}

/** One frame of `screen` for the flow's state. */
export function drawn(screen: Screen, flow: ScreenFlow, t = 0) {
  const grid = new GridText();
  screen.draw(grid, t, flow.state());
  return grid;
}

export const press = (screen: Screen, flow: ScreenFlow, ...keys: string[]) => keys.forEach((key) => screen.onKey?.({ key } as KeyboardEvent, flow.state()));

/** Let `seconds` pass on the flow, a frame at a time. */
export const pass = (flow: ScreenFlow, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.05) flow.update(0.05);
};

export const newFlow = (backend = new FakeBackend()) => new ScreenFlow(backend.connect());

/** A flow on the waiting screen, looking for an opponent. */
export function searching(kind: MatchKind, backend = new FakeBackend()) {
  const flow = newFlow(backend);
  flow.choose(kind);
  flow.confirm();
  return flow;
}

/** A flow on the result of a Practice run, started from the menu or from the waiting screen (`wait`). */
export function practised(kind: PracticeKind, result: 'won' | 'lost' | 'peace' = 'lost', wait: MatchKind | null = null) {
  const flow = wait ? searching(wait) : newFlow();
  flow.practise(kind);
  pass(flow, 2);
  flow.matchEnded(result);
  return flow;
}
