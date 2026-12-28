/** A map of velocities: a plane whose points are velocities, and hills on it that say how many molecules have them. */
import * as THREE from 'three';
import { HeightField } from '../../engine/surface';
import type { Ramp } from '../../engine/colors';
import { INK, LINE, type Pen, type P3 } from '../../app/pen';

/** How far the plane is laid back when the hills stand on it, in radians. The camera looks down a little as well. */
const BACK = 1.13;
const smooth = (t: number) => t * t * (3 - 2 * t);

export interface MapLabels {
  right: string;
  left: string;
  up: string;
  down: string;
}
/**
 * Upright, the plane is seen like a sheet of graph paper: to the right means flying to the right, up means flying up.
 * Laid back, it becomes the ground for hills. Both are the same object, turned by an angle.
 */
export class VelMap {
  /** 0 upright, 1 laid back */
  tilt = 0;
  goal = 0;
  field: HeightField;
  /** height of the highest hill in scene units */
  high = 3;
  /** raise the plane that is laid back, for landscapes that also reach below it */
  y1Shift = 0;
  constructor(
    /** half width in units of velocity */
    readonly R: number,
    /** scene units per unit of velocity, upright and laid back */
    readonly s0: number,
    readonly s1: number,
    /** height of the centre above the middle of the picture, upright and laid back */
    readonly y0: number,
    readonly y1: number,
    readonly cx = 0,
    readonly n = 57,
  ) {
    this.field = new HeightField(n, n, 2 * R, 2 * R);
    this.field.mesh.visible = false;
  }
  update(dt: number): void {
    const d = this.goal - this.tilt,
      v = dt / 1.1;
    this.tilt += Math.sign(d) * Math.min(Math.abs(d), v);
    const m = this.field.mesh,
      s = this.s;
    m.position.set(this.cx, this.cy, 0);
    m.rotation.x = Math.PI / 2 - this.angle;
    m.scale.set(s, Math.max(1e-3, this.high * this.k), s);
  }
  get k(): number {
    return smooth(this.tilt);
  }
  get angle(): number {
    return BACK * this.k;
  }
  get s(): number {
    return this.s0 + (this.s1 - this.s0) * this.k;
  }
  get cy(): number {
    return this.y0 + (this.y1 + this.y1Shift - this.y0) * this.k;
  }
  /** Scene position of a velocity, h scene units above the plane. */
  at(vx: number, vy: number, h = 0): P3 {
    const a = this.angle,
      c = Math.cos(a),
      s = Math.sin(a),
      u = this.s;
    return [this.cx + vx * u, this.cy + vy * u * c + h * s, -vy * u * s + h * c];
  }
  /** Velocity under a point of the window, or null outside the map. */
  pick(ray: THREE.Ray): [number, number] | null {
    const a = this.angle,
      n = new THREE.Vector3(0, Math.sin(a), Math.cos(a)),
      o = new THREE.Vector3(this.cx, this.cy, 0),
      p = new THREE.Vector3();
    if (!ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), p)) return null;
    p.sub(o);
    const vx = p.x / this.s,
      vy = (p.y * Math.cos(a) - p.z * Math.sin(a)) / this.s;
    return Math.abs(vx) <= this.R && Math.abs(vy) <= this.R ? [vx, vy] : null;
  }
  /** Fill the hills: heights between 0 and 1 (or -1 and 1), c the argument of the colour scale. */
  hills(f: (vx: number, vy: number) => number, ramp: Ramp, c: (h: number) => number = (h) => h): void {
    this.hillsBy(f, (_x, _y, h, out) => ramp.put(c(h), out, 0));
  }
  /** Fill the hills with heights and with colours that may depend on the velocity. */
  hillsBy(
    f: (vx: number, vy: number) => number,
    paint: (vx: number, vy: number, h: number, out: Float32Array) => void,
  ): void {
    const n = this.n,
      F = this.field,
      tmp = new Float32Array(3),
      k = Math.min(1, this.k * 1.6),
      base = [0.055, 0.13, 0.26];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1) - 0.5) * 2 * this.R,
          y = (j / (n - 1) - 0.5) * 2 * this.R,
          h = f(x, y);
        paint(x, y, h, tmp);
        for (let q = 0; q < 3; q++) tmp[q] = base[q] + (tmp[q] - base[q]) * k;
        F.set(j * n + i, h, tmp);
      }
    F.commit();
    F.mesh.visible = true;
  }
  hide(): void {
    this.field.mesh.visible = false;
  }
  /** Edges, middle lines and the names of the directions. */
  axes(pen: Pen, l: MapLabels, o: { alpha?: number; edge?: boolean } = {}): void {
    const R = this.R,
      a = o.alpha ?? 1,
      e = 0.02;
    const q = (x: number, y: number) => this.at(x, y, e);
    if (o.edge !== false || this.k > 0.02) {
      const w = o.edge === false ? this.k : 1;
      pen.line(q(-R, -R), q(R, -R), LINE, 0.55 * a * w, 1.2, pen.lines);
      pen.line(q(R, -R), q(R, R), LINE, 0.4 * a * w, 1, pen.lines);
      pen.line(q(-R, -R), q(-R, R), LINE, 0.4 * a * w, 1, pen.lines);
      pen.line(q(-R, R), q(R, R), LINE, 0.3 * a * w, 1, pen.lines);
    }
    const m = R * 1.0;
    if (this.k < 0.6) {
      const f = a * (1 - this.k / 0.6);
      pen.arrow(q(-m, 0), q(m * 1.06, 0), INK, 0.75 * f, 1.5, 9, pen.lines);
      pen.arrow(q(0, -m), q(0, m * 1.06), INK, 0.75 * f, 1.5, 9, pen.lines);
    } else {
      const f = a * Math.min(1, (this.k - 0.6) / 0.3);
      pen.dash(q(0, -R), q(0, R), INK, 0.35 * f, 1, pen.lines);
      pen.dash(q(-R, 0), q(R, 0), INK, 0.35 * f, 1, pen.lines);
    }
    if (this.k < 0.5) {
      pen.text('mr', l.right, this.at(R * 1.08, 0), 'ax', { align: 'l' });
      pen.text('ml', l.left, this.at(-R * 1.04, 0), 'ax', { align: 'r' });
      pen.text('mu', l.up, this.at(0, R * 1.08), 'ax', { dy: -9 });
      pen.text('md', l.down, this.at(0, -R * 1.04), 'ax', { dy: 10 });
    } else {
      pen.text('mr', l.right, this.at(R * 0.74, -R), 'ax', { dy: -11 });
      pen.text('ml', l.left, this.at(-R * 0.74, -R), 'ax', { dy: -11 });
      pen.text('mu', l.up, this.at(R * 1.03, R * 0.7), 'ax', { align: 'l', dx: 4 });
      pen.text('md', l.down, this.at(R * 1.03, -R * 0.7), 'ax', { align: 'l', dx: 4 });
    }
  }
}
