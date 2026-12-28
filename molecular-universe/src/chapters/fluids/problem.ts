import type * as THREE from 'three';
import type { App } from '../../app/app';
import type { Badge, Region } from '../../app/chapter';
import { INK, LINE, type P3, type Pen } from '../../app/pen';
import type { Plot } from '../../ui/plot';
import { C, hex } from '../../engine/colors';

export { INK, LINE };
/** The six ways of describing the same gas, in the order from molecules to equations. */
export type Method = 'md' | 'dsmc' | 'boltz' | 'kin' | 'ns' | 'ai';
export const METHOD: Record<Method, { name: string; color: string; dash?: boolean }> = {
  md: { name: 'Molecular dynamics', color: C.md },
  dsmc: { name: 'DSMC', color: C.dsmc },
  boltz: { name: 'Boltzmann equation', color: C.boltz },
  kin: { name: 'Kinetic model', color: C.boltz, dash: true },
  ns: { name: 'Navier–Stokes', color: C.ns },
  ai: { name: 'Neural network', color: C.ai, dash: true },
};
/** Where the numbers of a method come from in this problem. An empty origin means that it is not available here, with the reason. */
export interface Row {
  m: Method;
  how: string;
  note: string;
  value?: string;
}
/** Where the camera looks, and the size of what has to be seen, in scene units. */
export interface Shot {
  at: P3;
  yaw: number;
  pitch: number;
  w: number;
  h: number;
}
/** Values that follow each other by themselves until the reader takes over. */
export interface Tries<T> {
  list: T[];
  every: number;
  k: number;
  t: number;
}

/** One flow. A is what a step of the explanation can ask for. */
export abstract class Problem<A = unknown> {
  plots: Plot[] = [];
  rate = 1;
  root!: THREE.Group;
  constructor(
    readonly app: App,
    readonly pen: Pen,
    /** something in the table of the methods or in the badge has changed */
    readonly refresh: () => void,
    /** the picture has a new shape: look at it again */
    readonly aim: () => void,
  ) {}
  abstract readonly name: string;
  /** Prepare what a step of the explanation is about. */
  abstract ask(o: A): void;
  abstract badge(): Badge;
  abstract rows(): Row[];
  abstract panel(): HTMLElement[];
  abstract shot(narrow: boolean): Shot;
  abstract frame(dt: number, playing: boolean): void;
  ui(): void {}
  start(): void {}
  stop(): void {}
  reset(): void {
    this.start();
  }
  parameters(): Record<string, number | string | boolean> {
    return {};
  }
  clock(): string {
    return '';
  }
  region(): Region | null {
    return null;
  }
  /** A click or a tap on the scene. */
  tap(_x: number, _y: number): void {}
}

/** A small diagram drawn into the scene, in line with the gas above it. */
export class Chart {
  constructor(
    private pen: Pen,
    /** place in the scene: left, right, bottom, top, depth */
    readonly at: [number, number, number, number, number],
    /** values at these borders */
    readonly of: [number, number, number, number],
  ) {}
  X(v: number): number {
    const [a, b] = this.at;
    return a + ((v - this.of[0]) / (this.of[1] - this.of[0])) * (b - a);
  }
  Y(v: number): number {
    const [, , a, b] = this.at;
    return a + ((v - this.of[2]) / (this.of[3] - this.of[2])) * (b - a);
  }
  p(x: number, y: number): P3 {
    return [this.X(x), this.Y(y), this.at[4]];
  }
  /** Base line with ticks; labels below it. */
  axis(key: string, ticks: [number, string][], name: string, o: { left?: boolean } = {}): void {
    const { pen } = this,
      [a, b, c, , z] = this.at,
      l = 5 * pen.px;
    pen.line([a, c, z], [b, c, z], LINE, 0.75, 1.3);
    for (const [v, t] of ticks) {
      const x = this.X(v);
      pen.line([x, c, z], [x, c - l, z], LINE, 0.75, 1.3);
      if (t) pen.text(`${key}t${v}`, t, [x, c, z], 'ax', { dy: 14 });
    }
    if (name)
      pen.text(`${key}n`, name, [o.left ? a : (a + b) / 2, c, z], 'ax', { dy: 31, align: o.left ? 'l' : 'c' });
  }
  curve(
    x: ArrayLike<number>,
    y: ArrayLike<number>,
    color: ArrayLike<number> | string,
    w = 2.4,
    o: { dash?: boolean; alpha?: number } = {},
  ): void {
    const c = typeof color === 'string' ? hex(color) : color,
      [x0, x1] = this.of,
      n = x.length;
    let last: P3 | null = null,
      run = 0;
    for (let i = 0; i < n; i++) {
      if (x[i] < x0 || x[i] > x1 || !Number.isFinite(y[i])) {
        last = null;
        continue;
      }
      const q = this.p(x[i], y[i]);
      if (last) {
        const l = Math.hypot(q[0] - last[0], q[1] - last[1]);
        // dashes of 7 and gaps of 5 pixels, carried over from one piece to the next
        if (!o.dash || run % (12 * this.pen.px) < 7 * this.pen.px) this.pen.line(last, q, c, o.alpha ?? 1, w);
        run += l;
      }
      last = q;
    }
  }
  dots(x: ArrayLike<number>, y: ArrayLike<number>, color: ArrayLike<number> | string, size = 5): void {
    const c = typeof color === 'string' ? hex(color) : color,
      [x0, x1] = this.of,
      d = (size / 2) * this.pen.px;
    for (let i = 0; i < x.length; i++) {
      if (x[i] < x0 || x[i] > x1 || !Number.isFinite(y[i])) continue;
      const q = this.p(x[i], y[i]);
      this.pen.line([q[0] - d, q[1], q[2]], [q[0] + d, q[1], q[2]], c, 1, size);
    }
  }
}
/** A word in the colour of the curve that it names. */
export const ink = (color: string, t: string): string => `<b style="color:${color}">${t}</b>`;

/** Linear interpolation in a table with increasing x. */
export function lerp(X: ArrayLike<number>, Y: ArrayLike<number>, x: number): number {
  const n = X.length;
  if (x <= X[0]) return Y[0];
  if (x >= X[n - 1]) return Y[n - 1];
  let a = 0,
    b = n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (X[m] <= x) a = m;
    else b = m;
  }
  const t = (x - X[a]) / (X[b] - X[a]);
  return Y[a] + t * (Y[b] - Y[a]);
}
export const files: Record<string, Promise<unknown>> = {};
export const json = <T>(f: string): Promise<T> =>
  (files[f] ??= fetch(`./data/${f}`).then((r) => {
    if (!r.ok) throw new Error(f);
    return r.json();
  })) as Promise<T>;
/** A binary data file next to the page; loaded once and kept. */
export const bin = (f: string): Promise<ArrayBuffer> =>
  (files[f] ??= fetch(`./data/${f}`).then((r) => {
    if (!r.ok) throw new Error(f);
    return r.arrayBuffer();
  })) as Promise<ArrayBuffer>;
