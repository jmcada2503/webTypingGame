/** A small pixel drawing: one string per row, one letter per pixel, '.' = empty. */
export interface Picture {
  readonly pixels: readonly string[];
  /** The color of each letter, as CSS. */
  readonly colors: Readonly<Record<string, string>>;
}

/** A run of equal pixels in one row, in whole device pixels. */
export interface PictureRect { x: number; y: number; w: number; h: number; color: string }

/**
 * What to fill to draw `picture` centered on (cx, cy) and `size` high, in device px. Every edge is rounded the same way for
 * the pixels at both of its sides, so there are no seams between them at any size.
 */
export function pictureRects(picture: Picture, cx: number, cy: number, size: number): PictureRect[] {
  const rows = picture.pixels.length;
  const cols = picture.pixels[0].length;
  const px = size / rows;
  const at = (from: number, i: number) => Math.round(from + i * px);
  const [left, top] = [cx - (cols * px) / 2, cy - size / 2];
  const out: PictureRect[] = [];
  picture.pixels.forEach((line, r) => {
    for (let c = 0; c < cols; ) {
      let end = c + 1;
      while (end < cols && line[end] === line[c]) end++;
      if (line[c] !== '.') out.push({ x: at(left, c), y: at(top, r), w: at(left, end) - at(left, c), h: at(top, r + 1) - at(top, r), color: picture.colors[line[c]] });
      c = end;
    }
  });
  return out;
}

export function paintPicture(g: CanvasRenderingContext2D, picture: Picture, cx: number, cy: number, size: number, alpha = 1) {
  g.globalAlpha = alpha;
  for (const r of pictureRects(picture, cx, cy, size)) {
    g.fillStyle = r.color;
    g.fillRect(r.x, r.y, r.w, r.h);
  }
  g.globalAlpha = 1;
}
