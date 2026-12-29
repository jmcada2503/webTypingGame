import * as THREE from 'three';
import type { TextGrid } from '../../render/AsciiRenderer';
import { ASCII_STYLE } from '../../render/asciiStyle';
import type { GameViewState } from '../GameViewState';
import { nudgeLook, peaceLabel } from './attackNudge';
import { gridRectOf, writeCenteredScaled } from './gridProjection';
import { Radar, RADAR_SIZE } from './Radar';
import { matchPrefix } from '../../utils/matchPrefix';

const MAX_LIVES = 3;
const CURSOR_HZ = 1;
/** Wrong key: the Typed word shakes sideways this long (s), up to this many columns. */
const TYPED_SHAKE_SECONDS = 0.25;
const TYPED_SHAKE_COLS = 2;
/** A lamp that just went out flickers this long (s) at this rate (Hz) before staying dark. */
const LAMP_FLICKER_SECONDS = 1.2;
/** Typed word, ATTACK label and Attack word: size × the normal grid glyph. */
const TEXT_SCALE = 1.2;
const LAMP_FLICKER_HZ = 14;
/** The `PEACE IN n` label sits this many grid rows above the Attack word. */
const PEACE_LABEL_ROWS_UP = 10;

/**
 * The Cockpit parts the player damage effect works on (`PlayerDamageFx`): it moves and recolours them each frame
 * from their resting state. The Typed word screen, its bezel and the readouts above it are not here: they never move.
 */
export interface CockpitDamageParts {
  /** The side consoles (Lives, Radar), their body materials, and their 5 switches each, left to right. */
  consoles: Record<'lives' | 'radar', { group: THREE.Group; body: THREE.MeshLambertMaterial; switches: THREE.Mesh[]; label: THREE.Object3D }>;
  radarScreen: THREE.Mesh;
  /** Yoke column, bar and the two grips beside the Typed word screen. */
  yoke: THREE.Mesh[];
}

/**
 * The player's Cockpit ("Cockpit design": pilot controls), built from primitives in camera-local
 * space (a group that sits at the camera, looking down -z):
 * - center: control yoke with the Typed word screen between the grips; just above its top edge,
 *   `ATTACK` at the left end and the Attack word (red) at the right end
 * - left console: Lives as 3 red lamps in black sockets (a lost life is a dim lamp; it flickers
 *   briefly when the life is lost)
 * - right console: the Radar (see Radar.ts)
 * - overhead bar framing the window
 *
 * Screens are black planes (→ blank cells); all readouts are grid text written at each screen's
 * projected position. Only the console labels (LIVES, RADAR) are real-font plates in the overlay,
 * following their panel's tilt and perspective.
 */
export class Cockpit {
  /** Real-font console labels; add to the overlay scene drawn after the ASCII pass. */
  readonly overlay = new THREE.Group();

  private readonly root = new THREE.Group();
  private readonly typedScreen: THREE.Mesh;
  private readonly typedBezel: THREE.Mesh;
  private readonly lamps: THREE.Mesh[] = [];
  private readonly lampOn = new THREE.MeshBasicMaterial({ color: ASCII_STYLE.palette.red });
  private readonly lampOff = gray(0.5, false);
  private readonly labelAnchors: { panel: THREE.Object3D; anchor: THREE.Object3D }[] = [];
  readonly radar: Radar;
  private t = 0;
  /** Seconds the Idle nudge has been running (0 when it is not). */
  private nudgeT = 0;
  private lastLives = -1;
  private typedShake = 0;
  /** Grid cell at the center of the Typed word screen (the Cockpit's center), as last drawn. */
  readonly centerCell = { col: 0, row: 0 };
  /** Where the Attack word was drawn last, in grid cells (power-ups decorate it). */
  readonly attackRect = { col: 0, row: 0, width: 0, height: 0 };
  /** Lamp index → seconds of flicker left. */
  private readonly flicker = new Map<number, number>();
  /** The parts the player damage effect trembles and flickers (see `CockpitDamageParts`). */
  readonly damageParts: CockpitDamageParts;

