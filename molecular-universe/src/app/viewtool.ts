import * as THREE from 'three';
import { h, fmt } from '../ui/dom';
import { button, buttons, choice, group, slider, toggle, type Control } from '../ui/controls';
import { Segments } from '../engine/segments';
import { SHARED } from '../engine/cloud';
import type { App } from './app';
import type { Region } from './chapter';

type Axis = 'face' | 'z' | 'x' | 'y';
const LINE = [0.66, 0.76, 0.86];

/** Camera modes, slices, exploded views and layers. They act on the shared molecules and lines, so they work in every chapter. */
export class ViewTool {
  readonly el: HTMLElement;
  private frames = new Segments(1200, { order: 4 });
  private cut = { on: false, axis: 'face' as Axis, at: 0, thick: 0.22 };
  private pull = 0;
  private shown = 0;
  private last: Region | null = null;
  private cFly: { set: (v: 'orbit' | 'fly', s?: boolean) => void; el: HTMLElement };
  private cOn: { set: (v: boolean, s?: boolean) => void; el: HTMLElement };
  private cAt: Control;
  private cThick: Control;
  private cPull: Control;
  private cutBox: HTMLElement;
  private pullBox: HTMLElement;
  private note: HTMLElement;
  private hint: HTMLElement;
  private pad: HTMLElement;
  private tick = 0;
  private layers: { set: (v: boolean, s?: boolean) => void }[] = [];

