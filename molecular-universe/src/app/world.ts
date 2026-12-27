import * as THREE from 'three';
import { Cloud } from '../engine/cloud';
import { Segments } from '../engine/segments';
import { REDUCED } from '../engine/rig';

/**
 * The molecules that persist from chapter to chapter. A chapter writes target positions and colours;
 * when the chapter changes, every sphere travels from where it was to its new place, so the whole
 * project reads as one continuous world.
 */
export class World {
  readonly cap: number;
  readonly cloud: Cloud;
  readonly ghost: Cloud;
  readonly lines: Segments;
  readonly over: Segments;
  /** targets: x, y, z, radius and r, g, b, a */
  tp: Float32Array;
  tc: Float32Array;
  n = 0;
  private fp: Float32Array;
  private fc: Float32Array;
  private fn = 0;
  private s = 1;
  private dur = 1.5;
  private rnd: Float32Array;

  constructor(cap = 60000) {
    this.cap = cap;
    this.cloud = new Cloud(cap);
    this.ghost = new Cloud(64, { ghost: true });
    this.lines = new Segments(60000);
    this.over = new Segments(6000, { depthTest: false, fog: 0, order: 8 });
    this.tp = new Float32Array(cap * 4);
    this.tc = new Float32Array(cap * 4);
    this.fp = new Float32Array(cap * 4);
    this.fc = new Float32Array(cap * 4);
    this.rnd = new Float32Array(cap);
    for (let i = 0; i < cap; i++) this.rnd[i] = Math.random();
  }
  addTo(g: THREE.Group): void {
    g.add(this.cloud.mesh, this.ghost.mesh, this.lines.mesh, this.over.mesh);
  }
  /** Start a journey from what is on screen now to whatever the targets become. */
  depart(seconds = 1.5): void {
    if (REDUCED) seconds = 0.01;
    this.fp.set(this.cloud.pos);
    this.fc.set(this.cloud.col);
    this.fn = this.cloud.count;
    this.s = 0;
    this.dur = seconds;
  }
  get travelling(): boolean {
    return this.s < 1;
  }
  put(i: number, x: number, y: number, z: number, r: number): void {
    const k = 4 * i,
      p = this.tp;
    p[k] = x;
    p[k + 1] = y;
    p[k + 2] = z;
    p[k + 3] = r;
  }
  color(i: number, c: ArrayLike<number>, a = 1): void {
    const k = 4 * i,
      p = this.tc;
    p[k] = c[0];
    p[k + 1] = c[1];
    p[k + 2] = c[2];
    p[k + 3] = a;
  }
  commit(dt: number, n = this.n): void {
    this.n = n;
    const P = this.cloud.pos,
      Q = this.cloud.col;
    if (this.s >= 1) {
      P.set(this.tp.subarray(0, n * 4));
      Q.set(this.tc.subarray(0, n * 4));
      this.cloud.commit(n);
      return;
    }
    this.s = Math.min(1, this.s + dt / this.dur);
    const m = Math.max(n, this.fn);
    for (let i = 0; i < m; i++) {
      const k = 4 * i,
        u = Math.min(1, Math.max(0, this.s * 1.5 - this.rnd[i] * 0.5)),
        e = u * u * (3 - 2 * u),
        born = i >= this.fn,
        dies = i >= n;
      for (let j = 0; j < 4; j++) {
        const a = born ? (j === 3 ? 0 : this.tp[k + j]) : this.fp[k + j],
          b = dies ? (j === 3 ? 0 : this.fp[k + j]) : this.tp[k + j];
        P[k + j] = a + (b - a) * e;
        const c = born ? this.tc[k + j] : this.fc[k + j],
          d = dies ? this.fc[k + j] : this.tc[k + j];
        Q[k + j] = c + (d - c) * e;
      }
    }
    this.cloud.commit(m);
  }
}
