import * as THREE from 'three';
import { FrontText } from './FrontText';
import { ScreenFilters, anyFilterOn } from './ScreenFilters';
import '@fontsource/ibm-plex-mono/400.css';
import { ASCII_STYLE, type ViewportFit } from './asciiStyle';
import type { AsciiRenderer, PaletteColor, TextGrid } from './AsciiRenderer';
import { paintPicture, type Picture } from './picture';

/** Every glyph the atlas holds: printable ASCII, Spanish letters, ramp, Cockpit symbols. */
const CHARSET = Array.from(
  new Set([
    ...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)),
    ...'ñÑáéíóúüÁÉÍÓÚÜ♥',
    ...ASCII_STYLE.ramp,
  ]),
);
const GLYPH = new Map(CHARSET.map((ch, i) => [ch, i]));
const glyphIndex = (ch: string) => GLYPH.get(ch) ?? GLYPH.get('?')!;

/** Palette slots in the composite shader. */
const PALETTE: Record<PaletteColor, number> = { fg: 0, red: 1, green: 2, dim: 3, yellow: 4 };
const RAMP_MAX = 32;

const hexToVec3 = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

type ScaledRun = { col: number; row: number; text: string; scale: number; color: PaletteColor };
type PictureRun = { col: number; row: number; picture: Picture; height: number; alpha?: number };

/** Text cells stored in an RGBA byte texture: r = glyph + 1 (0 = empty), g = palette slot. */
class DataTextGrid implements TextGrid {
  readonly cols = ASCII_STYLE.grid.cols;
  readonly rows = ASCII_STYLE.grid.rows;
  readonly data = new Uint8Array(this.cols * this.rows * 4);
  readonly texture = new THREE.DataTexture(this.data, this.cols, this.rows, THREE.RGBAFormat, THREE.UnsignedByteType);

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** Scaled text runs of this frame (drawn by the renderer on a canvas layer). */
  runs: ScaledRun[] = [];
  /** Pixel drawings of this frame, on the same canvas, under the runs. */
  pictures: PictureRun[] = [];

  private put(col: number, row: number, ch: string, color: PaletteColor) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return;
    // Texture row 0 is the bottom of the screen; TextGrid row 0 is the top.
    const o = ((this.rows - 1 - row) * this.cols + col) * 4;
    this.data[o] = glyphIndex(ch) + 1;
    this.data[o + 1] = PALETTE[color];
    this.texture.needsUpdate = true;
  }

  writeScaled(col: number, row: number, text: string, scale: number, color: PaletteColor = 'fg') {
    if (text) this.runs.push({ col, row, text, scale, color });
  }

  picture(col: number, row: number, picture: Picture, height: number, alpha?: number) {
    this.pictures.push({ col, row, picture, height, alpha });
  }

  write(col: number, row: number, text: string, color: PaletteColor = 'fg') {
    [...text].forEach((ch, i) => this.put(col + i, row, ch, color));
  }

  fill(col: number, row: number, width: number, height: number, char = ' ', color: PaletteColor = 'fg') {
    for (let y = row; y < row + height; y++) for (let x = col; x < col + width; x++) this.put(x, y, char, color);
  }

  clear() {
    this.runs = [];
    this.pictures = [];
    this.data.fill(0);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}

const FULLSCREEN_VERT = 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * GPU ASCII pipeline (WebGL2, three.js):
 *  1. scene → sceneRT at the reference size (grid × reference cell, 1280×720)
 *  2. cell pass: average brightness per cell → ramp glyph; clearly red/green cells keep that accent (cellRT, 128×45)
 *  3. composite: glyph atlas at the real device cell size; TextGrid cells win over shading
 *  4. optional overlay scene drawn on top with no ASCII treatment
 *  5. screen filters (scanlines, glow, vignette) over the whole frame, only when any is on
 */
/** The "text in front" layer: a soft dark oval centered on `row` (grid rows), `radiusRows` tall, at `alpha` darkness. */
export interface FrontLayer {
  row: number;
  radiusRows: number;
  alpha: number;
}

