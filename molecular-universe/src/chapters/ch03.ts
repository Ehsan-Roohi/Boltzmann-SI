/** Chapter 3. The Maxwell–Boltzmann distribution: molecules in space, sorted by speed, or placed by velocity. */
import * as THREE from 'three';
import { Chapter, type Level, type Region, type TourStep } from '../app/chapter';
import { GasBox } from '../app/gasbox';
import { SPEED, C } from '../engine/colors';
import {
  choice,
  colorbar,
  group,
  readout,
  select,
  slider,
  toggle,
  buttons,
  button,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { fmt, int } from '../ui/dom';
import { KB, ATM } from '../physics/constants';
import { GASES, dHS, cMostProbable, cMean, cRms, type Gas } from '../physics/gases';
import { speedPdf } from '../physics/maxwell';
import { IsotropicBoltzmann } from '../physics/isotropic';
import type { LabelHandle } from '../engine/stage';
import { SHARED } from '../engine/cloud';

type Start = 'maxwell' | 'mono' | 'two' | 'beams';
type Arr = 'space' | 'hist' | 'velocity';
const NB = 44;

/** Chapter 3: the speed distribution, made of the molecules themselves. */
export class MaxwellChapter extends Chapter {
  readonly id = 'maxwell-boltzmann';
  readonly title = 'The Maxwell–Boltzmann distribution';
  readonly short = 'Speeds';
  readonly blurb =
    'Every molecule has its own speed. Collisions reshuffle them all the time, and yet the overall distribution settles into one law.';
  readonly story: Record<Level, string> = {
    1: `Not all molecules move equally fast. Blue ones are slow, white ones are average, amber ones are fast.

Choose **By speed** and the molecules leave the box and stack up by how fast they are. The stack is the distribution: nothing is drawn except the molecules.

Now start them all with exactly the same speed. Within a few collisions each, chance has rebuilt the same smooth hill. It always comes back to it.`,
    2: `In equilibrium the fraction of molecules with speed near $c$ is

$$F(c)=4\\pi c^2\\left(\\frac{m}{2\\pi kT}\\right)^{3/2}e^{-mc^2/2kT}.$$

Three speeds describe it: the most probable $c_{mp}=\\sqrt{2kT/m}$, the mean $\\bar c=\\sqrt{8kT/\\pi m}$ and the root-mean-square $c_{rms}=\\sqrt{3kT/m}$. The mean kinetic energy, $\\tfrac32kT$, does not depend on the gas. Heavier molecules are slower in just the right proportion.

Start away from equilibrium and watch how many collisions per molecule are needed. It is a small number, and it does not depend on the density.`,
    3: `The histogram comes from molecular dynamics. The amber curve is the Maxwellian. The cyan curve is a **deterministic solution of the Boltzmann equation** for the same hard-sphere gas and the same initial state, solved while you watch. For an isotropic $f$ the collision integral reduces to

$$Q(\\varepsilon_1)=\\frac{8\\pi^2d^2}{v_1}\\iint \\min(v_1,v_2,v_3,v_4)\\,[f_3f_4-f_1f_2]\\,d\\varepsilon_3\\,d\\varepsilon_4 ,$$

with $\\varepsilon=v^2/2$ and $\\varepsilon_2=\\varepsilon_3+\\varepsilon_4-\\varepsilon_1$. On a uniform energy grid this conserves number and energy to round-off.

Molecular dynamics makes no assumption of molecular chaos. That it follows the Boltzmann curve, up to $1/\\sqrt N$ noise, is a result. The tail fills last.`,
  };
  private gas!: GasBox;
  private g: Gas = GASES.N2;
  private T = 293.15;
  private p = ATM;
  private m = 1;
  private start: Start = 'maxwell';
  private arr: Arr = 'space';
  private rate = 60;
  private playing = true;
  private mag = 2.6;
  private w = 0;
  private pos!: Float32Array;
  private binOf!: Int16Array;
  private iso: IsotropicBoltzmann | null = null;
  private isoLag = 0;
  private tUI = 0;
  private R: Record<string, Readout> = {};
  private plot!: Plot;
  private pH!: Plot;
  private Hs: { t: number[]; h: number[]; b: number[] } = { t: [], h: [], b: [] };
  private col = { n: 6, dz: 0.2 };
  private labels: LabelHandle[] = [];
  private cT!: Control;
  private cM!: Control;
  private cP!: Control;
  private arrC!: { set: (v: Arr, s?: boolean) => void };
  private stC!: { set: (v: Start, s?: boolean) => void };
  private avg = new Float64Array(NB);
  private avgN = 0;
  private smooth = false;
  private bar: HTMLElement | null = null;

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    step: () => {
      this.playing = false;
      this.advance(2);
    },
    stepTitle: 'Advance 2 ps',
    rate: {
      min: 2,
      max: 400,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `1 s shows ${fmt(v, 2)} ps`,
    },
    clock: () => (this.gas ? `${fmt(this.gas.md.time, 3)} ps` : ''),
  };
  tour: TourStep[] = [
    {
      say: 'Here is a small volume of nitrogen at room temperature. Slow molecules are blue, average ones white, fast ones amber.',
      do: () => {
        this.setStart('maxwell');
        this.setArr('space');
      },
      pose: { yaw: 0.6, pitch: 0.28, dist: 17 },
    },
    {
      say: 'Let them sort themselves by speed. Each sphere is still one molecule. After a collision it moves to another column, and the shape stays.',
      do: () => this.setArr('hist'),
      pose: { yaw: 0.16, pitch: 0.2, dist: 19 },
    },
    {
      say: 'Now give every molecule exactly the same speed and let them collide. After about one collision each the order is gone. After four or five, Maxwell’s law has returned.',
      do: () => {
        this.setStart('mono');
        this.setArr('hist');
        this.rate = 45;
        this.app.syncRate();
        this.playing = true;
      },
    },
    {
      say: 'The same molecules placed by their velocity, not their position. In equilibrium they form a round cloud with no preferred direction, dense in the middle.',
      do: () => {
        this.setStart('maxwell');
        this.setArr('velocity');
      },
      pose: { yaw: 0.7, pitch: 0.35, dist: 18 },
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    r.min = 4;
    r.max = 45;
    r.flyTo({ target: [0, 0, 0], yaw: 0.6, pitch: 0.28, dist: 17 }, 1.4);
    this.w = this.arr === 'space' ? 0 : 1;
    this.build();
    const R = (this.R = {
      mp: readout('Most probable', 'm/s', { sym: 'c_{mp}' }),
      me: readout('Mean', 'm/s', { sym: '\\bar c' }),
      rm: readout('Root mean square', 'm/s', { sym: 'c_{rms}' }),
      ke: readout('Mean kinetic energy', '× 10⁻²¹ J', { sym: '\\tfrac32kT' }),
      nc: readout('Collisions per molecule'),
    });
    this.plot = new Plot({
      title: 'Speed distribution',
      x: { label: 'Speed (m/s)', min: 0 },
      y: { label: 'Probability per m/s', min: 0 },
      height: 188,
    });
    this.pH = new Plot({
      title: 'Boltzmann’s H on its way to equilibrium',
      x: { label: 'Collisions per molecule', min: 0 },
      y: { label: 'H per molecule, above its minimum' },
      height: 132,
    });
    this.plots.push(this.plot, this.pH);
    this.pH.el.dataset.min = '2';
    const arr = choice<Arr>({
      label: 'Arrange the molecules',
      options: [
        { id: 'space', label: 'In space' },
        { id: 'hist', label: 'By speed' },
        { id: 'velocity', label: 'By velocity' },
      ],
      value: this.arr,
      on: (v) => this.setArr(v),
    });
    this.arrC = arr;
    const st = select<Start>({
      label: 'Start from',
      options: [
        { id: 'maxwell', label: 'Equilibrium' },
        { id: 'mono', label: 'One speed for all' },
        { id: 'two', label: 'Half cold, half hot' },
        { id: 'beams', label: 'Two opposing streams' },
      ],
      value: this.start,
      on: (v) => this.setStart(v),
    });
    this.stC = st;
    this.cT = slider({
      label: 'Temperature',
      sym: 'T',
      min: 80,
      max: 1200,
      value: this.T,
      step: 1,
      format: (v) => `${int(v)} K (${int(v - 273.15)} °C)`,
      on: (v) => {
        const f = Math.sqrt(v / this.T);
        this.T = v;
        this.scaleT(f);
      },
    });
    this.cP = slider({
      label: 'Number density',
      sym: 'n',
      min: 0.1,
      max: 20,
      value: this.p / ATM,
      log: true,
      format: (v) => `${fmt((v * ATM) / (KB * 293.15), 2)} m⁻³`,
      live: false,
      on: (v) => {
        this.p = v * ATM;
        this.reset();
      },
      hint: 'Equal to the density of a gas at 20 °C and 0.1 to 20 atm.',
    });
    this.cM = slider({
      label: 'Molecular mass',
      sym: 'm',
      min: 0.2,
      max: 6,
      value: 1,
      log: true,
      format: (v) => `${fmt(this.g.m * v * 6.02214076e26, 3)} u${Math.abs(v - 1) < 0.01 ? '' : ' (imagined)'}`,
      live: false,
      on: (v) => {
        this.m = Math.abs(v - 1) < 0.03 ? 1 : v;
        this.reset();
      },
    });
    panel.append(
      group(null, arr.el, st.el, buttons(button('Start again', () => this.reset(), 'main'))),
      group(
        null,
        this.plot.el,
        toggle({
          label: 'Average the histogram over time',
          value: false,
          on: (v) => {
            this.smooth = v;
            this.avg.fill(0);
            this.avgN = 0;
          },
        }).el,
      ),
      group('Characteristic speeds', R.mp.el, R.me.el, R.rm.el, R.ke.el, R.nc.el),
      group(
        'The gas',
        select({
          label: 'Species',
          options: ['H2', 'He', 'Ne', 'N2', 'O2', 'Ar', 'CO2', 'Kr', 'Xe'].map((q) => ({
            id: q,
            label: `${GASES[q].name} (${GASES[q].formula})`,
          })),
          value: this.g.id,
          on: (v) => {
            this.g = GASES[v];
            this.m = 1;
            this.cM.set(1, true);
            this.reset();
          },
        }).el,
        this.cT.el,
        this.cP.el,
        this.cM.el,
      ),
      group(null, this.pH.el),
      (this.bar = group(
        'Colour',
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: '0' },
            { p: 1 / 2.4, t: 'mean speed' },
            { p: 1, t: '2.4 × mean' },
          ],
          'Speed of the molecule',
        ),
      )),
    );
    SHARED.uFog0.value = 12;
    this.ui();
  }
  onLevel(): void {
    this.ui();
  }
  private gasEff(): Gas {
    return this.m === 1 ? this.g : { ...this.g, m: this.g.m * this.m, muRef: this.g.muRef * Math.sqrt(this.m) };
  } // the same diameter, another mass
  private build(): void {
    const N = Math.round(this.app.stage.quality.molecules * 0.8),
      g = this.gasEff(),
      kT = KB * this.T * 1e21,
      n = this.p / (KB * 293.15),
      st = this.start;
    this.gas = new GasBox({
      comps: [{ gas: g, x: 1 }],
      T: this.T,
      n,
      N,
      seed: 1 + Math.floor(Math.random() * 1e6),
      velocities: (md) => {
        const s = Math.sqrt(kT / md.m[0]),
          v = [0, 0, 0];
        for (let i = 0; i < N; i++) {
          if (st === 'mono') {
            md.rng.direction(v);
            const c = Math.sqrt(3) * s;
            md.vx[i] = c * v[0];
            md.vy[i] = c * v[1];
            md.vz[i] = c * v[2];
          } else {
            const q = st === 'two' ? (i % 2 ? Math.sqrt(1.8) : Math.sqrt(0.2)) * s : st === 'beams' ? 0.45 * s : s;
            md.vx[i] = q * md.rng.normal();
            md.vy[i] = q * md.rng.normal();
            md.vz[i] = q * md.rng.normal();
            if (st === 'beams') md.vx[i] += (i % 2 ? 1 : -1) * Math.sqrt(3 * (1 - 0.45 ** 2)) * s;
          }
        }
        md.removeDrift();
        md.rescaleTo(kT);
      },
    });
    this.pos = new Float32Array(N * 3);
    this.binOf = new Int16Array(N).fill(-1);
    this.Hs = { t: [], h: [], b: [] };
    this.avg.fill(0);
    this.avgN = 0;
    this.col.n = N > 5000 ? 9 : N > 2500 ? 7 : 5;
    this.layoutHist(true);
    // the deterministic Boltzmann solution for isotropic starts; units nm, ps, kT/m = s^2
    if (st === 'mono' || st === 'two') {
      const s2 = kT / (g.m * 1e27),
        iso = (this.iso = new IsotropicBoltzmann({ N: 72, eMax: 12 * s2, d: this.gas.d[0] })),
        nn = n * 1e-27;
      if (st === 'mono') iso.setMono(Math.sqrt(3 * s2), nn);
      else {
        const M = (v: number, q: number) => Math.exp((-v * v) / (2 * q)) / Math.pow(2 * Math.PI * q, 1.5);
        iso.setFrom((v) => nn * 0.5 * (M(v, 0.2 * s2) + M(v, 1.8 * s2)), nn, 1.5 * s2);
      }
    } else this.iso = null;
    this.badge = {
      kind: 'molecule',
      text: `**Each sphere is one molecule.** ${int(N)} molecules of ${g.name.toLowerCase()} in ${fmt(this.gas.L[0], 3)} nm; drawn ${this.mag} times their true size.`,
    };
    this.app.setBadge(this.badge);
  }
  reset(): void {
    this.build();
    this.ui();
  }
  private setStart(s: Start): void {
    this.start = s;
    this.stC?.set(s, true);
    this.reset();
  }
  private setArr(a: Arr): void {
    this.arr = a;
    this.arrC?.set(a, true);
    for (const l of this.labels) l.remove();
    this.labels = [];
    if (this.pos) this.layoutHist(this.w < 0.02);
    const f = this.app.stage.rig;
    if (a === 'hist') f.flyTo({ yaw: 0.16, pitch: 0.2, dist: this.app.far(19) }, 1.6);
    else if (a === 'velocity') f.flyTo({ yaw: 0.7, pitch: 0.32, dist: this.app.far(18) }, 1.6);
    else f.flyTo({ yaw: 0.6, pitch: 0.28, dist: 17 }, 1.6);
  }
  /** Changing the temperature rescales every velocity: the gas is heated uniformly, not simulated through a wall. */
  private scaleT(f: number): void {
    const md = this.gas.md;
    md.sync();
    for (let i = 0; i < md.n; i++) {
      md.vx[i] *= f;
      md.vy[i] *= f;
      md.vz[i] *= f;
    }
    this.gas.T = this.T;
    const c = cMean(this.gasEff().m, this.T) * 1e-3;
    this.gas.cbar[0] = c;
    md.start();
    if (this.iso) this.iso = null;
    this.avg.fill(0);
    this.avgN = 0;
    this.ui();
  }

  private vmax(): number {
    return 3.1 * cMostProbable(this.gasEff().m, this.T) * 1e-3;
  }
  private hx(b: number): number {
    return -6.6 + (13.2 * (b + 0.5)) / NB;
  }
  private layoutHist(jump: boolean): void {
    const md = this.gas.md,
      N = md.n,
      P = this.pos,
      vm = this.vmax(),
      count = new Int32Array(NB);
    const r = this.unit();
    if (this.arr === 'hist')
      for (let i = 0; i < N; i++) {
        const b = Math.min(NB - 1, Math.floor((this.gas.speed(i) / vm) * NB)),
          q = count[b]++,
          z = q % this.col.n,
          y = Math.floor(q / this.col.n);
        const X = this.hx(b),
          Y = -4.4 + (y + 0.5) * r,
          Z = (z - (this.col.n - 1) / 2) * r;
        if (jump) {
          P[3 * i] = X;
          P[3 * i + 1] = Y;
          P[3 * i + 2] = Z;
        } else {
          P[3 * i] += (X - P[3 * i]) * this.k;
          P[3 * i + 1] += (Y - P[3 * i + 1]) * this.k;
          P[3 * i + 2] += (Z - P[3 * i + 2]) * this.k;
        }
      }
    else {
      const f = 5.2 / vm;
      for (let i = 0; i < N; i++) {
        const X = md.vx[i] * f,
          Y = md.vy[i] * f,
          Z = md.vz[i] * f;
        if (jump) {
          P[3 * i] = X;
          P[3 * i + 1] = Y;
          P[3 * i + 2] = Z;
        } else {
          P[3 * i] += (X - P[3 * i]) * this.k;
          P[3 * i + 1] += (Y - P[3 * i + 1]) * this.k;
          P[3 * i + 2] += (Z - P[3 * i + 2]) * this.k;
        }
      }
    }
  }
  private k = 0.15;
  /** edge of one molecule in the stacked histogram, chosen so that the peak column fills the view */
  private unit(): number {
    const N = this.gas.md.n,
      peak = (0.83 / 3.1) * (3.1 / NB) * 3.1 * N * 0.323 * 3.1;
    return Math.min(0.29, (9.0 * this.col.n) / Math.max(40, (N * 0.8302 * 3.1) / NB)) * (peak > 0 ? 1 : 1);
  }

  private advance(dt: number): void {
    this.gas.advance(dt);
    if (this.iso) {
      this.isoLag += dt;
      const lim = 0.035 / (this.gas.rate(0) || 1);
      let g = 0;
      while (this.isoLag > lim && g++ < 6) {
        this.iso.step(lim);
        this.isoLag -= lim;
      }
      if (this.isoLag > 12 * lim) this.isoLag = 12 * lim;
    }
  }
  frame(dt: number): void {
    if (this.playing) this.advance(this.rate * dt);
    const g = this.gas,
      w = this.app.world,
      N = g.N;
    this.w += ((this.arr === 'space' ? 0 : 1) - this.w) * (1 - Math.exp(-dt / 0.42));
    if (this.w < 0.002 && this.arr === 'space') this.w = 0;
    if (this.w > 0.998 && this.arr !== 'space') this.w = 1;
    this.k = 1 - Math.exp(-dt / 0.16);
    g.write(w, 'speed', this.mag);
    w.lines.clear();
    if (this.w > 0) {
      if (this.arr !== 'space') this.layoutHist(false);
      const P = this.pos,
        q = this.w,
        r = this.arr === 'velocity' ? 0.06 : this.unit() * 0.5;
      for (let i = 0; i < N; i++) {
        const k = 4 * i;
        for (let j = 0; j < 3; j++) w.tp[k + j] += (P[3 * i + j] - w.tp[k + j]) * q;
        w.tp[k + 3] += (r - w.tp[k + 3]) * q;
      }
    }
    if (this.w < 1) this.gas.frameLines(w, 0.5 * (1 - this.w));
    if (this.w > 0.02 && this.arr === 'hist') this.histLines();
    if (this.w > 0.02 && this.arr === 'velocity') this.velLines();
    w.commit(dt, N);
    w.lines.commit();
    this.tUI += dt;
    if (this.tUI > 0.1) {
      this.tUI = 0;
      this.ui();
    }
  }
  private histLines(): void {
    const w = this.app.world,
      a = this.w,
      vm = this.vmax(),
      g = this.gasEff(),
      s2 = (KB * this.T) / g.m,
      N = this.gas.N,
      r = this.unit(),
      z = (this.col.n * r) / 2 + 0.06,
      Y = (c: number, pdf: number) => -4.4 + ((pdf * ((vm * 1000) / NB) * N) / this.col.n) * r;
    const X = (c: number) => -6.6 + (13.2 * c) / vm;
    const amb = [0.93, 0.62, 0.17],
      cy = [0.27, 0.75, 0.9],
      ink = [0.75, 0.83, 0.91];
    w.lines.add(-6.8, -4.42, z, 6.8, -4.42, z, ink, 0.6 * a, 0.6 * a, 1.3);
    let p: number[] | null = null;
    for (let i = 0; i <= 90; i++) {
      const c = (vm * i) / 90,
        q = [X(c), Y(c, speedPdf(c * 1000, s2)), z];
      if (p) w.lines.add(p[0], p[1], p[2], q[0], q[1], q[2], amb, a, a, 3);
      p = q;
    }
    if (this.iso && this.app.level.value === 3) {
      p = null;
      const nn = this.iso.density();
      for (let i = 0; i < this.iso.N; i++) {
        const c = this.iso.v[i];
        if (c > vm) break;
        const q = [X(c), Math.min(6.5, Y(c, this.iso.speedPdf(i, nn) / 1000)), z + 0.03];
        if (p) w.lines.add(p[0], p[1], p[2], q[0], q[1], q[2], cy, a, a, 2.4);
        p = q;
      }
    }
    if (!this.labels.length) {
      const L = (html: string, x: number, y: number, c = 'dim') =>
        this.labels.push(this.app.stage.label(html, new THREE.Vector3(x, y, z), c));
      for (let v = 0; v <= vm * 1000; v += this.tick(vm * 1000)) L(int(v), X(v / 1000), -4.75);
      L('Speed (m/s)', 0, -5.2);
    }
  }
  private tick(v: number): number {
    const p = Math.pow(10, Math.floor(Math.log10(v / 4))),
      f = v / 4 / p;
    return (f < 1.5 ? 1 : f < 3.5 ? 2 : 5) * p;
  }
  private velLines(): void {
    const w = this.app.world,
      a = this.w,
      R = 5.4,
      ink = [0.75, 0.83, 0.91],
      f = 5.2 / this.vmax(),
      c = cMostProbable(this.gasEff().m, this.T) * 1e-3 * f;
    w.lines.add(-R, 0, 0, R, 0, 0, ink, 0.6 * a, 0.6 * a, 1.2);
    w.lines.add(0, -R, 0, 0, R, 0, ink, 0.6 * a, 0.6 * a, 1.2);
    w.lines.add(0, 0, -R, 0, 0, R, ink, 0.6 * a, 0.6 * a, 1.2);
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 64; i++) {
        const t = (i / 64) * 6.2832,
          u = ((i + 1) / 64) * 6.2832,
          q = (s: number) =>
            k === 0
              ? [c * Math.cos(s), c * Math.sin(s), 0]
              : k === 1
                ? [c * Math.cos(s), 0, c * Math.sin(s)]
                : [0, c * Math.cos(s), c * Math.sin(s)],
          A = q(t),
          B = q(u);
        w.lines.add(A[0], A[1], A[2], B[0], B[1], B[2], [0.95, 0.65, 0.25], 0.75 * a, 0.75 * a, 1.5);
      }
    if (!this.labels.length) {
      const L = (s: string, x: number, y: number, z: number, cl = '') =>
        this.labels.push(this.app.stage.label(s, new THREE.Vector3(x, y, z), cl));
      L('v<sub>x</sub>', R + 0.3, 0, 0);
      L('v<sub>y</sub>', 0, R + 0.3, 0);
      L('v<sub>z</sub>', 0, 0, R + 0.3);
      L('most probable speed', c * 0.75, c * 0.75, 0, 'dim');
    }
  }
  private ui(): void {
    const g = this.gas,
      md = g.md,
      N = g.N,
      ge = this.gasEff(),
      vm = this.vmax() * 1000,
      dv = vm / NB,
      bins = new Float64Array(NB);
    let s1 = 0,
      s2 = 0;
    const cs: number[] = new Array(N);
    for (let i = 0; i < N; i++) {
      const c = g.speed(i) * 1000;
      cs[i] = c;
      s1 += c;
      s2 += c * c;
      const b = Math.floor(c / dv);
      if (b < NB) bins[b]++;
    }
    let pdf = bins.map((q) => q / N / dv);
    if (this.smooth) {
      this.avgN++;
      for (let i = 0; i < NB; i++) this.avg[i] += pdf[i];
      pdf = this.avg.map((q) => q / this.avgN);
    }
    const x = Float64Array.from({ length: NB }, (_, i) => (i + 0.5) * dv),
      kt = (KB * this.T) / ge.m,
      a = Float64Array.from({ length: 121 }, (_, i) => (vm * i) / 120),
      mp = cMostProbable(ge.m, this.T),
      me = cMean(ge.m, this.T),
      rm = cRms(ge.m, this.T);
    const S: Series[] = [
      {
        id: 'h',
        name: `${int(N)} molecules`,
        mark: 'bars',
        color: 'rgba(238,244,250,.7)',
        colors: Array.from(x, (q) => SPEED.css(q / me)),
        x,
        y: pdf,
        source: 'live molecular dynamics',
      },
      {
        id: 'm',
        name: 'Maxwell–Boltzmann',
        mark: 'line',
        color: C.boltz,
        x: a,
        y: a.map((q) => speedPdf(q, kt)),
        source: 'analytical',
      },
    ];
    if (this.iso && this.app.level.value === 3) {
      const nn = this.iso.density();
      S.push({
        id: 'b',
        name: 'Boltzmann equation',
        mark: 'line',
        color: C.dsmc,
        x: this.iso.v.map((q) => q * 1000),
        y: Float64Array.from({ length: this.iso.N }, (_, i) => this.iso!.speedPdf(i, nn) / 1000),
        source: 'live deterministic solver',
      });
    }
    this.plot.o.y.max = Math.max(1.25 * speedPdf(mp, kt), Math.min(3.2 * speedPdf(mp, kt), 1.06 * Math.max(...pdf)));
    this.plot.o.x.max = vm;
    this.plot.set(S, [
      { axis: 'x', at: mp, label: 'most probable' },
      { axis: 'x', at: me, label: 'mean' },
      { axis: 'x', at: rm, label: 'rms' },
    ]);
    const R = this.R,
      pk = bins.indexOf(Math.max(...bins));
    R.mp?.set(int(mp), `${int(x[pk])} m/s at the top of the histogram`);
    R.me.set(int(me), `${int(s1 / N)} m/s measured`);
    R.rm.set(int(rm), `${int(Math.sqrt(s2 / N))} m/s measured`);
    R.ke.set(
      fmt(1.5 * KB * this.T * 1e21),
      `${fmt(((0.5 * ge.m * s2) / N) * 1e21)} measured, the same for every gas at this temperature`,
    );
    const nc = (2 * md.collisions) / N;
    R.nc.set(fmt(nc, 3));
    // H from the speed histogram, isotropic f: H = sum p ln(p / shell volume), relative to the Maxwellian on the same bins
    if (this.start !== 'beams') {
      let H = 0,
        H0 = 0;
      for (let i = 0; i < NB; i++) {
        const v = 4 * Math.PI * x[i] * x[i] * dv,
          p = bins[i] / N,
          q = speedPdf(x[i], kt) * dv;
        if (p > 0) H += p * Math.log(p / v);
        if (q > 0) H0 += q * Math.log(q / v);
      }
      const h = this.Hs;
      if (!h.t.length || nc - h.t[h.t.length - 1] > 0.04) {
        h.t.push(nc);
        h.h.push(H - H0 - (NB / (2 * N)) * 0.8);
        h.b.push(NaN);
        if (h.t.length > 500) {
          h.t.splice(0, 100);
          h.h.splice(0, 100);
          h.b.splice(0, 100);
        }
      }
      this.pH.set(
        [{ id: 'H', name: 'H from the histogram', mark: 'line', color: C.md, x: h.t, y: h.h }],
        [{ axis: 'y', at: 0, label: 'equilibrium' }],
      );
    }
  }
  region(): Region | null {
    if (this.arr !== 'space') return null;
    const h = (this.gas.L[0] / 2) * this.gas.S;
    return { min: [-h, -h, -h], max: [h, h, h], n: [2, 2, 2], unit: { per: 1 / this.gas.S, name: 'nm' } };
  }
  parameters() {
    return {
      gas: this.g.name,
      mass_kg: this.gasEff().m,
      temperature_K: this.T,
      number_density_m3: this.gas.n,
      molecules: this.gas.N,
      start: this.start,
      diameter_m: dHS(this.gasEff(), this.T),
      time_ps: this.gas.md.time,
    };
  }
}
