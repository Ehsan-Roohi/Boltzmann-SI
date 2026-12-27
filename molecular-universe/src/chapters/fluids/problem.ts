import * as THREE from 'three';
import type { App } from '../../app/app';
import type { Badge, Level, Region } from '../../app/chapter';
import type { Pose } from '../../engine/rig';
import type { Plot } from '../../ui/plot';
import type { LabelHandle } from '../../engine/stage';
import { C } from '../../engine/colors';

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

export abstract class Problem {
  plots: Plot[] = [];
  rate = 1;
  root!: THREE.Group;
  private labs: Record<string, LabelHandle> = {};
  constructor(
    readonly app: App,
    readonly refresh: () => void,
  ) {}
  abstract readonly name: string;
  abstract readonly text: Record<Level, string>;
  abstract badge(): Badge;
  abstract rows(): Row[];
  abstract panel(): HTMLElement[];
  abstract pose(narrow: boolean): Pose;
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
  protected tag(k: string, html: string, x: number, y: number, z: number, cls = ''): LabelHandle {
    let l = this.labs[k];
    if (!l || !l.el.isConnected) {
      l = this.labs[k] = this.app.stage.label(html, new THREE.Vector3(x, y, z), cls);
      l.el.dataset.k = html;
    }
    if (l.el.dataset.k !== html) {
      l.el.innerHTML = html;
      l.el.dataset.k = html;
    }
    l.at.set(x, y, z);
    l.show = html !== '';
    return l;
  }
  clearTags(): void {
    for (const k in this.labs) this.labs[k].remove();
    this.labs = {};
  }
}
export const INK = [0.93, 0.96, 0.98],
  LINE = [0.62, 0.72, 0.84];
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
