/** Arrows, axes, dashed lines and labels drawn afresh in every frame. What is not drawn again disappears. */
import * as THREE from 'three';
import type { App } from './app';
import type { LabelHandle } from '../engine/stage';
import type { Segments } from '../engine/segments';

export type P3 = readonly [number, number, number];
type Ink = ArrayLike<number>;
export const INK = [0.93, 0.96, 0.98],
  LINE = [0.66, 0.75, 0.85],
  DIM = [0.5, 0.6, 0.72];

/** Draws annotations into the scene. Lengths given in pixels stay the same at every zoom. */
export class Pen {
  private labels = new Map<string, { l: LabelHandle; html: string; cls: string; seen: boolean }>();
  /** length of one CSS pixel in scene units, at the distance of the point the camera looks at */
  px = 0.02;
  constructor(private app: App) {}
  get over(): Segments {
    return this.app.world.over;
  }
  get lines(): Segments {
    return this.app.world.lines;
  }
  /** Start a new picture. */
  begin(): void {
    const s = this.app.stage,
      c = s.camera;
    this.px = (2 * s.rig.dist * Math.tan((c.fov * Math.PI) / 360)) / (s.height * c.zoom);
    this.over.clear();
    this.lines.clear();
    for (const q of this.labels.values()) q.seen = false;
  }
  /** Finish the picture: labels that were not drawn again are removed. */
  end(): void {
    this.over.commit();
    this.lines.commit();
    for (const [k, q] of this.labels)
      if (!q.seen) {
        q.l.remove();
        this.labels.delete(k);
      }
  }
  clear(): void {
    for (const q of this.labels.values()) q.l.remove();
    this.labels.clear();
  }
  /** A label at a point of the scene. align: the text begins (l), ends (r) or is centred (c) at the point. */
  text(
    key: string,
    html: string,
    at: P3,
    cls = '',
    o: { dx?: number; dy?: number; align?: 'l' | 'r' | 'c'; cell?: boolean } = {},
  ): void {
    let q = this.labels.get(key);
    if (q && (q.cls !== cls || !q.l.el.isConnected)) {
      q.l.remove();
      q = undefined;
    }
    if (!q) {
      q = { l: this.app.stage.label(html, new THREE.Vector3(...at), cls), html, cls, seen: true };
      this.labels.set(key, q);
    } else if (q.html !== html) {
      q.l.el.innerHTML = html;
      q.html = html;
    }
    q.l.at.set(at[0], at[1], at[2]);
    q.l.ax = o.align === 'l' ? 0 : o.align === 'r' ? -100 : -50;
    q.l.dx = o.dx ?? 0;
    q.l.dy = o.dy ?? 0;
    // the label belongs to a cell and moves with it when the scene is pulled apart
    q.l.cell = !!o.cell;
    q.seen = true;
  }
  line(a: P3, b: P3, c: Ink = LINE, alpha = 0.8, w = 1.4, seg = this.over): void {
    seg.add(a[0], a[1], a[2], b[0], b[1], b[2], c, alpha, alpha, w);
  }
  /** Dashes of about 6 pixels. */
  dash(a: P3, b: P3, c: Ink = LINE, alpha = 0.7, w = 1.2, seg = this.over): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      n = Math.max(1, Math.min(90, Math.round(l / (11 * this.px))));
    for (let i = 0; i < n; i++) {
      const s = i / n,
        t = (i + 0.55) / n;
      seg.add(
        a[0] + (b[0] - a[0]) * s,
        a[1] + (b[1] - a[1]) * s,
        a[2] + (b[2] - a[2]) * s,
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        c,
        alpha,
        alpha,
        w,
      );
    }
  }
  /** Arrow from a to b with a filled head. */
  arrow(a: P3, b: P3, c: Ink = INK, alpha = 1, w = 2.2, head = 11, seg = this.over): void {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(d[0], d[1], d[2]);
    if (l < 1e-4) return;
    const k = Math.min(0.55 * l, head * this.px) / l,
      m = [b[0] - d[0] * k, b[1] - d[1] * k, b[2] - d[2] * k];
    seg.add(a[0], a[1], a[2], m[0], m[1], m[2], c, alpha, alpha, w);
    seg.add(
      m[0],
      m[1],
      m[2],
      b[0],
      b[1],
      b[2],
      c,
      alpha,
      alpha,
      Math.min(1, (0.55 * l) / (head * this.px)) * head * 0.82,
      0,
    );
  }
  /** Open rectangle in a plane z = const, for a cell. */
  rect(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    z: number,
    c: Ink = INK,
    alpha = 1,
    w = 2,
    seg = this.over,
  ): void {
    this.line([x0, y0, z], [x1, y0, z], c, alpha, w, seg);
    this.line([x1, y0, z], [x1, y1, z], c, alpha, w, seg);
    this.line([x1, y1, z], [x0, y1, z], c, alpha, w, seg);
    this.line([x0, y1, z], [x0, y0, z], c, alpha, w, seg);
  }
  /** Ring that marks a sphere, always seen as a circle of the same size on the screen. */
  ring(p: P3, r: number, c: Ink = INK, alpha = 1, w = 1.8): void {
    const n = 28;
    for (let i = 0; i < n; i++) {
      const s = (2 * Math.PI * i) / n,
        t = (2 * Math.PI * (i + 1)) / n;
      this.over.add(
        p[0] + r * Math.cos(s),
        p[1] + r * Math.sin(s),
        p[2],
        p[0] + r * Math.cos(t),
        p[1] + r * Math.sin(t),
        p[2],
        c,
        alpha,
        alpha,
        w,
      );
    }
  }
  /** Polyline through points. */
  path(p: P3[], c: Ink = INK, alpha = 1, w = 2, seg = this.over): void {
    for (let i = 1; i < p.length; i++) this.line(p[i - 1], p[i], c, alpha, w, seg);
  }
}