export class GpuAsciiRenderer implements AsciiRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly textGrid: DataTextGrid;

  private readonly gl: THREE.WebGLRenderer;
  private readonly sceneRT: THREE.WebGLRenderTarget;
  private readonly cellRT: THREE.WebGLRenderTarget;
  private atlas: THREE.CanvasTexture | null = null;
  /** Scaled text runs: drawn on a canvas the size of the screen, laid over the frame. */
  private runCanvas = document.createElement('canvas');
  /** Rebuilt on every resize: WebGL fixes a texture's size at its first upload. */
  private runTexture = new THREE.CanvasTexture(this.runCanvas);
  private readonly runMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
  private readonly runScene = new THREE.Scene();
  private runSignature = '';
  /** The "text in front" layer: scaled runs drawn over the Word-bullet overlay, with a soft dark oval between. */
  private front: FrontLayer | null = null;
  private ovalCanvas = document.createElement('canvas');
  private ovalTexture = new THREE.CanvasTexture(this.ovalCanvas);
  private readonly ovalMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
  private readonly ovalScene = new THREE.Scene();
  private ovalSignature = '';
  private fit: ViewportFit | null = null;
  private readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad = new THREE.PlaneGeometry(2, 2);
  private readonly cellPass: { scene: THREE.Scene; mat: THREE.ShaderMaterial };
  private readonly compositePass: { scene: THREE.Scene; mat: THREE.ShaderMaterial };
  private readonly filters: ScreenFilters;
  /** Text over everything, the overlay included (`setFront` is the dark oval under the scaled text). */
  readonly frontText: FrontText;

  /** Use this instead of the constructor: waits for the font so the atlas is drawn with it. */
  static async create(): Promise<GpuAsciiRenderer> {
    await document.fonts.load(`16px "${ASCII_STYLE.font.family}"`, CHARSET.join(''));
    return new GpuAsciiRenderer();
  }

  private constructor() {
    const { grid, referenceCell, ramp, luminance, palette } = ASCII_STYLE;
    this.gl = new THREE.WebGLRenderer({ antialias: false });
    this.gl.setPixelRatio(1);
    this.canvas = this.gl.domElement;
    this.textGrid = new DataTextGrid();

    const refW = grid.cols * referenceCell.width;
    const refH = grid.rows * referenceCell.height;
    this.sceneRT = new THREE.WebGLRenderTarget(refW, refH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.cellRT = new THREE.WebGLRenderTarget(grid.cols, grid.rows, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
    });

    const rampGlyphs = [...ramp].slice(0, RAMP_MAX).map(glyphIndex);
    this.cellPass = this.pass(
      /* glsl */ `
      precision highp float;
      uniform sampler2D tColor;
      uniform ivec2 cell; uniform float exposure; uniform float gamma;
      uniform float ramp[${RAMP_MAX}]; uniform int rampLen;
      out vec4 outColor;
      void main() {
        ivec2 origin = ivec2(gl_FragCoord.xy) * cell;
        vec3 sum = vec3(0.0);
        for (int y = 0; y < 64; y++) { if (y >= cell.y) break;
          for (int x = 0; x < 64; x++) { if (x >= cell.x) break;
            sum += texelFetch(tColor, origin + ivec2(x, y), 0).rgb;
          }
        }
        vec3 c = sum / float(cell.x * cell.y);
        // Brightness = strongest channel, so pure red / green objects shade like white ones.
        float L = clamp(pow(clamp(max(c.r, max(c.g, c.b)) * exposure, 0.0, 1.0), gamma), 0.0, 1.0);
        int idx = int(floor(L * (float(rampLen) - 0.001)));
        // Clearly green / red / yellow cells keep that accent (palette slot 2 / 1 / 4); else fg.
        float pal = 0.0;
        if (c.g > 0.01 && c.g > 1.6 * c.r && c.g > 1.6 * c.b) pal = 2.0;
        else if (c.r > 0.01 && c.g > 0.35 * c.r && c.g < 0.9 * c.r && c.r > 3.0 * c.b) pal = 4.0;
        else if (c.r > 0.01 && c.r > 2.5 * c.g && c.r > 2.5 * c.b) pal = 1.0;
        outColor = vec4(ramp[idx] / 255.0, pal / 255.0, L, 1.0);
      }`,
      {
        tColor: { value: this.sceneRT.texture },
        cell: { value: new THREE.Vector2(referenceCell.width, referenceCell.height) },
        exposure: { value: luminance.exposure },
        gamma: { value: luminance.gamma },
        ramp: { value: Array.from({ length: RAMP_MAX }, (_, i) => rampGlyphs[Math.min(i, rampGlyphs.length - 1)]) },
        rampLen: { value: rampGlyphs.length },
      },
    );

    this.filters = new ScreenFilters(this.quad, this.ortho);
    this.frontText = new FrontText(this.quad);
    this.runScene.add(new THREE.Mesh(this.quad, this.runMaterial));
    this.ovalScene.add(new THREE.Mesh(this.quad, this.ovalMaterial));

    this.compositePass = this.pass(
      /* glsl */ `
      precision highp float;
      uniform sampler2D tCells; uniform sampler2D tText; uniform sampler2D tAtlas;
      uniform ivec2 cellDev; uniform ivec2 grid; uniform vec3 palette[5]; uniform vec3 bg;
      out vec4 outColor;
      void main() {
        ivec2 px = ivec2(gl_FragCoord.xy);
        ivec2 c = px / cellDev;
        if (c.x >= grid.x || c.y >= grid.y) { outColor = vec4(bg, 1.0); return; }
        vec4 cell = texelFetch(tCells, c, 0);
        float glyph = cell.r * 255.0;
        int pal = int(cell.g * 255.0 + 0.5);
        vec4 t = texelFetch(tText, c, 0);
        if (t.r > 0.0) { glyph = t.r * 255.0 - 1.0; pal = int(t.g * 255.0 + 0.5); }
        ivec2 local = px - c * cellDev;
        float a = texelFetch(tAtlas, ivec2(int(glyph + 0.5) * cellDev.x + local.x, local.y), 0).a;
        outColor = vec4(mix(bg, palette[pal], a), 1.0);
      }`,
      {
        tCells: { value: this.cellRT.texture },
        tText: { value: this.textGrid.texture },
        tAtlas: { value: null },
        cellDev: { value: new THREE.Vector2(1, 1) },
        grid: { value: new THREE.Vector2(grid.cols, grid.rows) },
        palette: { value: [palette.fg, palette.red, palette.green, palette.dim, palette.yellow].map(hexToVec3) },
        bg: { value: hexToVec3(palette.bg) },
      },
    );
  }

  private pass(frag: string, uniforms: Record<string, THREE.IUniform>) {
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: frag,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(this.quad, mat));
    return { scene, mat };
  }

  resize(fit: ViewportFit) {
    this.gl.setSize(fit.canvasW, fit.canvasH, false);
    this.filters.resize(fit.canvasW, fit.canvasH);
    this.buildAtlas(fit);
    this.frontText.resize(fit);
    const u = this.compositePass.mat.uniforms;
    u.cellDev.value.set(fit.cellW, fit.cellH);
    u.tAtlas.value = this.atlas;
    this.fit = fit;
    this.runTexture.dispose();
    this.runCanvas = document.createElement('canvas');
    this.runCanvas.width = fit.canvasW;
    this.runCanvas.height = fit.canvasH;
    this.runTexture = new THREE.CanvasTexture(this.runCanvas);
    this.runMaterial.map = this.runTexture;
    this.runMaterial.needsUpdate = true;
    this.runSignature = ''; // repaint at the new size
    this.ovalTexture.dispose();
    this.ovalCanvas = document.createElement('canvas');
    this.ovalCanvas.width = fit.canvasW;
    this.ovalCanvas.height = fit.canvasH;
    this.ovalTexture = new THREE.CanvasTexture(this.ovalCanvas);
    this.ovalMaterial.map = this.ovalTexture;
    this.ovalMaterial.needsUpdate = true;
    this.ovalSignature = '';
  }

  /**
   * While set, the scaled text runs are drawn in front of the Word-bullet overlay (normally the words cover text),
   * over a soft dark oval that dims the words behind it. For text that must never be covered (the back-countdown).
   */
  setFront(front: FrontLayer | null) {
    this.front = front;
  }

  /** Paint the dark oval, only when it changed. */
  private paintOval(front: FrontLayer) {
    const fit = this.fit;
    if (!fit) return;
    const sig = `${fit.canvasW}x${fit.canvasH}|${front.row}|${front.radiusRows}|${front.alpha}`;
    if (sig === this.ovalSignature) return;
    this.ovalSignature = sig;
    const ctx = this.ovalCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.ovalCanvas.width, this.ovalCanvas.height);
    const top = this.ovalCanvas.height - ASCII_STYLE.grid.rows * fit.cellH; // the grid sits at the bottom-left
    const radius = front.radiusRows * fit.cellH;
    ctx.save();
    ctx.translate((ASCII_STYLE.grid.cols / 2) * fit.cellW, top + front.row * fit.cellH);
    ctx.scale(2, 1); // wide, not round
    const g = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius);
    g.addColorStop(0, `rgba(0,0,0,${front.alpha})`);
    g.addColorStop(0.65, `rgba(0,0,0,${front.alpha * 0.9})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
    this.ovalTexture.needsUpdate = true;
  }

  /** One row of glyphs, each drawn into a cellW×cellH slot at the real device font size. */
  private buildAtlas(fit: ViewportFit) {
    const { cellW, cellH } = fit;
    const cv = document.createElement('canvas');
    cv.width = cellW * CHARSET.length;
    cv.height = cellH;
    const ctx = cv.getContext('2d')!;
    ctx.font = `${fit.fontPx}px "${ASCII_STYLE.font.family}"`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    CHARSET.forEach((ch, i) => ctx.fillText(ch, i * cellW + cellW / 2, cellH / 2 + cellH / 16));
    this.atlas?.dispose();
    this.atlas = new THREE.CanvasTexture(cv);
    this.atlas.minFilter = this.atlas.magFilter = THREE.NearestFilter;
    this.atlas.generateMipmaps = false;
  }

  /** Redraw the scaled text runs onto their canvas, only when this frame's runs changed. */
  private paintRuns() {
    const fit = this.fit;
    if (!fit) return;
    const { runs, pictures } = this.textGrid;
    const sig = runs.map((r) => `${r.col},${r.row},${r.scale},${r.color},${r.text}`).join('|') + JSON.stringify(pictures);
    if (sig === this.runSignature) return;
    this.runSignature = sig;
    const ctx = this.runCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.runCanvas.width, this.runCanvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // The grid sits at the bottom-left of the canvas (same as the composite shader).
    const top = this.runCanvas.height - ASCII_STYLE.grid.rows * fit.cellH;
    for (const p of pictures) paintPicture(ctx, p.picture, p.col * fit.cellW, top + p.row * fit.cellH, p.height * fit.cellH, p.alpha);
    for (const r of runs) {
      const w = fit.cellW * r.scale;
      const h = fit.cellH * r.scale;
      ctx.font = `${fit.fontPx * r.scale}px "${ASCII_STYLE.font.family}"`;
      ctx.fillStyle = ASCII_STYLE.palette[r.color];
      [...r.text].forEach((ch, i) => ctx.fillText(ch, (r.col + i * r.scale) * fit.cellW + w / 2, top + r.row * fit.cellH + h / 2 + h / 16));
    }
    this.runTexture.needsUpdate = true;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, overlay?: { scene: THREE.Scene; camera: THREE.Camera }) {
    const gl = this.gl;
    gl.setClearColor(0x000000, 1);
    gl.setRenderTarget(this.sceneRT);
    gl.render(scene, camera);
    gl.setRenderTarget(this.cellRT);
    gl.render(this.cellPass.scene, this.ortho);
    // With a filter on, the finished frame goes to a texture first; otherwise straight to screen.
    const filtered = anyFilterOn();
    gl.setRenderTarget(filtered ? this.filters.frameRT : null);
    gl.render(this.compositePass.scene, this.ortho);
    this.paintRuns();
    gl.autoClear = false;
    if (this.front) {
      // Words first, then the dark oval over them, then the text over both.
      if (overlay) gl.render(overlay.scene, overlay.camera);
      this.paintOval(this.front);
      gl.render(this.ovalScene, this.ortho);
      gl.render(this.runScene, this.ortho);
    } else {
      gl.render(this.runScene, this.ortho);
      if (overlay) gl.render(overlay.scene, overlay.camera);
    }
    this.frontText.render(gl, this.ortho);
    gl.autoClear = true;
    if (filtered) this.filters.apply(gl);
  }

  dispose() {
    this.sceneRT.dispose();
    this.cellRT.dispose();
    this.atlas?.dispose();
    this.runTexture.dispose();
    this.runMaterial.dispose();
    this.textGrid.dispose();
    this.cellPass.mat.dispose();
    this.compositePass.mat.dispose();
    this.filters.dispose();
    this.frontText.dispose();
    this.quad.dispose();
    this.gl.dispose();
  }
}
