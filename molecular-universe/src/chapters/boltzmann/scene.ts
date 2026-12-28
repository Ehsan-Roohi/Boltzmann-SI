/** What the scenes of the chapter on the Boltzmann equation have in common. */
import type * as THREE from 'three';
import type { App } from '../../app/app';
import { Pen } from '../../app/pen';
import type { Plot } from '../../ui/plot';
import { clear, h } from '../../ui/dom';
import type { Badge } from '../../app/chapter';
import { C, hex } from '../../engine/colors';

/** The two pictures of every scene: above, where the molecules are; below, how they move. */
export const TOP = { x: 4.6, y0: 1.9, y1: 4.1, z: 1.1 };
export const MID = (TOP.y0 + TOP.y1) / 2;
/** Middle and half height of the lower picture while it stands upright. */
export const LOW = { y: -1.62, r: 2.4 };
/** Middle of the lower picture when it is laid back and carries hills. */
export const BACK_Y = -2.0;
export const GAIN = hex(C.gain),
  LOSS = hex(C.loss),
  HOT = hex(C.hot),
  COLD = hex(C.cold);

export interface Host {
  app: App;
  root: THREE.Group;
  /** speed of time chosen by the reader */
  rate: number;
  playing: boolean;
  /** put a plot into the list that is exported */
  plot(p: Plot): HTMLElement;
  /** build the instruments again */
  refresh(): void;
}
/** One experiment with several views. A step of an explanation chooses the view. */
export abstract class Scene {
  readonly pen: Pen;
  /** time since the view was opened, in seconds that follow the play button */
  protected t = 0;
  mode = '';
  constructor(protected host: Host) {
    this.pen = new Pen(host.app);
  }
  protected get app(): App {
    return this.host.app;
  }
  /** Show a view. */
  open(mode: string): void {
    this.mode = mode;
    this.t = 0;
  }
  again(): void {
    this.t = 0;
  }
  abstract badge(): Badge;
  abstract frame(dt: number): void;
  /** instruments for the present view */
  abstract panel(): (HTMLElement | null)[];
  /** numbers and plots, several times per second */
  ui(): void {}
  tap(_ray: THREE.Ray): void {}
  clock(): string {
    return '';
  }
  parameters(): Record<string, number | string | boolean> {
    return {};
  }
  leave(): void {
    this.pen.clear();
    this.pen.begin();
    this.pen.end();
  }
}

/** Bars for what comes in (green, to the right) and what goes out (red, to the left). */
export class Balance {
  el = h('div', { class: 'bal' });
  private max = 1e-9;
  /** rows: name, in, out; the last row shows only the difference when sum is set */
  set(rows: { name: string; up: number; down: number; text: string; sum?: boolean }[], keep = false): void {
    const m = Math.max(1e-9, ...rows.map((r) => Math.max(Math.abs(r.up), Math.abs(r.down))));
    this.max = keep ? Math.max(this.max * 0.995, m) : m;
    clear(this.el).append(
      ...rows.map((r) => {
        const a = (50 * Math.abs(r.down)) / this.max,
          b = (50 * Math.abs(r.up)) / this.max;
        return h(
          'div',
          { class: `r${r.sum ? ' sum' : ''}` },
          h('span', null, r.name),
          h(
            'span',
            { class: 'b' },
            h('i', { style: `background:var(--loss);width:${a}%;left:${50 - a}%` }),
            h('i', { style: `background:var(--gain);width:${b}%;left:50%` }),
          ),
          h('span', { class: 'v' }, r.text),
        );
      }),
    );
  }
}
/** A signed number with a real minus sign. */
export const sgn = (v: number, d = 0): string => {
  const s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : `${v < 0 ? '−' : '+'}${s}`;
};
/** Rise from 0 to 1 between a and b with soft ends. */
export const ramp = (t: number, a: number, b: number): number => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
