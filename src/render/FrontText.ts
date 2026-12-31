import * as THREE from 'three';
import type { PaletteColor } from './AsciiRenderer';
import { ASCII_STYLE, type ViewportFit } from './asciiStyle';
import { paintPicture, type Picture } from './picture';

type Op =
  | { k: 'text'; col: number; row: number; text: string; scale: number; color: PaletteColor; alpha: number; back: boolean }
  | { k: 'picture'; col: number; row: number; picture: Picture; height: number; alpha?: number }
  | { k: 'fill'; col: number; row: number; w: number; h: number; alpha: number };

/** An oval of the picture where no front text is drawn: centered sideways, `radiusRows` high and twice as wide. */
export interface FrontHole {
  row: number;
  radiusRows: number;
}

/**
 * Text and black rectangles drawn over everything, the flying words included (the screen filters come after it).
 * Same grid as TextGrid (128 x 45, fractional positions allowed). Cleared every frame: draw again each time.
 * It costs nothing until something is written: its canvas is only made then.
 */
export class FrontText {
  /** Kept clear of front text while set. */
  hole: FrontHole | null = null;
  private ops: Op[] = [];
  /** What the canvas shows now, to repaint it only when that changes. */
  private signature = '';
  private fit: ViewportFit | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private texture: THREE.CanvasTexture | null = null;
  private readonly material = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
  private readonly scene = new THREE.Scene();

  constructor(quad: THREE.PlaneGeometry) {
    this.scene.add(new THREE.Mesh(quad, this.material));
  }

  /**
   * Text at `scale` x the normal glyph; characters advance `scale` columns. `back`: a black cell behind each letter,
   * so nothing underneath shows through.
   */
  write(col: number, row: number, text: string, color: PaletteColor = 'fg', { scale = 1, alpha = 1, back = false } = {}) {
    this.ops.push({ k: 'text', col, row, text, scale, color, alpha, back });
  }

  /** The same, centered on `col`. */
  center(row: number, text: string, color: PaletteColor = 'fg', opts: { scale?: number; alpha?: number; back?: boolean; col?: number } = {}) {
    const { col = ASCII_STYLE.grid.cols / 2, ...rest } = opts;
    this.write(col - ([...text].length * (opts.scale ?? 1)) / 2, row, text, color, rest);
  }

  /** A pixel drawing centered on (col, row), `height` rows high. */
  picture(col: number, row: number, picture: Picture, height: number, alpha?: number) {
    this.ops.push({ k: 'picture', col, row, picture, height, alpha });
  }

  /** Cover a rectangle of cells with black (`alpha` 1 = nothing shows through). */
  fill(col: number, row: number, w: number, h: number, alpha = 1) {
    this.ops.push({ k: 'fill', col, row, w, h, alpha });
  }

  /** Forget what was written (the view does it at the start of every frame). */
  clear() {
    this.ops = [];
  }

  /** The renderer's: a new picture size. */
  resize(fit: ViewportFit) {
    this.fit = fit;
    this.dropCanvas();
  }

  /** The renderer's: paint what was written over the current render target. */
  render(gl: THREE.WebGLRenderer, ortho: THREE.Camera) {
    if (this.ops.length === 0 || !this.fit) return;
    this.paint(this.fit);
    gl.render(this.scene, ortho);
  }

  dispose() {
    this.dropCanvas();
    this.material.dispose();
  }

  private paint(fit: ViewportFit) {
    const signature = JSON.stringify([this.ops, this.hole]);
    if (this.canvas && signature === this.signature) return;
    this.signature = signature;
    const canvas = (this.canvas ??= this.makeCanvas(fit));
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // The grid sits at the bottom-left of the canvas (same as the composite shader).
    const top = canvas.height - ASCII_STYLE.grid.rows * fit.cellH;
    for (const op of this.ops) {
      if (op.k === 'picture') {
        paintPicture(g, op.picture, op.col * fit.cellW, top + op.row * fit.cellH, op.height * fit.cellH, op.alpha);
        continue;
      }
      g.globalAlpha = op.alpha;
      if (op.k === 'fill') {
        g.fillStyle = ASCII_STYLE.palette.bg;
        g.fillRect(op.col * fit.cellW, top + op.row * fit.cellH, op.w * fit.cellW, op.h * fit.cellH);
        continue;
      }
      const w = fit.cellW * op.scale;
      const h = fit.cellH * op.scale;
      g.font = `${fit.fontPx * op.scale}px "${ASCII_STYLE.font.family}"`;
      const x0 = op.col * fit.cellW;
      const y = top + op.row * fit.cellH + h / 2 + h / 16;
      const letters = [...op.text];
      if (op.back) {
        g.fillStyle = ASCII_STYLE.palette.bg;
        g.fillRect(x0 - w * 0.4, top + op.row * fit.cellH, w * (letters.length + 0.8), h);
      }
      g.fillStyle = ASCII_STYLE.palette[op.color];
      letters.forEach((ch, i) => ch !== ' ' && g.fillText(ch, x0 + i * w + w / 2, y));
    }
    g.globalAlpha = 1;
    if (this.hole) this.cutHole(g, this.hole, fit, top);
    this.texture!.needsUpdate = true;
  }

  private cutHole(g: CanvasRenderingContext2D, hole: FrontHole, fit: ViewportFit, top: number) {
    const radius = hole.radiusRows * fit.cellH;
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.ellipse((ASCII_STYLE.grid.cols / 2) * fit.cellW, top + hole.row * fit.cellH, radius * 2, radius, 0, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }

  private makeCanvas(fit: ViewportFit) {
    const canvas = document.createElement('canvas');
    canvas.width = fit.canvasW;
    canvas.height = fit.canvasH;
    this.texture = new THREE.CanvasTexture(canvas);
    this.material.map = this.texture;
    this.material.needsUpdate = true;
    return canvas;
  }

  private dropCanvas() {
    this.texture?.dispose();
    this.texture = null;
    this.canvas = null;
    this.signature = '';
  }
}