  constructor(
    scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    this.root.position.copy(camera.position);
    scene.add(this.root);

    // Yoke: column, bar, two grips, Typed word screen between them.
    const metal = gray(0.75, false);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.6, 12), metal);
    column.position.set(0, -0.78, -1.35);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 12), metal);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, -0.48, -1.35);
    this.root.add(column, bar);
    const yoke = [column, bar];
    for (const x of [-0.36, 0.36]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 12), gray(0.9, false));
      grip.position.set(x, -0.4, -1.35);
      this.root.add(grip);
      yoke.push(grip);
    }
    this.typedBezel = box(0.56, 0.12, 0.03, gray(0.45));
    this.typedBezel.position.set(0, -0.4, -1.37);
    this.typedScreen = screen(0.5, 0.08);
    this.typedScreen.position.set(0, -0.4, -1.35);
    this.root.add(this.typedBezel, this.typedScreen);

    // Side consoles, angled toward the pilot.
    let radarScreen!: THREE.Mesh;
    const consoles: Partial<CockpitDamageParts['consoles']> = {};
    for (const side of [-1, 1]) {
      const panel = new THREE.Group();
      panel.position.set(side * 0.8, -0.5, -1.6);
      panel.rotation.set(-0.7, -side * 0.4, 0);
      const body = gray(0.28);
      panel.add(box(0.62, 0.42, 0.06, body));
      const label = this.addLabel(panel, side < 0 ? 'LIVES' : 'RADAR');
      const switches: THREE.Mesh[] = [];

      if (side < 0) {
        for (let i = 0; i < MAX_LIVES; i++) {
          const x = -0.1 + i * 0.13;
          const socket = new THREE.Mesh(new THREE.CircleGeometry(0.062, 24), black()); // unlit lamps still read
          socket.position.set(x, 0.05, 0.032);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 10), this.lampOn);
          lamp.position.set(x, 0.05, 0.06);
          this.lamps.push(lamp);
          panel.add(socket, lamp);
        }
      } else {
        // Nudged toward the center so the Radar's right end stays on screen.
        const bezel = box(RADAR_SIZE.w + 0.04, RADAR_SIZE.h + 0.04, 0.03, gray(0.7));
        bezel.position.set(-0.04, 0.03, 0.05);
        radarScreen = screen(RADAR_SIZE.w, RADAR_SIZE.h);
        radarScreen.position.set(-0.04, 0.03, 0.07);
        panel.add(bezel, radarScreen);
      }

      for (let i = 0; i < 5; i++) {
        const sw = box(0.04, 0.07, 0.04, gray(0.85));
        sw.position.set(-0.2 + i * 0.1, -0.17, 0.06);
        panel.add(sw);
        switches.push(sw);
      }
      this.root.add(panel);
      consoles[side < 0 ? 'lives' : 'radar'] = { group: panel, body, switches, label };
    }
    this.radar = new Radar(radarScreen);
    this.damageParts = { consoles: consoles as CockpitDamageParts['consoles'], radarScreen, yoke };

    const overhead = box(3, 0.12, 0.5, gray(0.4));
    overhead.position.set(0, 0.68, -1.3);
    this.root.add(overhead);
  }

  /** A wrong key: shake the Typed word. */
  shakeTyped() {
    this.typedShake = TYPED_SHAKE_SECONDS;
  }

  /** A label plate on the panel's top edge, in the panel's plane; drawn in the overlay. Returns the plate. */
  private addLabel(panel: THREE.Object3D, str: string) {
    const plate = labelPlate(str, 0.05);
    plate.position.set(0, 0.21 + 0.035, 0.035);
    const anchor = new THREE.Group();
    anchor.matrixAutoUpdate = false; // gets the panel's world matrix every frame
    anchor.add(plate);
    this.overlay.add(anchor);
    this.labelAnchors.push({ panel, anchor });
    return plate;
  }

  update(state: GameViewState, dt: number, text: TextGrid) {
    this.t += dt;
    this.nudgeT = state.idle.nudging ? this.nudgeT + dt : 0;
    // A life lost: the lamp(s) that just went out flicker before staying dark ("Juice: Hit taken").
    if (this.lastLives >= 0 && state.lives < this.lastLives) {
      for (let i = state.lives; i < this.lastLives; i++) this.flicker.set(i, LAMP_FLICKER_SECONDS);
    }
    this.lastLives = state.lives;
    this.lamps.forEach((l, i) => {
      const left = this.flicker.get(i);
      if (left !== undefined) {
        if (left - dt <= 0 || i < state.lives) this.flicker.delete(i);
        else this.flicker.set(i, left - dt);
      }
      const flickering = this.flicker.has(i) && Math.floor(this.t * LAMP_FLICKER_HZ * 2) % 2 === 0;
      l.material = i < state.lives || flickering ? this.lampOn : this.lampOff;
    });
    for (const { panel, anchor } of this.labelAnchors) {
      panel.updateWorldMatrix(true, false);
      anchor.matrix.copy(panel.matrixWorld);
    }

    const cursor = Math.floor(this.t * CURSOR_HZ * 2) % 2 === 0 ? '_' : ' ';
    // Wrong key: the Typed word shakes left / right for a moment (no flash).
    this.typedShake = Math.max(0, this.typedShake - dt);
    const fall = this.typedShake / TYPED_SHAKE_SECONDS;
    const shift = Math.round(Math.sin(this.t * 70) * TYPED_SHAKE_COLS * fall);
    const typedRect = gridRectOf(this.typedScreen, this.camera);
    typedRect.c0 += shift;
    typedRect.c1 += shift;
    writeCenteredScaled(text, typedRect, state.typedWord, TEXT_SCALE, 'fg', cursor);
    this.centerCell.col = (typedRect.c0 + typedRect.c1) / 2 - shift;
    this.centerCell.row = (typedRect.r0 + typedRect.r1) / 2;

    const edge = gridRectOf(this.typedBezel, this.camera, true);
    const row = edge.r0 - 2;
    text.fill(edge.c0, row, edge.c1 - edge.c0, 2, ' '); // two rows, so the larger text sits on blank
    const textRow = row + 1 - TEXT_SCALE / 2; // centered on the blank rows
    const look = state.idle.nudging ? nudgeLook(this.nudgeT, state.idle.opponentIdle) : null;
    if (!state.loaded) text.writeScaled(edge.c0 + 1, textRow, 'ATTACK', TEXT_SCALE, look ? 'fg' : 'dim'); // bright while the nudge runs
    // Attack word: the letters already typed turn white as the player writes it.
    const letters = [...state.attackWord];
    // Defending comes first: while the Typed word targets a Word bullet, the Attack word isn't lit.
    const len = [...state.typedWord].length;
    const targetingBullet = len > 0 && state.wordBullets.some((b) => matchPrefix(state.typedWord, b.word) === len);
    const typed = targetingBullet ? 0 : matchPrefix(state.typedWord, state.attackWord);
    // With a power-up loaded the word is bigger, centered over the yoke and in the power-up's color.
    const { loaded } = state;
    const size = loaded?.scale ?? TEXT_SCALE;
    const width = letters.length * size;
    const at = loaded ? (edge.c0 + edge.c1 - width) / 2 : edge.c1 - width - 1;
    const wordRow = loaded ? row + 2 - size - loaded.rows : textRow;
    if (loaded) text.fill(Math.floor(at) - 1, Math.floor(wordRow), Math.ceil(width) + 2, Math.ceil(size), ' ');
    text.writeScaled(at, wordRow, letters.slice(0, typed).join(''), size, 'fg');
    text.writeScaled(at + typed * size, wordRow, letters.slice(typed).join(''), size, look?.popping ? 'yellow' : (loaded?.color ?? 'red'));
    Object.assign(this.attackRect, { col: at, row: wordRow, width, height: size });
    // A loaded word already asks to be typed, in the same place.
    if (look && !loaded) this.drawNudge(text, at, width, textRow, look);
    if (state.idle.peaceIn !== null) {
      // Both players are Idle: a steady white label above the Attack word counts down to Peace.
      const label = peaceLabel(state.idle.peaceIn);
      text.write(Math.round((ASCII_STYLE.grid.cols - label.length) / 2), Math.round(textRow - PEACE_LABEL_ROWS_UP), label, 'fg');
    }

    this.radar.draw(text, this.camera, state.shots, dt);
  }

  /** The Idle nudge: a marker bobbing above the Attack word, a hint, and an underline ("Prototype: Idle nudge animation"). */
  private drawNudge(text: TextGrid, at: number, width: number, textRow: number, look: ReturnType<typeof nudgeLook>) {
    const cx = at + width / 2;
    text.write(Math.round(cx - 0.5), Math.round(textRow - 3 + look.markerOffset), 'V', 'yellow');
    if (look.hint) text.write(Math.round(cx - 3.5), Math.round(textRow - 5), 'TYPE IT', 'yellow');
    text.write(Math.round(at), Math.round(textRow + 1.7), '^'.repeat(Math.ceil(width)), look.underlineLit ? 'yellow' : 'dim');
  }

  dispose() {
    for (const root of [this.root, this.overlay]) {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.MeshBasicMaterial;
          m.map?.dispose();
          m.dispose();
        }
      });
      root.removeFromParent();
    }
    this.lampOn.dispose();
    this.lampOff.dispose();
  }
}

function gray(v: number, flat = true) {
  return new THREE.MeshLambertMaterial({ color: new THREE.Color(v, v, v), flatShading: flat });
}
function black() {
  return new THREE.MeshBasicMaterial({ color: 0x000000 });
}
function box(w: number, h: number, d: number, m: THREE.Material) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
}
function screen(w: number, h: number) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), black());
}

/** A flat real-font label plate (canvas texture, letter-spaced, light gray). Height in world units. */
function labelPlate(str: string, height: number) {
  const em = 96;
  const spacing = em * 0.25;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const font = `500 ${em}px "${ASCII_STYLE.font.family}"`;
  g.font = font;
  const w = [...str].reduce((a, ch) => a + g.measureText(ch).width + spacing, -spacing);
  canvas.width = Math.ceil(w + em * 0.4);
  canvas.height = Math.ceil(em * 1.2);
  g.font = font; // resizing the canvas resets context state
  g.fillStyle = '#9a9a9a';
  g.textBaseline = 'middle';
  let x = em * 0.2;
  for (const ch of str) {
    g.fillText(ch, x, canvas.height / 2);
    x += g.measureText(ch).width + spacing;
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry((height * canvas.width) / canvas.height, height),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false }),
  );
}
