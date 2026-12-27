/** Chapter 7. The Knudsen number: gas between two plates from continuum to free flight. */
import * as THREE from 'three';
import { Chapter, type Level, type Region, type TourStep } from '../app/chapter';
import { C, SPEED, THERMAL, hex } from '../engine/colors';
import { solid } from '../engine/surface';
import { SHARED } from '../engine/cloud';
import {
  choice,
  colorbar,
  group,
  para,
  readout,
  select,
  slider,
  toggle,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { eng, fmt, h, sup } from '../ui/dom';
import { tex } from '../ui/tex';
import type { Dsmc } from '../physics/dsmc';
import { nsCouette, freeMolecularCouette, type NsCouette } from '../physics/ns';
import { deltaFromKn } from '../physics/dvm1d';
import { ATM, KB } from '../physics/constants';
import { GASES, cMean, dHS, mfpHS, mfpVHS } from '../physics/gases';
import { startFrom, slab, T0 } from '../solvers/cases';
import { run, type Job } from '../solvers/run';

type Flow = 'couette' | 'fourier';
type GasId = 'N2' | 'Ar' | 'He';
interface Kin {
  Kn: number;
  y: Float64Array;
  u: Float64Array;
  T: Float64Array;
  n: Float64Array;
  pxy: Float64Array;
  qy: Float64Array;
}
const PRE: { id: string; label: string; p: number; T: number; L: number }[] = [
  { id: 'room', label: 'A room, 1 m', p: ATM, T: 293, L: 1 },
  { id: 'chan', label: 'A channel of 1 µm at sea level', p: ATM, T: 293, L: 1e-6 },
  { id: 'head', label: 'A gap of 5 nm at sea level', p: ATM, T: 293, L: 5e-9 },
  { id: 'vac', label: 'Vacuum chamber, 0.1 Pa, 30 cm', p: 0.1, T: 293, L: 0.3 },
  { id: 'alt', label: 'A 1 m satellite at 100 km', p: 0.032, T: 195, L: 1 },
];
const REG = [
  { to: 1e-3, name: 'Continuum' },
  { to: 0.1, name: 'Slip flow' },
  { to: 10, name: 'Transition' },
  { to: Infinity, name: 'Free molecular' },
];
const LO = 0.02,
  HI = 80,
  UW = 0.35; // smallest Knudsen number that the live particle method resolves; wall speed in sqrt(2RT0)

/** Chapter 7: from continuum to free flight by changing pressure, temperature or size. */
export class KnudsenChapter extends Chapter {
  readonly id = 'knudsen';
  readonly title = 'The Knudsen number';
  readonly short = 'Rarefaction';
  readonly blurb =
    'Change the pressure, the temperature or the size of a gap, and watch a fluid turn into independent flying molecules.';
  readonly story: Record<Level, string> = {
    1: `How far does a molecule fly before it meets another one? And how large is the space it flies in? The ratio of the two is the **Knudsen number**.

When it is small, molecules collide so often that they behave as a fluid. When it is large, they fly from wall to wall and hardly notice each other.

Lower the pressure, or shrink the gap. The two do the same thing. White molecules last touched a wall, blue ones last touched another molecule.`,
    2: `$$\\mathrm{Kn}=\\lambda/L,\\qquad \\lambda\\propto T^{\\,\\omega+1/2}/p$$

Four regimes are usually named, with limits at 0.001, 0.1 and 10. They are conventions. Nothing jumps at these values.

Near a wall there are too few collisions to adapt the gas to the wall. The gas **slips**: it moves more slowly than the wall drags it, and its temperature **jumps**. Compare the particles with the Navier–Stokes curve, first without slip and then with it.`,
    3: `The gas is between plates that slide at ∓${UW}$\\sqrt{2RT_0}$, or are kept at $0.8T_0$ and $1.2T_0$. The curves are the Navier–Stokes equations with no slip and with first-order slip and jump, a deterministic solution of the Shakhov model, and live DSMC.

Within a few $\\lambda$ of a wall, in the **Knudsen layer**, no slip condition can repair the profile, because the distribution there is discontinuous in velocity: incoming and outgoing molecules carry different histories.

Note a trap: in this flow Maxwell’s slip formula gives the right friction even for free flight. The velocity profile shows that this is luck, not validity.`,
  };
  lead = 250;
  private flow: Flow = 'couette';
  private gas: GasId = 'N2';
  private p = ATM;
  private T = 293;
  private L = 1e-6;
  private Kn = 0.07;
  /** VHS mean free path relative to the hard-sphere one that is shown, at equal viscosity */ private kv = 0.8;
  private simKn = 0;
  private sim: Dsmc | null = null;
  private playing = true;
  private rate = 1;
  private colour: 'last' | 'speed' | 'warm' = 'last';
  private layers = true;
  private warm = 0;
  private kin: Kin | null = null;
  private ns: { n: NsCouette; s: NsCouette } | null = null;
  private wait = 0;
  private jobs: Job[] = [];
  private sweep: Record<string, { Kn: number[]; v: number[] }> = {};
  private sJob: Job | null = null;
  private trails: { i: number; p: Float32Array; n: number; h: number }[] = [];
  private plates: THREE.Mesh[] = [];
  private shift = 0;
  private R: Record<string, Readout> = {};
  private cP!: Control;
  private cT!: Control;
  private cL!: Control;
  private pu!: Plot;
  private ps!: Plot;
  private mark!: HTMLElement;
  private tUI = 0;
  private hits = { w: 0, c: 0 };

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    rate: {
      min: 0.2,
      max: 6,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `${fmt(v, 2)} × normal speed`,
    },
  };
  tour: TourStep[] = [
    {
      say: 'Air at atmospheric pressure in a channel one micrometre wide. The two plates slide in opposite directions. The bracket on the right is the mean free path, about seven hundredths of the gap.',
      do: () => this.preset('chan'),
    },
    {
      say: 'Now the pressure falls a hundredfold. The mean free path is several times the gap, molecules fly from plate to plate, and the gas no longer has a velocity gradient to speak of.',
      do: () => {
        this.preset('chan');
        this.p = ATM / 100;
        this.sync();
        this.change();
      },
    },
    {
      say: 'At normal pressure in a gap of a few nanometres, the same happens. Only the ratio counts, not the pressure or the size alone.',
      do: () => this.preset('head'),
    },
    {
      say: 'Friction against the Knudsen number. The equations of fluid mechanics hold on the left of the plot, and free flight on the right. The Boltzmann equation covers the whole range.',
      do: () => this.preset('vac'),
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig,
      nar = this.app.stage.width < this.app.stage.height;
    r.flyTo({ target: [0.2, 0, 0], yaw: 0.34, pitch: 0.12, dist: nar ? 24 : 15.5 }, 1.5);
    r.min = 5;
    r.max = 45;
    SHARED.uFog0.value = 16;
    for (const s of [1, -1]) {
      const m = solid(new THREE.BoxGeometry(9, 0.2, 5.4), '#4f6b8a', 1);
      m.position.y = s * 2.62;
      root.add(m);
      this.plates.push(m);
    }
    this.cP = slider({
      label: 'Pressure',
      sym: 'p',
      min: 1e-3,
      max: 1e6,
      value: this.p,
      log: true,
      format: (v) => eng(v, 'Pa'),
      on: (v) => {
        this.p = v;
        this.change();
      },
    });
    this.cT = slider({
      label: 'Temperature',
      sym: 'T',
      min: 150,
      max: 1000,
      value: this.T,
      format: (v) => `${Math.round(v)} K`,
      on: (v) => {
        this.T = v;
        this.change();
      },
    });
    this.cL = slider({
      label: 'Width of the gap',
      sym: 'L',
      min: 1e-9,
      max: 10,
      value: this.L,
      log: true,
      format: (v) => eng(v, 'm'),
      on: (v) => {
        this.L = v;
        this.change();
      },
    });
    this.mark = h('i', { class: 'mk' });
    const X = (k: number) => ((Math.log10(k) + 6) / 9) * 100;
    const scale = h(
      'div',
      { class: 'reg', role: 'img', 'aria-label': 'Flow regimes on a logarithmic scale of the Knudsen number' },
      h(
        'div',
        { class: 'bands' },
        [
          [1e-6, 1e-3, 'Continuum'],
          [1e-3, 0.1, 'Slip'],
          [0.1, 10, 'Transition'],
          [10, 1e3, 'Free'],
        ].map(([a, b, t], i) =>
          h(
            'span',
            { style: `left:${X(a as number)}%;width:${X(b as number) - X(a as number)}%`, 'data-k': i },
            t as string,
          ),
        ),
        this.mark,
      ),
      h(
        'div',
        { class: 'tk' },
        [1e-5, 1e-3, 0.1, 10].map((k) =>
          h('span', { style: `left:${X(k)}%` }, k >= 0.1 ? String(k) : `10${sup(Math.round(Math.log10(k)))}`),
        ),
      ),
    );
    this.pu = new Plot({
      title: '',
      x: { label: 'Position across the gap, y/L', min: 0, max: 1 },
      y: { label: '' },
      height: 185,
    });
    this.ps = new Plot({
      title: '',
      x: { label: 'Knudsen number', log: true, min: 0.005, max: 100 },
      y: { label: '', min: 0, max: 1.25 },
      height: 165,
    });
    this.plots.push(this.pu, this.ps);
    this.R = {
      l: readout('Mean free path', '', { sym: '\\lambda' }),
      k: readout('Knudsen number', '', { sym: '\\mathrm{Kn}', big: true }),
      s: readout('At the wall'),
      w: readout('Collisions with a wall'),
      c: readout('Crossing the gap'),
    };
    panel.append(
      group(
        null,
        select({
          label: 'Example',
          options: [{ id: '', label: 'Own values' }, ...PRE.map((q) => ({ id: q.id, label: q.label }))],
          value: 'chan',
          on: (v) => v && this.preset(v),
        }).el,
        this.cP.el,
        this.cT.el,
        this.cL.el,
        choice<GasId>({
          label: 'Gas',
          options: [
            { id: 'N2', label: 'Nitrogen' },
            { id: 'Ar', label: 'Argon' },
            { id: 'He', label: 'Helium' },
          ],
          value: this.gas,
          on: (v) => {
            this.gas = v;
            this.sweep = {};
            this.simKn = 0;
            this.change();
          },
        }).el,
      ),
      group(null, this.R.k.el, scale, this.R.l.el, this.R.c.el, this.R.w.el, this.R.s.el),
      group(
        null,
        choice<Flow>({
          options: [
            { id: 'couette', label: 'Sliding walls' },
            { id: 'fourier', label: 'Hot and cold wall' },
          ],
          value: this.flow,
          on: (v) => {
            this.flow = v;
            this.simKn = 0;
            this.kin = null;
            this.colour = v === 'fourier' ? 'warm' : 'last';
            cc.set(this.colour, true);
            this.drawKey();
            this.change(true);
          },
        }).el,
        this.pu.el,
        this.ps.el,
      ),
    );
    const cc = choice<'last' | 'speed' | 'warm'>({
      label: 'Colour of the particles',
      options: [
        { id: 'last', label: 'Last contact' },
        { id: 'speed', label: 'Speed' },
        { id: 'warm', label: 'Direction' },
      ],
      value: this.colour,
      on: (v) => {
        this.colour = v;
        this.drawKey();
      },
    });
    const tg = toggle({
      label: 'Show where the Knudsen layers are',
      value: this.layers,
      on: (v) => {
        this.layers = v;
      },
    });
    tg.el.dataset.min = '2';
    this.key = h('div');
    panel.append(group('View', cc.el, tg.el, this.key));
    this.drawKey();
    this.simKn = 0;
    this.change(true);
  }
  exit(): void {
    this.jobs.forEach((j) => j.stop());
    this.jobs = [];
    this.sJob?.stop();
    this.sJob = null;
    this.sim = null;
    this.plates = [];
    this.trails = [];
  }
  reset(): void {
    this.simKn = 0;
    this.change(true);
    this.playing = true;
  }
  private key!: HTMLElement;
  private drawKey(): void {
    const dot = (c: string, t: string) => h('span', { class: 'li' }, h('i', { class: 'dt', style: `--c:${c}` }), t);
    this.key.replaceChildren(
      this.colour === 'last'
        ? h(
            'div',
            { class: 'legend' },
            dot('rgb(242,247,252)', 'last touched a wall'),
            dot('rgb(76,140,242)', 'last touched a molecule'),
          )
        : this.colour === 'speed'
          ? colorbar(
              SPEED.gradient(),
              [
                { p: 0, t: '0' },
                { p: 1 / 2.4, t: 'mean' },
                { p: 1, t: '2.4 × mean' },
              ],
              'Speed',
            )
          : colorbar(
              THERMAL.gradient(),
              this.flow === 'couette'
                ? [
                    { p: 0, t: 'moving left' },
                    { p: 1, t: 'moving right' },
                  ]
                : [
                    { p: 0.3, t: 'moving up' },
                    { p: 0.7, t: 'moving down' },
                  ],
              'Direction',
            ),
    );
  }
  private preset(id: string): void {
    const q = PRE.find((z) => z.id === id)!;
    this.p = q.p;
    this.T = q.T;
    this.L = q.L;
    this.gas = 'N2';
    this.sync();
    this.change();
  }
  private sync(): void {
    this.cP.set(this.p, true);
    this.cT.set(this.T, true);
    this.cL.set(this.L, true);
  }
  private get walls() {
    return this.flow === 'couette'
      ? { a: { T: 1, U: -UW }, b: { T: 1, U: UW } }
      : { a: { T: 0.8, U: 0 }, b: { T: 1.2, U: 0 } };
  }
  private change(now = false): void {
    const g = GASES[this.gas],
      n = this.p / (KB * this.T),
      lam = mfpHS(dHS(g, this.T), n);
    this.Kn = lam / this.L;
    this.kv = mfpVHS(g, n, this.T) / lam;
    const k = this.Kn,
      i = REG.findIndex((r) => k < r.to);
    this.R.l.set(eng(lam, 'm'));
    this.R.k.set(
      fmt(k),
      REG[i].name.toLowerCase() +
        (i === 0
          ? ': the equations of fluid mechanics hold'
          : i === 1
            ? ': fluid equations with slip at the walls'
            : i === 2
              ? ': only a kinetic description works'
              : ': collisions between molecules are rare'),
    );
    this.mark.style.left = `${Math.max(0, Math.min(100, ((Math.log10(k) + 6) / 9) * 100))}%`;
    const t = this.L / cMean(g.m, this.T);
    this.R.c.set(eng(t, 's'), 'a direct flight at the mean speed');
    this.wait = now ? 0 : 0.22;
  }
  private build(): void {
    const g = GASES[this.gas],
      K = Math.max(LO, Math.min(HI, this.Kn)),
      key = K;
    if (Math.abs(Math.log(key / (this.simKn || 1e-9))) < 0.01 && this.sim) return;
    this.simKn = K;
    const w = this.walls,
      q = this.app.stage.quality,
      N = Math.min(q.simulators, 60000),
      S = slab({
        Kn: K * this.kv,
        Uw: w.b.U * Math.sqrt((2 * KB * T0) / g.m),
        Tl: w.a.T * T0,
        Th: w.b.T * T0,
        N: Math.round(N * 0.55),
        cells: Math.max(32, Math.min(160, Math.ceil(3.2 / K))),
        gas: g,
        seed: 11,
      });
    const s = (this.sim = S.sim),
      v0 = S.v0;
    this.hits = { w: 0, c: 0 };
    // start from the slip-flow profile, so that the steady state is near
    const d = deltaFromKn(K * this.kv, g.omega),
      f = nsCouette(d, g.omega, w.a, w.b, 'maxwell', 61);
    startFrom(s, v0, f);
    this.warm = Math.round((this.sim.Ly / v0 / s.dt) * Math.min(4, 1.5 + 0.12 / K));
    this.app.world.depart(0.8);
    this.trails = Array.from({ length: 7 }, (_, j) => ({
      i: Math.floor(((j + 0.5) / 7) * s.n),
      p: new Float32Array(3 * 900),
      n: 0,
      h: 0,
    }));
    this.kin = null;
    const o = g.omega,
      dt = deltaFromKn(this.Kn * this.kv, o);
    this.ns = { n: nsCouette(dt, o, w.a, w.b, 'none', 101), s: nsCouette(dt, o, w.a, w.b, 'kinetic', 101) };
    this.jobs.forEach((j) => j.stop());
    this.jobs = [];
    if (this.Kn >= 0.012)
      this.jobs.push(
        run<Kin>('couette', { Kn: Math.min(200, this.Kn * this.kv), omega: o, w0: w.a, w1: w.b }, (r) => {
          this.kin = r;
        }),
      );
    this.curve();
    const low = this.Kn < LO,
      hi = this.Kn > HI;
    this.badge = {
      kind: 'simulator',
      text: low
        ? `**Each sphere is a simulator.** The particles run at Kn = ${LO}, the smallest value this picture can resolve. The lines use the true value.`
        : `**Each sphere is a simulator** and stands for many molecules. ${s.n.toLocaleString('en-US')} of them, at Kn = ${fmt(hi ? HI : this.Kn, 2)}.`,
    };
    this.app.setBadge(this.badge);
    this.pu.o.title = this.flow === 'couette' ? 'Velocity across the gap' : 'Temperature across the gap';
    this.pu.el.querySelector('figcaption')!.textContent = this.pu.o.title;
    this.pu.o.y.label = this.flow === 'couette' ? 'Velocity / wall velocity' : 'T / mean wall temperature';
    this.ps.o.title = this.flow === 'couette' ? 'Friction on a wall' : 'Heat carried to a wall';
    this.ps.el.querySelector('figcaption')!.textContent = this.ps.o.title;
    this.ps.o.y.label = 'Relative to free flight';
  }
  private curve(): void {
    const key = this.flow + this.gas;
    if (this.sweep[key]) return;
    this.sJob?.stop();
    const o = GASES[this.gas].omega,
      w = this.walls,
      fm = freeMolecularCouette(w.a, w.b),
      S = (this.sweep[key] = { Kn: [] as number[], v: [] as number[] }),
      kv = this.kv,
      fl = this.flow;
    this.sJob = run<{ Kn: number; pxy: number; qy: number }>(
      'sweep',
      { Kn: Array.from({ length: 17 }, (_, i) => 100 * Math.pow(10, -i * 0.23)), omega: o, w0: w.a, w1: w.b },
      (r) => {
        S.Kn.unshift(r.Kn / kv);
        S.v.unshift(fl === 'couette' ? r.pxy / fm.pxy : r.qy / fm.qPlusWork);
      },
    );
  }

  frame(dt: number): void {
    if (this.wait >= 0) {
      this.wait -= dt;
      if (this.wait < 0) this.build();
    }
    const s = this.sim;
    if (!s) return;
    const w = this.app.world,
      t0 = performance.now(),
      v0 = Math.sqrt((2 * KB * T0) / s.gas.m);
    let m = 0;
    if (this.playing) {
      const want = this.warm > 0 ? 40 : Math.max(1, Math.round(2 * this.rate));
      for (; m < want && performance.now() - t0 < (this.warm > 0 ? 13 : 9); m++) {
        const wh = s.wallHits,
          cl = s.collisions;
        s.step(this.warm <= 0);
        if (this.warm > 0) this.warm--;
        else {
          this.hits.w += s.wallHits - wh;
          this.hits.c += s.collisions - cl;
        }
        this.track();
      }
      this.shift += (m * s.dt * (this.walls.b.U * v0)) / s.Ly;
    }
    const show = Math.min(4200, s.n),
      st = s.n / show,
      H = 5,
      W = 8,
      cb = cMean(s.gas.m, T0),
      wallC = [0.95, 0.97, 0.99],
      molC = [0.3, 0.55, 0.95];
    for (let j = 0; j < show; j++) {
      const i = Math.floor(j * st);
      w.put(j, (s.x[i] / s.Lx - 0.5) * W, (s.y[i] / s.Ly - 0.5) * H, (s.z[i] / s.Lz - 0.5) * H, 0.04);
      if (this.colour === 'last') w.color(j, s.lastWall[i] >= s.lastHit[i] && s.lastWall[i] > -999 ? wallC : molC);
      else {
        if (this.colour === 'speed') SPEED.put(Math.hypot(s.vx[i], s.vy[i], s.vz[i]) / cb, w.tc, 4 * j);
        else
          THERMAL.put(
            0.5 + 0.28 * ((this.flow === 'couette' ? s.vx[i] : s.vy[i] > 0 ? -1 * v0 * 0.7 : 0.7 * v0) / v0),
            w.tc,
            4 * j,
          );
        w.tc[4 * j + 3] = 1;
      }
    }
    w.commit(dt, show);
    w.lines.clear();
    w.over.clear();
    this.drawFrame(v0);
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.tUI += dt;
    if (this.tUI > 0.2) {
      this.tUI = 0;
      this.ui(v0);
    }
  }
  private track(): void {
    const s = this.sim!;
    for (const q of this.trails) {
      const k = 3 * q.h;
      q.p[k] = s.x[q.i] / s.Lx;
      q.p[k + 1] = s.y[q.i] / s.Ly;
      q.p[k + 2] = s.z[q.i] / s.Lz;
      q.h = (q.h + 1) % 900;
      q.n = Math.min(900, q.n + 1);
    }
  }
  private drawFrame(v0: number): void {
    const w = this.app.world,
      s = this.sim!,
      ink = [0.93, 0.96, 0.98],
      dim = [0.66, 0.75, 0.85],
      X = (a: number) => (a - 0.5) * 8,
      Y = (a: number) => (a - 0.5) * 5;
    w.lines.box(-4, -2.5, -2.5, 4, 2.5, 2.5, dim, 0.35, 1);
    const push = 2.5 * (1 - 1 / 8) * SHARED.uPull.value.y;
    this.plates.forEach((m) => {
      m.visible = true;
      m.userData.y ??= m.position.y;
      m.position.y = m.userData.y + Math.sign(m.userData.y) * push;
    });
    if (this.flow === 'couette')
      for (const sg of [1, -1])
        for (let i = 0; i < 9; i++) {
          let f = i / 9 + (sg * this.shift) / 1.6;
          f -= Math.floor(f);
          const x = -4.5 + 9 * f;
          w.lines.add(x, sg * 2.73, 2.7, x, sg * 2.73, -2.7, ink, 0.45, 0.45, 1.4);
          w.lines.add(x, sg * 2.52, 2.705, x, sg * 2.72, 2.705, ink, 0.7, 0.7, 1.4);
        }
    const keep = Math.min(900, Math.round((1.6 * s.Ly) / v0 / s.dt));
    for (const q of this.trails) {
      const n = Math.min(q.n, keep);
      for (let j = 1; j < n; j++) {
        const a = ((q.h - 1 - j + 1800) % 900) * 3,
          b = ((q.h - j + 1800) % 900) * 3;
        if (Math.abs(q.p[a] - q.p[b]) > 0.4 || Math.abs(q.p[a + 2] - q.p[b + 2]) > 0.4) continue;
        const f0 = 1 - j / n,
          f1 = 1 - (j - 1) / n;
        w.lines.add(
          X(q.p[a]),
          Y(q.p[a + 1]),
          Y(q.p[a + 2]),
          X(q.p[b]),
          Y(q.p[b + 1]),
          Y(q.p[b + 2]),
          ink,
          f0 * 0.9,
          f1 * 0.9,
          1.7,
        );
      }
    }
    // mean free path beside the gap, on the same scale
    const lam = this.Kn,
      l = Math.min(1.28, lam) * 5,
      x = 5.05,
      y0 = -2.5;
    if (l > 0.012) {
      w.lines.add(x, y0, 2.5, x, y0 + l, 2.5, hex(C.hot), 1, 1, 2.4);
      w.lines.add(x - 0.13, y0, 2.5, x + 0.13, y0, 2.5, hex(C.hot), 1, 1, 2);
      if (lam <= 1.28) w.lines.add(x - 0.13, y0 + l, 2.5, x + 0.13, y0 + l, 2.5, hex(C.hot), 1, 1, 2);
      else {
        w.lines.add(x, y0 + l, 2.5, x - 0.16, y0 + l - 0.3, 2.5, hex(C.hot), 1, 1, 2.4);
        w.lines.add(x, y0 + l, 2.5, x + 0.16, y0 + l - 0.3, 2.5, hex(C.hot), 1, 1, 2.4);
      }
    }
    this.tag(
      'lam',
      lam > 1.28
        ? `${tex('\\lambda')} = ${fmt(lam, 2)} gaps`
        : lam < 0.0025
          ? `${tex('\\lambda')} is too short to draw`
          : tex('\\lambda'),
      x + 0.35,
      y0 + Math.min(l, 6) / 2,
      2.5,
      'big',
    );
    if (this.layers && this.app.level.value > 1 && this.Kn < 0.3 && this.Kn > 0.004)
      for (const sg of [1, -1]) {
        const y = sg * (2.5 - 5 * this.Kn);
        w.lines.add(-4, y, 2.5, 4, y, 2.5, hex(C.hot), 0.6, 0.6, 1.1);
        w.lines.add(4, y, 2.5, 4, y, -2.5, hex(C.hot), 0.35, 0.35, 1);
      }
    // profile written into the scene: particles (white arrows) against Navier-Stokes without slip
    if (s.samples > 3 && this.flow === 'couette') {
      const nb = 15,
        a = 2.1 / UW;
      for (let j = 0; j < nb; j++) {
        const y = (j + 0.5) / nb;
        let nn = 0,
          u = 0;
        const c0 = Math.floor((j / nb) * s.nc),
          c1 = Math.max(c0 + 1, Math.floor(((j + 1) / nb) * s.nc));
        for (let c = c0; c < c1; c++) {
          nn += s.M[c * 14];
          u += s.M[c * 14 + 1];
        }
        const U = (u / Math.max(1, nn) / v0) * a,
          yy = Y(y);
        w.over.add(0, yy, 2.5, U, yy, 2.5, ink, 0.95, 0.95, 2);
        const hd = Math.sign(U) * 0.13;
        if (Math.abs(U) > 0.18) {
          w.over.add(U, yy, 2.5, U - hd, yy + 0.08, 2.5, ink, 0.95, 0.95, 2);
          w.over.add(U, yy, 2.5, U - hd, yy - 0.08, 2.5, ink, 0.95, 0.95, 2);
        }
      }
      const N = this.ns!.n;
      for (let j = 1; j < N.y.length; j += 1)
        w.over.add(N.u[j - 1] * a, Y(N.y[j - 1]), 2.5, N.u[j] * a, Y(N.y[j]), 2.5, hex(C.ns), 0.95, 0.95, 1.8);
    }
    if (this.flow === 'fourier') {
      this.tag('hot', `Hot wall, ${tex('1.2\\,T_0')}`, -2.6, 3.05, 2.7, 'wall');
      this.tag('cold', `Cold wall, ${tex('0.8\\,T_0')}`, -2.6, -3.05, 2.7, 'wall');
    } else {
      this.tag('hot', '', 0, 9, 0);
      this.tag('cold', '', 0, 9, 0);
    }
  }
  private labs: Record<string, { el: HTMLElement; at: THREE.Vector3; show: boolean; remove: () => void }> = {};
  private tag(k: string, html: string, x: number, y: number, z: number, cls = ''): void {
    let l = this.labs[k];
    if (!l || !l.el.isConnected) l = this.labs[k] = this.app.stage.label(html, new THREE.Vector3(x, y, z), cls);
    if (l.el.dataset.k !== html) {
      l.el.innerHTML = html;
      l.el.dataset.k = html;
    }
    l.at.set(x, y, z);
    l.show = html !== '';
  }
  private ui(v0: number): void {
    const s = this.sim!,
      C2 = this.flow === 'couette',
      S: Series[] = [],
      ns = this.ns!,
      div = (a: ArrayLike<number>, k: number) => Array.from(a, (v) => v / k);
    S.push({
      id: 'ns',
      name: 'Navier–Stokes, no slip',
      mark: 'line',
      dash: [5, 4],
      color: C.ns,
      x: ns.n.y,
      y: C2 ? div(ns.n.u, UW) : ns.n.T,
      source: 'analytical',
    });
    S.push({
      id: 'nss',
      name: C2 ? 'Navier–Stokes with slip' : 'Navier–Stokes with jump',
      mark: 'line',
      color: C.ns,
      x: ns.s.y,
      y: C2 ? div(ns.s.u, UW) : ns.s.T,
      source: 'analytical',
    });
    if (this.kin)
      S.push({
        id: 'k',
        name: 'Kinetic model (Shakhov)',
        mark: 'line',
        color: C.boltz,
        x: this.kin.y,
        y: C2 ? div(this.kin.u, UW) : this.kin.T,
        source: 'live deterministic solver',
      });
    if (s.samples > 3 && this.Kn >= LO) {
      const nb = Math.min(24, s.nc),
        x: number[] = [],
        y: number[] = [];
      for (let j = 0; j < nb; j++) {
        const a = Math.floor((j / nb) * s.nc),
          b = Math.floor(((j + 1) / nb) * s.nc),
          z = new Float64Array(7);
        for (let c = a; c < b; c++) for (let q = 0; q < 7; q++) z[q] += s.M[c * 14 + q];
        if (z[0] < 1) continue;
        const u = z[1] / z[0],
          v = z[2] / z[0];
        x.push((a + b) / 2 / s.nc);
        y.push(C2 ? u / v0 / UW : ((2 / 3) * ((z[4] + z[5] + z[6]) / z[0] - u * u - v * v)) / (v0 * v0));
      }
      S.push({ id: 'd', name: 'DSMC', mark: 'dots', size: 6, color: C.dsmc, x, y, source: 'live' });
    }
    this.pu.set(S);
    const key = this.flow + this.gas,
      w = this.sweep[key],
      fm = freeMolecularCouette(this.walls.a, this.walls.b),
      o = GASES[this.gas].omega;
    if (!this.nsc || this.nsc.key !== key) {
      const K = Array.from({ length: 34 }, (_, i) => 0.005 * Math.pow(10, i * 0.1304)),
        val = (k: number, sl: 'none' | 'maxwell') => {
          const r = nsCouette(deltaFromKn(k * this.kv, o), o, this.walls.a, this.walls.b, sl, 21);
          return C2 ? r.pxy / fm.pxy : r.qy[10] / fm.qPlusWork;
        };
      this.nsc = { key, K, a: K.map((k) => val(k, 'none')), b: K.map((k) => val(k, 'maxwell')) };
    }
    const N = this.nsc;
    this.ps.set(
      [
        { id: 'n', name: 'No slip', mark: 'line', dash: [5, 4], color: C.ns, x: N.K, y: N.a, source: 'analytical' },
        { id: 's', name: 'With slip', mark: 'line', color: C.ns, x: N.K, y: N.b, source: 'analytical' },
        {
          id: 'k',
          name: 'Kinetic model',
          mark: 'line',
          color: C.boltz,
          x: w?.Kn ?? [],
          y: w?.v ?? [],
          source: 'live deterministic solver',
        },
      ],
      [{ axis: 'y', at: 1, label: 'free flight' }],
    );
    this.ps.cursor = Math.max(0.005, Math.min(100, this.Kn));
    this.ps.redraw();
    const k = this.kin,
      g = this.hits;
    if (C2) {
      const sl = k ? k.u[k.u.length - 1] / UW : ns.s.u[ns.s.u.length - 1] / UW;
      this.R.s.set(
        `${(sl * 100).toFixed(sl > 0.995 ? 3 : 1)} %`,
        'of the wall’s velocity is reached by the gas beside it',
      );
    } else {
      const T = k ? k.T[k.T.length - 1] : ns.s.T[ns.s.T.length - 1],
        j = (1.2 - T) / 0.2;
      this.R.s.set(`${((j * 20) / 1.2).toFixed(1)} % colder`, 'the gas beside the hot wall, compared with the wall');
    }
    if (this.Kn < LO) {
      this.R.w.set(
        `about 1 in ${fmt(1 + 2 / this.Kn, 2)}`,
        'of all collisions of a molecule, from the wall flux and the mean free path',
      );
    } else if (g.c + g.w > 200) {
      const f = g.w / (g.w + 2 * g.c);
      this.R.w.set(
        f > 0.095 ? `${(f * 100).toFixed(0)} %` : `${(f * 100).toFixed(1)} %`,
        'of all collisions of a molecule, counted in the simulation',
      );
    } else this.R.w.set('–', '');
  }
  private nsc: { key: string; K: number[]; a: number[]; b: number[] } | null = null;
  region(): Region | null {
    return { min: [-4, -2.5, -2.5], max: [4, 2.5, 2.5], n: [1, 8, 1], pull: 'Pull the layers apart' };
  }
  parameters() {
    return {
      gas: GASES[this.gas].name,
      pressure_Pa: this.p,
      temperature_K: this.T,
      gap_m: this.L,
      Knudsen: this.Kn,
      flow: this.flow,
      wall_speed: `${UW} sqrt(2RT0)`,
    };
  }
}
export { para };