  constructor(readonly app: App) {
    const rig = app.stage.rig,
      coarse = matchMedia('(pointer: coarse)').matches;
    this.hint = h(
      'p',
      { class: 'hint' },
      coarse
        ? 'Drag to look around. Hold the buttons at the lower left to move.'
        : 'W and S move forwards and back, A and D sideways, E and Q up and down. Drag to look, scroll to change speed. Escape ends the flight.',
    );
    this.cFly = choice<'orbit' | 'fly'>({
      label: 'Camera',
      options: [
        { id: 'orbit', label: 'Around the scene' },
        { id: 'fly', label: 'Free flight' },
      ],
      value: 'orbit',
      on: (v) => this.fly(v === 'fly'),
    });
    this.cOn = toggle({
      label: 'Show only a slice',
      value: false,
      on: (v) => {
        this.cut.on = v;
        this.sync();
      },
    });
    const ax = choice<Axis>({
      options: [
        { id: 'face', label: 'Facing you' },
        { id: 'z', label: 'Front' },
        { id: 'x', label: 'Side' },
        { id: 'y', label: 'Top' },
      ],
      value: 'face',
      on: (v) => {
        this.cut.axis = v;
      },
    });
    this.cAt = slider({
      label: 'Position',
      min: -1,
      max: 1,
      value: 0,
      step: 0.01,
      format: (v) => this.len(v * this.half()),
      on: (v) => {
        this.cut.at = v;
      },
    });
    this.cThick = slider({
      label: 'Thickness',
      min: 0.02,
      max: 1,
      value: this.cut.thick,
      log: true,
      format: (v) => this.len(v * 2 * this.half()),
      on: (v) => {
        this.cut.thick = v;
      },
    });
    this.cutBox = h('div', { class: 'sub' }, ax.el, this.cAt.el, this.cThick.el);
    this.cPull = slider({
      label: 'Pull the box apart',
      min: 0,
      max: 1,
      value: 0,
      step: 0.01,
      format: (v) => (v < 0.005 ? 'together' : `${Math.round(v * 100)} %`),
      on: (v) => this.setPull(v),
    });
    this.pullBox = h('div', null, this.cPull.el);
    this.note = h('p', { class: 'hint' });
    const L = (label: string, on: (v: boolean) => void) => {
      const t = toggle({ label, value: true, on });
      this.layers.push(t);
      return t.el;
    };
    const w = app.world;
    this.el = h(
      'section',
      { class: 'viewbox', 'aria-label': 'View' },
      h('button', { class: 'btn x', type: 'button', onclick: () => this.open(false) }, 'Close'),
      group(null, this.cFly.el, this.hint),
      group('Look inside', this.cOn.el, this.cutBox, this.pullBox, this.note),
      group(
        'Layers',
        L('Particles', (v) => {
          w.cloud.mesh.visible = v;
        }),
        L('Lines, vectors and frames', (v) => {
          w.lines.mesh.visible = w.over.mesh.visible = v;
        }),
        L('Labels', (v) => {
          app.stage.labelsOn = v;
        }),
        L('Shaft of light', (v) => {
          SHARED.uShaft.value = v ? 1 : 0;
          this.beam = v;
        }),
      ),
      group(null, buttons(button('Reset the view', () => this.reset(true)))),
    );
    const key = (k: string, t: string, cls: string) => {
      const b = h('button', { type: 'button', class: cls, 'aria-label': t, title: t }, h('i'));
      const on = (e: Event) => {
          e.preventDefault();
          rig.steer(k, true);
        },
        off = () => rig.steer(k, false);
      b.addEventListener('pointerdown', on);
      for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, off);
      return b;
    };
    this.pad = h(
      'div',
      { class: 'pad' },
      key('w', 'Forwards', 'f'),
      key('a', 'Left', 'l'),
      key('s', 'Back', 'b'),
      key('d', 'Right', 'r'),
    );
    app.stage.root.add(this.frames.mesh);
    this.sync();
  }
  beam = true;
  mount(root: HTMLElement): void {
    root.append(this.el, this.pad);
  }
  get isOpen(): boolean {
    return this.app.root.classList.contains('viewing');
  }
  open(on: boolean): void {
    this.app.root.classList.toggle('viewing', on);
    if (on) {
      if (this.app.root.classList.contains('shut')) {
        this.app.root.classList.remove('shut');
        this.app.layout();
      }
      this.sync();
      (this.el.querySelector('.x') as HTMLElement).focus({ preventScroll: true });
    }
  }
  fly(on: boolean): void {
    this.app.stage.rig.fly(on);
    this.cFly.set(on ? 'fly' : 'orbit', true);
    this.app.root.classList.toggle('flying', on);
    this.sync();
  }
  get flying(): boolean {
    return this.app.stage.rig.mode === 'fly';
  }
  /** Put everything back, on request and when the chapter changes. */
  reset(layers = false): void {
    if (this.flying) this.fly(false);
    this.cFly.set('orbit', true);
    this.app.root.classList.remove('flying');
    this.cut.on = false;
    this.cut.at = 0;
    this.cOn.set(false, true);
    this.cAt.set(0, true);
    this.setPull(0);
    this.cPull.set(0, true);
    if (layers) {
      for (const l of this.layers) l.set(true, true);
      const w = this.app.world;
      w.cloud.mesh.visible = w.lines.mesh.visible = w.over.mesh.visible = true;
      this.app.stage.labelsOn = true;
      SHARED.uShaft.value = 1;
      this.beam = true;
    }
    this.sync();
  }
  /** Pull the scene apart from a step of an explanation. */
  pullTo(v: number): void {
    if (v === this.pull) return;
    this.cPull.set(v, true);
    this.setPull(v);
  }
  private setPull(v: number): void {
    const c = this.app.current,
      r = this.app.stage.rig,
      f = (q: number) => 1 + 0.7 * q;
    if (c?.onPull(v)) {
      this.pull = v;
      return;
    }
    if (r.mode === 'orbit' && r.min < r.max)
      r.dist = Math.min(r.max, Math.max(r.min, (r.dist * f(v)) / f(this.pull)));
    this.pull = v;
  }
  private half(): number {
    const r = this.last;
    if (!r) return 5;
    const d = [0, 1, 2].map((k) => (r.max[k] - r.min[k]) / 2);
    return this.cut?.axis === 'x'
      ? d[0]
      : this.cut?.axis === 'y'
        ? d[1]
        : this.cut?.axis === 'z'
          ? d[2]
          : Math.max(...d);
  }
  private len(v: number): string {
    const u = this.last?.unit;
    return u ? `${fmt(v * u.per, 2)} ${u.name}` : `${Math.round((100 * v) / (2 * this.half()))} %`;
  }
  /** Show what the present scene allows. */
  sync(): void {
    const c = this.app.current,
      r = (this.last = c?.region() ?? null),
      own = !!c && c.onPull(this.pull),
      cells = !!r?.n && r.n[0] * r.n[1] * r.n[2] > 1;
    this.cutBox.style.display = this.cut.on && r ? '' : 'none';
    this.cOn.el.style.display = r ? '' : 'none';
    this.pullBox.style.display = r && (cells || own) ? '' : 'none';
    const lab = this.pullBox.querySelector('label');
    if (lab) lab.textContent = r?.pull ?? 'Pull the box apart';
    this.note.textContent = r
      ? ''
      : 'This view has nothing to cut open. The slice and the exploded view appear where a box of molecules is on the screen.';
    this.hint.style.display = this.flying ? '' : 'none';
    if (r && this.cut.on) {
      this.cAt.set(this.cut.at, true);
      this.cThick.set(this.cut.thick, true);
    }
  }
  frame(dt: number): void {
    const c = this.app.current;
    if (++this.tick % 20 === 0 && this.isOpen) {
      const had = this.last;
      const r = c?.region() ?? null;
      if (!!r !== !!had || (r && had && JSON.stringify(r) !== JSON.stringify(had))) this.sync();
    }
    const r = this.isOpen || this.cut.on || this.pull > 0 || this.shown > 0 ? (c?.region() ?? null) : null;
    if (!this.beam) SHARED.uShaft.value = 0;
    const U = SHARED.uCut.value,
      N = SHARED.uCutN.value;
    if (this.cut.on && r) {
      const mid = new THREE.Vector3((r.min[0] + r.max[0]) / 2, (r.min[1] + r.max[1]) / 2, (r.min[2] + r.max[2]) / 2);
      if (this.cut.axis === 'face') this.app.stage.camera.getWorldDirection(N).negate();
      else N.set(this.cut.axis === 'x' ? 1 : 0, this.cut.axis === 'y' ? 1 : 0, this.cut.axis === 'z' ? 1 : 0);
      const H = this.half(),
        s = mid.dot(N) + this.cut.at * H,
        t = this.cut.thick * H;
      U.set(s - t, s + t, 1);
    } else U.set(-1e9, 1e9, 0);
    const own = !!c && this.pull > 0 && c.onPull(this.pull),
      goal = r?.n && !own ? this.pull : 0;
    this.shown += (goal - this.shown) * (1 - Math.exp(-dt / 0.12));
    if (Math.abs(goal - this.shown) < 0.002) this.shown = goal;
    const P = SHARED.uPull.value,
      F = this.frames;
    F.clear();
    if (this.shown > 0 && r?.n) {
      const n = r.n,
        g = 0.75 * this.shown;
      P.set(n[0] > 1 ? g : 0, n[1] > 1 ? g : 0, n[2] > 1 ? g : 0);
      SHARED.uPullA.value.set(...r.min);
      SHARED.uPullB.value.set(...r.max);
      SHARED.uPullN.value.set(...n);
      const a = Math.min(1, this.shown * 8) * 0.55;
      for (const b of r.boxes ?? [r]) {
        const e = [0, 1, 2].map((k) => (b.max[k] - b.min[k]) / (r.boxes && n[k] === 1 ? 1 : n[k]));
        for (let i = 0; i < n[0]; i++)
          for (let j = 0; j < n[1]; j++)
            for (let k = 0; k < n[2]; k++)
              F.box(
                b.min[0] + i * e[0],
                b.min[1] + j * e[1],
                b.min[2] + k * e[2],
                b.min[0] + (i + 1) * e[0],
                b.min[1] + (j + 1) * e[1],
                b.min[2] + (k + 1) * e[2],
                LINE,
                a,
                1.1,
                true,
              );
      }
    } else P.set(0, 0, 0);
    F.commit();
  }
}
