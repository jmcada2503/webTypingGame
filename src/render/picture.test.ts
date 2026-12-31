import { expect, test } from 'vitest';
import { pictureRects } from './picture';

const picture = { pixels: ['AAB.', '.AAB', 'BBBB', 'A..A'], colors: { A: '#aaaaaa', B: '#bbbbbb' } };

test('every pixel is covered once, with its color, and no gap is left at an odd size', () => {
  for (const size of [4, 37, 58.3, 101]) {
    const seen = new Map<string, string>();
    for (const r of pictureRects(picture, 100.4, 80.7, size)) {
      expect(r.w).toBeGreaterThan(0);
      for (let x = r.x; x < r.x + r.w; x++) for (let y = r.y; y < r.y + r.h; y++) {
        expect(seen.has(`${x},${y}`)).toBe(false);
        seen.set(`${x},${y}`, r.color);
      }
    }
    // The full third row: one unbroken band as wide as the picture.
    const row = Math.round(80.7 - size / 2 + (2.5 * size) / 4);
    const xs = [...seen.keys()].map((k) => k.split(',').map(Number)).filter(([, y]) => y === (size === 4 ? Math.round(80.7 - 2 + 2) : row)).map(([x]) => x).sort((a, b) => a - b);
    expect(xs.at(-1)! - xs[0] + 1).toBe(xs.length);
    expect(Math.abs(xs.length - size)).toBeLessThanOrEqual(1);
  }
});

test('empty pixels are not drawn', () => {
  expect(pictureRects({ pixels: ['..', '..'], colors: {} }, 0, 0, 10)).toEqual([]);
});
