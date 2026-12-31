import { describe, expect, test } from 'vitest';
import type { OpenWait } from '../flow/types';
import type { TextGrid } from '../render/AsciiRenderer';
import { practiceOverlay } from './practiceOverlay';

/** Everything written `t` seconds into the run. */
const drawn = (wait: OpenWait | null, t = 1) => {
  const out: { col: number; row: number; s: string; scale: number }[] = [];
  const write = (col: number, row: number, s: string) => void out.push({ col, row, s, scale: 1 });
  const writeScaled = (col: number, row: number, s: string, scale: number) => void out.push({ col, row, s, scale });
  const grid: TextGrid = { cols: 128, rows: 45, write, writeScaled, fill() {}, clear() {}, picture() {} };
  practiceOverlay(grid, t, wait);
  return out;
};
const text = (...args: Parameters<typeof drawn>) => drawn(...args).map((w) => w.s).join('|');

describe('the notes over a Practice run', () => {
  test('without a search there is only how to leave', () => {
    expect(text(null)).toBe('[ESC] LEAVE PRACTICE');
  });

  test('with a search open they say so, by kind', () => {
    expect(text({ kind: 'public' })).toContain('SEARCHING FOR AN OPPONENT.');
    expect(text({ kind: 'private' })).toContain('WAITING FOR YOUR FRIEND.');
  });

  test('the search is in the left corner and the way out in the right one, whatever else is shown', () => {
    const [search, leave] = ['SEARCHING', '[ESC]'].map((s) => drawn({ kind: 'public' }).find((w) => w.s.startsWith(s))!);
    expect(search.col).toBeLessThan(12);
    expect(search.col + search.s.length * search.scale).toBeLessThan(50);
    expect(leave.col + leave.s.length * leave.scale).toBeGreaterThan(116);
    expect(drawn(null)[0].col).toBe(leave.col);
    expect(search.row).toBe(leave.row);
  });

  test('the dots move and the words stay where they are', () => {
    const at = [0, 0.5, 1].map((t) => drawn({ kind: 'public' }, t).find((w) => w.s.startsWith('SEARCHING'))!);
    expect(new Set(at.map((w) => w.s.trimEnd())).size).toBe(3);
    expect(new Set(at.map((w) => w.col)).size).toBe(1);
  });

  test('they stay above the power-up banners (row 4) and away from the rounded corners', () => {
    for (const wait of [null, { kind: 'public' }, { kind: 'private' }] as const) {
      for (const w of drawn(wait)) {
        expect(w.row).toBeGreaterThanOrEqual(1);
        expect(w.row + w.scale).toBeLessThan(4);
        expect(w.col).toBeGreaterThanOrEqual(8);
        expect(w.col + w.s.length * w.scale).toBeLessThanOrEqual(120);
      }
    }
  });
});
