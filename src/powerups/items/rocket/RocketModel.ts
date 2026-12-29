// A small 3D rocket, drawn as ASCII like the Enemy ship, flying from my Cockpit to it.
import * as THREE from 'three';
import { ASCII_STYLE } from '../../../render/asciiStyle';

/** Leaves from behind the yoke, grows with the distance so it never gets lost. World units, camera at z = 7. */
const START = new THREE.Vector3(0, -0.42, 4.7);
const SIZE = { start: 0.25, end: 1.1 };
/** How far to the side it swings on its way. */
const SWING = 2.6;
const UP = new THREE.Vector3(0, 1, 0);

export class RocketModel {
  /** Nose along +y, about 2.6 units long. */
  readonly root = new THREE.Group();
  private readonly flames: THREE.Mesh[] = [];
  private readonly disposables: { dispose(): void }[] = [];
  private readonly heading = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const body = this.keep(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
    const red = this.keep(new THREE.MeshBasicMaterial({ color: ASCII_STYLE.palette.red }));
    const yellow = this.keep(new THREE.MeshBasicMaterial({ color: ASCII_STYLE.palette.yellow }));
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(this.keep(geo), mat);
      m.position.set(x, y, z);
      this.root.add(m);
      return m;
    };
    add(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 10), body);
    add(new THREE.ConeGeometry(0.42, 0.9, 10), red, 0, 1.2);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.35;
      const fin = add(new THREE.BoxGeometry(0.6, 0.6, 0.08), red, Math.cos(a) * 0.55, -0.6, -Math.sin(a) * 0.55);
      fin.rotation.y = a;
    }
    for (const [r, h, m] of [[0.42, 1.8, yellow], [0.3, 2.6, red]] as const) {
      const f = add(new THREE.ConeGeometry(r, h, 8), m, 0, -0.75 - h / 2);
      f.rotation.x = Math.PI;
      this.flames.push(f);
    }
    scene.add(this.root);
  }

  /** `flight` 0 = my Cockpit, 1 = `target`. Straight ahead at a steady speed, so on screen it shoots away and then creeps. */
  place(flight: number, side: number, target: THREE.Vector3, t: number) {
    const p = this.root.position;
    const swing = (f: number) => Math.sin(Math.PI * f) * SWING * side;
    p.lerpVectors(START, target, flight);
    p.x += swing(flight) + Math.sin(t * 60) * 0.015;
    // Tilted up rather than straight away from the eye, so its shape can be read.
    this.heading.set((swing(Math.min(1, flight + 0.05)) - swing(flight)) * 0.35, 1, -0.7).normalize();
    this.root.quaternion.setFromUnitVectors(UP, this.heading);
    this.root.rotateY(t * 5);
    this.root.scale.setScalar(SIZE.start + (SIZE.end - SIZE.start) * flight);
    this.flames.forEach((f, i) => (f.scale.y = 0.75 + 0.35 * Math.sin(t * (47 + i * 13))));
    this.root.updateMatrixWorld();
  }

  /** World position of the engine. */
  tail() {
    return this.root.localToWorld(new THREE.Vector3(0, -0.9, 0));
  }

  dispose() {
    this.root.removeFromParent();
    this.disposables.forEach((d) => d.dispose());
  }

  private keep<T extends { dispose(): void }>(x: T) {
    this.disposables.push(x);
    return x;
  }
}
