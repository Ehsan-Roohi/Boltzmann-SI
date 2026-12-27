/** Chapter 4. Binary collisions: one encounter in three frames of reference, and thousands of random ones. */
import * as THREE from 'three';
import { Chapter, type Level, type TourStep } from '../app/chapter';
import { C, SPEED, hex } from '../engine/colors';
import {
  button,
  buttons,
  choice,
  group,
  readout,
  select,
  slider,
  toggle,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { fmt, h, int } from '../ui/dom';
import { tex } from '../ui/tex';
import { KB } from '../physics/constants';
import { GASES, cMean, type Gas } from '../physics/gases';
import {
  chiPdf,
  collide,
  conservationErrors,
  deflection,
  diameterAt,
  ljTrajectory,
  LJ,
  sampleCosChi,
  type CollisionModel,
  type Vec3,
} from '../physics/scattering';
import { Rng } from '../physics/rng';
import type { LabelHandle } from '../engine/stage';
import { SHARED } from '../engine/cloud';

type Model = CollisionModel | 'LJ';
type Frame = 'lab' | 'cm' | 'velocity';
const A = 1e-10,
  U = 0.62; // scene units per angstrom
const c1 = hex(C.cold),
  c2 = hex(C.hot),
  ink = [0.93, 0.96, 0.98],
  dim = [0.6, 0.71, 0.82];

/** Chapter 4: two molecules, four descriptions of their encounter, and the bookkeeping of conservation. */
export class CollisionChapter extends Chapter {
  lead = 330;
  readonly id = 'collisions';
  readonly title = 'Binary molecular collisions';
  readonly short = 'Collisions';
  readonly blurb = 'One encounter in detail. What is exact, what is a model, and what a simulation draws at random.';
  readonly story: Record<Level, string> = {
    1: `Two molecules meet. How they leave depends on one distance above all: how far off-centre they meet. A head-on collision sends them straight back. A grazing one hardly turns them.

Slide the **impact parameter** and watch.

Whatever happens, two things never change: the total momentum and the total energy. The panel adds them up before and after, and the difference is only the rounding of the computer.`,
    2: `Seen from the centre of mass the picture is simple. The relative velocity $\\mathbf g=\\mathbf v_1-\\mathbf v_2$ keeps its length and turns through the **scattering angle** $\\chi$. Conservation of momentum and energy fixes everything else.

$$\\mathbf v_1'=\\mathbf V+\\tfrac{m_2}{m_1+m_2}\\,\\mathbf g',\\qquad \\mathbf v_2'=\\mathbf V-\\tfrac{m_1}{m_1+m_2}\\,\\mathbf g'$$

A hard sphere gives $b=d\\cos(\\chi/2)$. The **VHS** model keeps this law and lets the diameter shrink with relative speed, so that viscosity grows as $T^{\\omega}$. The **VSS** model also changes the angle, $b=d\\cos^{\\alpha}(\\chi/2)$, so that diffusion is right as well.

Choose **Velocities** to see all possible outcomes: a sphere around the centre-of-mass velocity.`,
    3: `Three different things are easily confused.

A **trajectory** is the solution of Newton’s equations in an intermolecular potential. Choose Lennard-Jones to integrate one: the path bends before contact, and attraction can give a negative deflection.

An **effective model** replaces the potential by a total cross-section and an angle law chosen to match transport coefficients. HS, VHS and VSS are of this kind. The VSS deflection does not follow from the geometry of touching spheres, which is why the drawn spheres may overlap.

**Stochastic scattering** is what DSMC does. No impact parameter is computed from positions. The angle is drawn at random,

$$\\cos\\chi=2R^{1/\\alpha}-1,\\qquad \\varepsilon=2\\pi R',$$

with probability density $\\alpha\\cos^{2\\alpha-1}(\\chi/2)\\sin(\\chi/2)$. For $\\alpha=1$ it is isotropic. Fire a few thousand random encounters to see it.`,
  };
  private g: Gas = GASES.Ar;
  private model: Model = 'HS';
  private frameSel: Frame = 'lab';
  private b = 0.55;
  private scaleD = 1;
  private ratio = 1;
  private s1 = 450;
  private s2 = 320;
  private th = Math.PI;
  private playing = true;
  private rate = 0.55;
  private t = -4;
  private T = 4;
  private R: Record<string, Readout> = {};
  private pb!: Plot;
  private ph!: Plot;
  private table!: HTMLElement;
  private lj: ReturnType<typeof ljTrajectory> | null = null;
  private ljScale = { len: 1, time: 1 };
  private rng = new Rng(5);
  private L: Record<string, LabelHandle> = {};
  private group3 = new THREE.Group();
  private disc!: THREE.Mesh;
  private outs: { chi: number; eps: number }[] = [];
  private worst = { p: 0, e: 0, n: 0 };
  private firing = 0;
  private show = { vec: true, rel: true, cm: true, imp: true, sigma: true };
  private frameCtl!: { set: (v: Frame, s?: boolean) => void };
  private modelCtl!: { set: (v: Model, s?: boolean) => void };
  private cb!: Control;
  private tUI = 1;
  private curves: Series[] = [];
  private curveKey = '';

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    step: () => {
      this.playing = false;
      this.t += 0.05;
    },
    stepTitle: 'Advance 0.05 ps',
    back: () => {
      this.playing = false;
      this.t -= 0.05;
    },
    backTitle: 'Go back 0.05 ps',
    rate: {
      min: 0.05,
      max: 3,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `1 s shows ${fmt(v, 2)} ps`,
    },
    clock: () => `${this.t < 0 ? '−' : '+'}${Math.abs(this.t).toFixed(2)} ps`,
  };
  tour: TourStep[] = [
    {
      say: 'Two argon atoms approach each other. The dashed line is the impact parameter, the distance by which their centres would miss.',
      do: () => {
        this.setModel('HS');
        this.setFrame('lab');
        this.cb.set(0.55);
      },
      pose: { yaw: 0.35, pitch: 0.32, dist: 22 },
    },
    {
      say: 'Seen from the centre of mass, the relative velocity only turns. Its length stays the same, because the kinetic energy does.',
      do: () => this.setFrame('cm'),
    },
    {
      say: 'All outcomes allowed by conservation lie on a sphere in velocity space. Chance picks a point on it.',
      do: () => {
        this.setFrame('velocity');
        this.fire(1200);
      },
      pose: { yaw: 0.5, pitch: 0.3, dist: 20 },
    },
    {
      say: 'Real molecules have no hard edge. In a Lennard-Jones potential they attract before they repel, and the paths bend. Models used in simulation reproduce the consequences for viscosity and diffusion, not the path.',
      do: () => {
        this.setModel('LJ');
        this.setFrame('cm');
        this.cb.set(1.05);
      },
      pose: { yaw: 0.2, pitch: 0.3, dist: 23 },
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 50;
    r.flyTo({ target: [0, 0, 0], yaw: 0.35, pitch: 0.32, dist: this.app.far(23) }, 1.4);
    SHARED.uFog0.value = 20;
    this.group3 = new THREE.Group();
    root.add(this.group3);
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 96),
      new THREE.MeshBasicMaterial({
        color: 0x7fa6c8,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.group3.add(this.disc);
    const L = (k: string, html: string, c = '') => {
      this.L[k] = this.app.stage.label(html, new THREE.Vector3(), c);
    };
    L('v1', tex('\\mathbf v_1'));
    L('v2', tex('\\mathbf v_2'));
    L('v1p', tex("\\mathbf v_1'"));
    L('v2p', tex("\\mathbf v_2'"));
    L('g', tex('\\mathbf g'));
    L('gp', tex("\\mathbf g'"));
    L('V', tex('\\mathbf V'));
    L('b', tex('b'));
    L('chi', tex('\\chi'));
    L('sig', tex('\\sigma_T=\\pi d^2'), 'dim');
    const R = (this.R = {
      cr: readout('Relative speed', 'm/s', { sym: 'c_r' }),
      d: readout('Diameter at this speed', 'Å', { sym: 'd' }),
      sg: readout('Cross-section', 'Å²', { sym: '\\sigma_T' }),
      chi: readout('Scattering angle', '', { sym: '\\chi' }),
      et: readout('Energy passed on'),
    });
    this.pb = new Plot({
      title: 'Deflection against impact parameter',
      x: { label: 'Impact parameter b (Å)', min: 0, max: 9 },
      y: { label: 'χ (degrees)' },
      height: 176,
    });
    this.ph = new Plot({
      title: 'Angles of random encounters',
      x: { label: 'χ (degrees)', min: 0, max: 180 },
      y: { label: 'Probability per degree', min: 0 },
      height: 150,
    });
    this.plots.push(this.pb, this.ph);
    this.table = h('div');
    const fr = choice<Frame>({
      label: 'Seen from',
      options: [
        { id: 'lab', label: 'Laboratory' },
        { id: 'cm', label: 'Centre of mass' },
        { id: 'velocity', label: 'Velocities' },
      ],
      value: this.frameSel,
      on: (v) => this.setFrame(v),
    });
    this.frameCtl = fr;
    const mo = choice<Model>({
      label: 'Collision model',
      wrap: true,
      options: [
        { id: 'HS', label: 'HS', title: 'Hard sphere' },
        { id: 'VHS', label: 'VHS', title: 'Variable hard sphere' },
        { id: 'VSS', label: 'VSS', title: 'Variable soft sphere' },
        { id: 'LJ', label: 'Lennard-Jones path', title: 'Trajectory in a Lennard-Jones potential' },
      ],
      value: this.model,
      on: (v) => this.setModel(v),
    });
    this.modelCtl = mo;
    this.cb = slider({
      label: 'Impact parameter',
      sym: 'b/d',
      min: 0,
      max: 1.6,
      value: this.b,
      step: 0.01,
      format: (v) => v.toFixed(2),
      on: (v) => {
        this.b = v;
        this.solve();
      },
    });
    panel.append(
      group(null, mo.el, this.cb.el, fr.el),
      group('This encounter', R.cr.el, R.d.el, R.sg.el, R.chi.el, R.et.el),
      group('Conserved, to round-off', this.table),
      group(null, this.pb.el),
      group(
        null,
        this.ph.el,
        buttons(
          button('Fire 2,000 at random', () => this.fire(2000), 'main'),
          button('Clear', () => {
            this.outs = [];
            this.worst = { p: 0, e: 0, n: 0 };
            this.hist();
          }),
        ),
      ),
      group(
        'The two molecules',
        select({
          label: 'Gas',
          options: ['Ar', 'N2', 'O2', 'He', 'Ne', 'Kr', 'Xe'].map((q) => ({ id: q, label: GASES[q].name })),
          value: this.g.id,
          on: (v) => {
            this.g = GASES[v];
            this.solve();
          },
        }).el,
        slider({
          label: 'Diameter',
          min: 0.6,
          max: 1.6,
          value: 1,
          step: 0.01,
          format: (v) => `${v.toFixed(2)} × gas value`,
          on: (v) => {
            this.scaleD = v;
            this.solve();
          },
        }).el,
        slider({
          label: 'Mass ratio',
          sym: 'm_2/m_1',
          min: 0.1,
          max: 10,
          value: 1,
          log: true,
          format: (v) => fmt(v, 2),
          on: (v) => {
            this.ratio = v;
            this.solve();
          },
        }).el,
        slider({
          label: 'Speed of molecule 1',
          sym: 'v_1',
          min: 0,
          max: 1500,
          value: this.s1,
          step: 10,
          unit: 'm/s',
          format: (v) => `${int(v)} m/s`,
          on: (v) => {
            this.s1 = v;
            this.solve();
          },
        }).el,
        slider({
          label: 'Speed of molecule 2',
          sym: 'v_2',
          min: 0,
          max: 1500,
          value: this.s2,
          step: 10,
          format: (v) => `${int(v)} m/s`,
          on: (v) => {
            this.s2 = v;
            this.solve();
          },
        }).el,
        slider({
          label: 'Angle between them',
          min: 10,
          max: 180,
          value: 180,
          step: 1,
          format: (v) => `${int(v)}°`,
          on: (v) => {
            this.th = (v * Math.PI) / 180;
            this.solve();
          },
        }).el,
      ),
      group(
        'Layers',
        toggle({
          label: 'Velocities',
          value: true,
          on: (v) => {
            this.show.vec = v;
          },
        }).el,
        toggle({
          label: 'Relative velocity',
          value: true,
          on: (v) => {
            this.show.rel = v;
          },
        }).el,
        toggle({
          label: 'Centre-of-mass velocity',
          value: true,
          on: (v) => {
            this.show.cm = v;
          },
        }).el,
        toggle({
          label: 'Impact parameter and angle',
          value: true,
          on: (v) => {
            this.show.imp = v;
          },
        }).el,
        toggle({
          label: 'Cross-section',
          value: true,
          on: (v) => {
            this.show.sigma = v;
          },
        }).el,
      ),
    );
    this.solve();
    this.hist();
  }
  reset(): void {
    this.t = -this.T;
    this.playing = true;
    this.outs = [];
    this.worst = { p: 0, e: 0, n: 0 };
    this.hist();
  }
  private setModel(m: Model): void {
    this.model = m;
    this.modelCtl?.set(m, true);
    this.outs = [];
    this.worst = { p: 0, e: 0, n: 0 };
    this.solve();
    this.hist();
  }
  private setFrame(f: Frame): void {
    this.frameSel = f;
    this.frameCtl?.set(f, true);
    this.t = -this.T;
  }

  // geometry of the encounter, in the x-y plane
  private v1: Vec3 = [0, 0, 0];
  private v2: Vec3 = [0, 0, 0];
  private gh: [number, number] = [1, 0];
  private ph2: [number, number] = [0, 1];
  private cr = 0;
  private d = 1;
  private dA = 3.7;
  private chi = 0;
  private m1 = 1;
  private m2 = 1;
  private after!: ReturnType<typeof collide>;
  private miss = false;
  private solve(): void {
    const m1 = (this.m1 = this.g.m),
      m2 = (this.m2 = this.g.m * this.ratio),
      mr = (m1 * m2) / (m1 + m2);
    this.v1 = [this.s1, 0, 0];
    this.v2 = [this.s2 * Math.cos(this.th), this.s2 * Math.sin(this.th), 0];
    const gx = this.v1[0] - this.v2[0],
      gy = this.v1[1] - this.v2[1];
    this.cr = Math.max(1, Math.hypot(gx, gy));
    this.gh = [gx / this.cr, gy / this.cr];
    this.ph2 = [-this.gh[1], this.gh[0]];
    const m: CollisionModel = this.model === 'LJ' ? 'HS' : this.model;
    this.d = diameterAt(m, this.g, this.cr, 293.15, mr) * this.scaleD;
    this.dA = this.d / A;
    const b = this.b * this.d;
    this.lj = null;
    if (this.model === 'LJ') {
      const q = LJ[this.g.id] ?? LJ.Ar,
        sig = q.sigma * this.scaleD,
        eps = q.eps * KB,
        e = (0.5 * mr * this.cr * this.cr) / eps;
      this.lj = ljTrajectory(b / sig, e, 5.5);
      this.chi = this.lj.chi;
      this.miss = Math.abs(this.chi) < 1e-3;
      this.ljScale = { len: sig / A, time: sig * Math.sqrt(mr / eps) * 1e12 };
    } else {
      this.miss = b >= this.d;
      this.chi = deflection(b, this.d, this.model === 'VSS' ? this.g.alpha : 1);
    }
    // rotate g by chi towards +p in the plane; collide() works with angles about g, so build it explicitly
    const c = Math.cos(this.chi),
      s = Math.sin(this.chi),
      gp: Vec3 = [this.cr * (c * this.gh[0] + s * this.ph2[0]), this.cr * (c * this.gh[1] + s * this.ph2[1]), 0],
      M = m1 + m2,
      V: Vec3 = [(m1 * this.v1[0] + m2 * this.v2[0]) / M, (m1 * this.v1[1] + m2 * this.v2[1]) / M, 0],
      a: Vec3 = [V[0] + (m2 / M) * gp[0], V[1] + (m2 / M) * gp[1], 0],
      q: Vec3 = [V[0] - (m1 / M) * gp[0], V[1] - (m1 / M) * gp[1], 0];
    this.after = {
      v1: a,
      v2: q,
      g: [gx, gy, 0],
      gp,
      cm: V,
      chi: this.chi,
      ...conservationErrors(this.v1, this.v2, a, q, m1, m2),
    };
    this.T = Math.min(9, 13 / (U * 10 * Math.max(0.25, this.cr * 1e-3) * 0.75));
    if (this.t > this.T) this.t = -this.T;
    this.info();
    this.deflectionPlot();
  }
  private info(): void {
    const R = this.R;
    if (!R.cr) return;
    const E = (v: Vec3, m: number) => 0.5 * m * (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) * 1e21,
      e1 = E(this.v1, this.m1),
      e2 = E(this.v2, this.m2),
      f1 = E(this.after.v1, this.m1),
      f2 = E(this.after.v2, this.m2),
      P = (i: number, a: Vec3, b: Vec3) => (this.m1 * a[i] + this.m2 * b[i]) * 1e23;
    R.cr.set(
      int(this.cr),
      `${fmt(this.cr / (Math.SQRT2 * cMean(this.g.m, 293.15)), 2)} times the mean relative speed at 20 °C`,
    );
    R.d.set(
      fmt(this.dA),
      this.model === 'LJ'
        ? 'hard-sphere value, for scale'
        : this.model === 'HS'
          ? 'the same at every speed'
          : 'smaller for faster encounters',
    );
    R.sg.set(fmt(Math.PI * this.dA ** 2));
    R.chi.set(
      `${((this.chi * 180) / Math.PI).toFixed(1).replace('-', '−')}°`,
      this.miss ? 'the molecules miss each other' : this.chi < 0 ? 'negative: attraction wins' : '',
    );
    R.et.set(`${fmt(f2 - e2)} × 10⁻²¹ J`);
    const row = (n: string, a: string, b: string, c: string) =>
        h('tr', null, h('td', null, n), h('td', null, a), h('td', null, b), h('td', null, c)),
      ex = (x: number) => (Math.abs(x) < 1e-17 ? '0' : fmt(x, 2));
    this.table.replaceChildren(
      h(
        'table',
        { class: 'tab' },
        h(
          'tr',
          null,
          ['', 'Before', 'After', 'Error'].map((q) => h('th', { scope: 'col' }, q)),
        ),
        row(
          'Momentum x',
          fmt(P(0, this.v1, this.v2)),
          fmt(P(0, this.after.v1, this.after.v2)),
          ex((P(0, this.after.v1, this.after.v2) - P(0, this.v1, this.v2)) / (Math.abs(P(0, this.v1, this.v2)) || 1)),
        ),
        row(
          'Momentum y',
          fmt(P(1, this.v1, this.v2)),
          fmt(P(1, this.after.v1, this.after.v2)),
          ex(P(1, this.after.v1, this.after.v2) - P(1, this.v1, this.v2)),
        ),
        row('Kinetic energy', fmt(e1 + e2, 4), fmt(f1 + f2, 4), ex(this.after.dE)),
      ),
      h(
        'p',
        { class: 'hint' },
        `Momentum in 10⁻²³ kg m/s, energy in 10⁻²¹ J, errors relative. ${this.worst.n ? `Largest error in ${int(this.worst.n)} random collisions: ${fmt(this.worst.p, 2)} in momentum, ${fmt(this.worst.e, 2)} in energy.` : ''}`,
      ),
    );
  }
  private deflectionPlot(): void {
    const mr = (this.m1 * this.m2) / (this.m1 + this.m2),
      key = [this.g.id, this.scaleD, this.cr.toFixed(0), this.ratio].join();
    const bA = this.b * this.dA;
    if (key !== this.curveKey) {
      this.curveKey = key;
      const q = LJ[this.g.id] ?? LJ.Ar,
        sig = q.sigma * this.scaleD,
        e = (0.5 * mr * this.cr ** 2) / (q.eps * KB),
        mk = (m: CollisionModel, al: number) => {
          const d = (diameterAt(m, this.g, this.cr, 293.15, mr) * this.scaleD) / A,
            x = Float64Array.from({ length: 90 }, (_, i) => (d * i) / 89);
          return { x, y: x.map((b) => (deflection(b, d, al) * 180) / Math.PI) };
        };
      const xl = Float64Array.from({ length: 46 }, (_, i) => 0.02 + i * 0.2);
      this.curves = [
        { id: 'HS', name: 'HS', mark: 'line', color: C.md, ...mk('HS', 1) },
        { id: 'VHS', name: 'VHS', mark: 'line', color: C.dsmc, ...mk('VHS', 1) },
        { id: 'VSS', name: 'VSS', mark: 'line', color: C.ns, ...mk('VSS', this.g.alpha) },
        {
          id: 'LJ',
          name: 'Lennard-Jones',
          mark: 'line',
          color: C.boltz,
          x: xl,
          y: xl.map((b) => (ljTrajectory((b * A) / sig, e, 5.5).chi * 180) / Math.PI),
        },
      ];
    }
    this.pb.set(
      [
        ...this.curves.map((s) => ({
          ...s,
          width: s.id === this.model ? 3 : 1.5,
          alpha: s.id === this.model ? 1 : 0.7,
        })),
        { id: 'now', name: '', mark: 'dots', color: '#ffffff', size: 10, x: [bA], y: [(this.chi * 180) / Math.PI] },
      ],
      [{ axis: 'y', at: 0 }],
    );
  }
  private fire(n: number): void {
    if (this.model === 'LJ') this.setModel('HS');
    this.firing += n;
  }
  private hist(): void {
    const n = 36,
      y = new Float64Array(n),
      x = Float64Array.from({ length: n }, (_, i) => (i + 0.5) * 5);
    for (const o of this.outs) y[Math.min(n - 1, Math.floor((o.chi * 180) / Math.PI / 5))]++;
    const N = this.outs.length || 1,
      al = this.model === 'VSS' ? this.g.alpha : 1,
      a = Float64Array.from({ length: 91 }, (_, i) => i * 2);
    this.ph.set([
      {
        id: 'h',
        name: this.outs.length ? `${int(this.outs.length)} encounters` : 'No encounters yet',
        mark: 'bars',
        color: 'rgba(238,244,250,.7)',
        x,
        y: y.map((q) => q / N / 5),
        source: 'random draws',
      },
      {
        id: 't',
        name: al === 1 ? 'Isotropic scattering' : `VSS, α = ${al}`,
        mark: 'line',
        color: C.boltz,
        x: a,
        y: a.map((q) => (chiPdf((q * Math.PI) / 180, al) * Math.PI) / 180),
        source: 'analytical',
      },
    ]);
  }

  /** separation vector from molecule 2 to molecule 1 at time t (ps), in angstrom */
  private sep(t: number): [number, number] {
    const g = this.cr * 1e-2,
      b = this.b * this.dA,
      [ex, ey] = this.gh,
      [px, py] = this.ph2; // m/s to angstrom/ps
    if (this.lj) {
      const { path, t: ts, tMin } = this.lj,
        q = t / this.ljScale.time + tMin,
        n = ts.length;
      let x: number, y: number;
      if (q <= 0) {
        x = path[0] + (q * (this.cr * 1e-2 * this.ljScale.time)) / this.ljScale.len;
        y = path[1];
      } else if (q >= ts[n - 1]) {
        const dt = (q - ts[n - 1]) * ((this.cr * 1e-2 * this.ljScale.time) / this.ljScale.len);
        x = path[2 * n - 2] + dt * Math.cos(this.chi);
        y = path[2 * n - 1] + dt * Math.sin(this.chi);
      } else {
        let lo = 0,
          hi = n - 1;
        while (hi - lo > 1) {
          const m = (lo + hi) >> 1;
          if (ts[m] <= q) lo = m;
          else hi = m;
        }
        const f = (q - ts[lo]) / (ts[hi] - ts[lo]);
        x = path[2 * lo] + f * (path[2 * hi] - path[2 * lo]);
        y = path[2 * lo + 1] + f * (path[2 * hi + 1] - path[2 * lo + 1]);
      }
      x *= this.ljScale.len;
      y *= this.ljScale.len;
      return [x * ex + y * px, x * ey + y * py];
    }
    const s0 = this.miss ? 0 : -Math.sqrt(Math.max(0, this.dA ** 2 - b * b));
    if (t <= 0 || this.miss) {
      const s = s0 + g * t;
      return [s * ex + b * px, s * ey + b * py];
    }
    const c = Math.cos(this.chi),
      sn = Math.sin(this.chi),
      s = g * t;
    return [s0 * ex + b * px + s * (c * ex + sn * px), s0 * ey + b * py + s * (c * ey + sn * py)];
  }
  frame(dt: number): void {
    if (this.firing > 0) {
      const n = Math.min(this.firing, 60),
        al = this.model === 'VSS' ? this.g.alpha : 1;
      this.firing -= n;
      for (let i = 0; i < n; i++) {
        const cc = sampleCosChi(this.rng, al),
          eps = 2 * Math.PI * this.rng.next(),
          r = collide(this.v1, this.v2, this.m1, this.m2, cc, eps);
        this.worst.p = Math.max(this.worst.p, r.dP);
        this.worst.e = Math.max(this.worst.e, Math.abs(r.dE));
        this.worst.n++;
        this.outs.push({ chi: Math.acos(cc), eps });
      }
      if (this.outs.length > 12000) this.outs.splice(0, this.outs.length - 12000);
      this.hist();
      if (this.firing <= 0) this.info();
    }
    if (this.playing) {
      this.t += this.rate * dt;
      if (this.t > this.T) this.t = -this.T;
    }
    if (this.frameSel === 'velocity') this.drawVelocity(dt);
    else this.drawSpace(dt);
  }
  private arrow(
    o: [number, number, number],
    v: [number, number, number],
    c: ArrayLike<number>,
    w = 3,
    a = 1,
  ): [number, number, number] {
    const L = this.app.world.over,
      e: [number, number, number] = [o[0] + v[0], o[1] + v[1], o[2] + v[2]],
      l = Math.hypot(...v);
    if (l < 0.02) return e;
    L.add(o[0], o[1], o[2], e[0], e[1], e[2], c, a, a, w);
    const u = v.map((q) => q / l),
      cam = this.app.stage.camera.position,
      s = new THREE.Vector3(...(u as [number, number, number]))
        .cross(new THREE.Vector3(cam.x - e[0], cam.y - e[1], cam.z - e[2]))
        .normalize(),
      k = Math.min(0.42, l * 0.35);
    for (const q of [-1, 1])
      L.add(
        e[0],
        e[1],
        e[2],
        e[0] - u[0] * k + q * s.x * k * 0.42,
        e[1] - u[1] * k + q * s.y * k * 0.42,
        e[2] - u[2] * k + q * s.z * k * 0.42,
        c,
        a,
        a,
        w,
      );
    return e;
  }
  private drawSpace(dt: number): void {
    const w = this.app.world,
      M = this.m1 + this.m2,
      lab = this.frameSel === 'lab',
      V = this.after.cm,
      pos = (t: number): [[number, number], [number, number]] => {
        const r = this.sep(t),
          cx = lab ? V[0] * 1e-2 * t : 0,
          cy = lab ? V[1] * 1e-2 * t : 0;
        return [
          [(cx + (this.m2 / M) * r[0]) * U, (cy + (this.m2 / M) * r[1]) * U],
          [(cx - (this.m1 / M) * r[0]) * U, (cy - (this.m1 / M) * r[1]) * U],
        ];
      };
    w.lines.clear();
    w.over.clear();
    const [p1, p2] = pos(this.t),
      after = this.t > 0 && !this.miss,
      rad = (this.dA / 2) * U;
    w.put(0, p1[0], p1[1], 0, rad);
    w.color(0, c1);
    w.put(1, p2[0], p2[1], 0, rad);
    w.color(1, c2);
    w.commit(dt, 2);
    const n = 90;
    let q0 = pos(-this.T);
    for (let i = 1; i <= n; i++) {
      const t = -this.T + (2 * this.T * i) / n,
        q = pos(t),
        a = t <= this.t ? 0.85 : 0.2;
      w.lines.add(q0[0][0], q0[0][1], 0, q[0][0], q[0][1], 0, c1, a, a, 1.8);
      w.lines.add(q0[1][0], q0[1][1], 0, q[1][0], q[1][1], 0, c2, a, a, 1.8);
      q0 = q;
    }
    const F = 4.2 / Math.max(400, this.cr),
      rel = (v: Vec3): [number, number, number] =>
        lab ? [v[0] * F, v[1] * F, 0] : [(v[0] - V[0]) * F, (v[1] - V[1]) * F, 0],
      L = this.L,
      set = (k: string, e: [number, number, number], on: boolean) => {
        L[k].show = on;
        L[k].at.set(e[0], e[1] + 0.32, e[2]);
      };
    for (const k in L) L[k].show = false;
    const a = this.after;
    if (this.show.vec) {
      set(after ? 'v1p' : 'v1', this.arrow([p1[0], p1[1], 0], rel(after ? a.v1 : this.v1), c1), true);
      set(after ? 'v2p' : 'v2', this.arrow([p2[0], p2[1], 0], rel(after ? a.v2 : this.v2), c2), true);
    }
    const gy = -5.2;
    if (this.show.rel) {
      set('g', this.arrow([-6.2, gy, 0], [a.g[0] * F, a.g[1] * F, 0], dim), true);
      if (after || this.miss) set('gp', this.arrow([-6.2, gy, 0], [a.gp[0] * F, a.gp[1] * F, 0], ink), true);
    }
    if (this.show.cm && lab) {
      const c = [V[0] * 1e-2 * this.t * U, V[1] * 1e-2 * this.t * U] as [number, number];
      set(
        'V',
        this.arrow([c[0], c[1], 0], [V[0] * F, V[1] * F, 0], [0.62, 0.86, 0.68]),
        Math.hypot(V[0], V[1]) * F > 0.1,
      );
    }
    if (this.show.imp && this.b > 0.02) {
      const [ex, ey] = this.gh,
        [px, py] = this.ph2,
        b = this.b * this.dA * U,
        l = 9;
      for (let i = 0; i < 26; i++) {
        const s = -l + (2 * l * i) / 26,
          e = s + l / 26;
        w.over.add(p2[0] + s * ex, p2[1] + s * ey, 0, p2[0] + e * ex, p2[1] + e * ey, 0, dim, 0.5, 0.5, 1);
        w.over.add(
          p2[0] + s * ex + b * px,
          p2[1] + s * ey + b * py,
          0,
          p2[0] + e * ex + b * px,
          p2[1] + e * ey + b * py,
          0,
          dim,
          0.5,
          0.5,
          1,
        );
      }
      const at = -3.4;
      w.over.add(
        p2[0] + at * ex,
        p2[1] + at * ey,
        0,
        p2[0] + at * ex + b * px,
        p2[1] + at * ey + b * py,
        0,
        ink,
        1,
        1,
        2,
      );
      L.b.show = true;
      L.b.at.set(p2[0] + (at - 0.35) * ex + 0.5 * b * px, p2[1] + (at - 0.35) * ey + 0.5 * b * py, 0);
      if (after || this.miss) {
        let p = [1.5 * ex, 1.5 * ey];
        const O = [-6.2, gy];
        for (let i = 1; i <= 24; i++) {
          const x = (this.chi * i) / 24,
            q = [1.5 * (Math.cos(x) * ex + Math.sin(x) * px), 1.5 * (Math.cos(x) * ey + Math.sin(x) * py)];
          w.over.add(O[0] + p[0], O[1] + p[1], 0, O[0] + q[0], O[1] + q[1], 0, ink, 0.8, 0.8, 1.4);
          p = q;
        }
        if (this.show.rel) {
          L.chi.show = true;
          const x = this.chi / 2;
          L.chi.at.set(
            O[0] + 1.95 * (Math.cos(x) * ex + Math.sin(x) * px),
            O[1] + 1.95 * (Math.cos(x) * ey + Math.sin(x) * py),
            0,
          );
        }
      }
    }
    this.disc.visible = this.show.sigma && this.model !== 'LJ';
    if (this.disc.visible) {
      const [ex, ey] = this.gh,
        at = -6.4;
      this.disc.position.set(p2[0] + at * ex, p2[1] + at * ey, 0);
      this.disc.scale.setScalar(this.dA * U);
      this.disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(ex, ey, 0));
      const R = this.dA * U,
        [px, py] = this.ph2;
      for (let i = 0; i < 72; i++) {
        const u = (i / 72) * 6.2832,
          v = ((i + 1) / 72) * 6.2832;
        w.lines.add(
          p2[0] + at * ex + R * Math.cos(u) * px,
          p2[1] + at * ey + R * Math.cos(u) * py,
          R * Math.sin(u),
          p2[0] + at * ex + R * Math.cos(v) * px,
          p2[1] + at * ey + R * Math.cos(v) * py,
          R * Math.sin(v),
          dim,
          0.9,
          0.9,
          1.4,
        );
      }
      const hb = this.b * this.dA * U;
      if (this.b < 1.4) {
        w.lines.add(
          p2[0] + (at - 0.02) * ex + hb * px,
          p2[1] + (at - 0.02) * ey + hb * py,
          -0.12,
          p2[0] + (at - 0.02) * ex + hb * px,
          p2[1] + (at - 0.02) * ey + hb * py,
          0.12,
          c1,
          1,
          1,
          5,
        );
      }
      L.sig.show = true;
      L.sig.at.set(p2[0] + at * ex - (R + 0.5) * px, p2[1] + at * ey - (R + 0.5) * py, 0);
    }
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.setB(
      this.model === 'VSS' && this.after.chi > 0
        ? '**Two molecules, drawn to scale.** The outgoing direction follows the VSS law, not the contact of the spheres.'
        : '**Two molecules, drawn to scale.** 1 Å is 10⁻¹⁰ m.',
    );
  }
  private lastB = '';
  private setB(t: string, kind: 'molecule' | 'illustration' = 'molecule'): void {
    if (t !== this.lastB) {
      this.lastB = t;
      this.badge = { kind, text: t };
      this.app.setBadge(this.badge);
    }
  }
  private drawVelocity(dt: number): void {
    const w = this.app.world,
      F = 7.2 / Math.max(500, this.cr),
      M = this.m1 + this.m2,
      V = this.after.cm,
      O: [number, number, number] = [-V[0] * F, -V[1] * F, 0],
      a = this.after,
      r1 = (this.m2 / M) * this.cr * F,
      r2 = (this.m1 / M) * this.cr * F,
      L = this.L;
    w.lines.clear();
    w.over.clear();
    for (const k in L) L[k].show = false;
    this.disc.visible = false;
    const lab = (k: string, e: [number, number, number]) => {
      L[k].show = true;
      L[k].at.set(e[0], e[1] + 0.34, e[2]);
    };
    const ring = (r: number, c: ArrayLike<number>, al: number) => {
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < 60; i++) {
          const q = (s: number) =>
              k === 0
                ? [r * Math.cos(s), r * Math.sin(s), 0]
                : k === 1
                  ? [r * Math.cos(s), 0, r * Math.sin(s)]
                  : [0, r * Math.cos(s), r * Math.sin(s)],
            A = q((i / 60) * 6.2832),
            B = q(((i + 1) / 60) * 6.2832);
          w.lines.add(A[0], A[1], A[2], B[0], B[1], B[2], c, al, al, 1.1);
        }
    };
    ring(r1, c1, 0.5);
    if (Math.abs(r1 - r2) > 0.05) ring(r2, c2, 0.5);
    lab('v1', this.arrow(O, [this.v1[0] * F, this.v1[1] * F, 0], c1));
    lab('v2', this.arrow(O, [this.v2[0] * F, this.v2[1] * F, 0], c2));
    lab('V', this.arrow(O, [V[0] * F, V[1] * F, 0], [0.62, 0.86, 0.68]));
    lab('v1p', this.arrow(O, [a.v1[0] * F, a.v1[1] * F, 0], c1, 2, 0.75));
    lab('v2p', this.arrow(O, [a.v2[0] * F, a.v2[1] * F, 0], c2, 2, 0.75));
    w.over.add(
      (this.v2[0] - V[0]) * F,
      (this.v2[1] - V[1]) * F,
      0,
      (this.v1[0] - V[0]) * F,
      (this.v1[1] - V[1]) * F,
      0,
      dim,
      0.8,
      0.8,
      1.6,
    );
    L.g.show = true;
    L.g.at.set((this.v1[0] - V[0]) * F * 0.45, (this.v1[1] - V[1]) * F * 0.45 + 0.3, 0);
    let n = 0;
    const [ex, ey] = this.gh,
      [px, py] = this.ph2;
    for (const o of this.outs.slice(-4000)) {
      const c = Math.cos(o.chi),
        s = Math.sin(o.chi),
        ce = Math.cos(o.eps),
        se = Math.sin(o.eps);
      w.put(n, r1 * (c * ex + s * ce * px), r1 * (c * ey + s * ce * py), r1 * s * se, 0.035);
      w.color(n++, c1, 1);
      w.put(n, -r2 * (c * ex + s * ce * px), -r2 * (c * ey + s * ce * py), -r2 * s * se, 0.035);
      w.color(n++, c2, 1);
    }
    w.commit(dt, n);
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.setB(
      this.outs.length
        ? '**Each dot is the velocity of one molecule after one random collision.** Axes are velocities, not positions.'
        : '**This is velocity space.** Arrows are velocities; the sphere holds every outcome that conserves momentum and energy.',
      'illustration',
    );
    void SPEED;
  }
  parameters() {
    return {
      gas: this.g.name,
      model: this.model,
      b_over_d: this.b,
      diameter_angstrom: this.dA,
      mass_ratio: this.ratio,
      v1_m_s: this.s1,
      v2_m_s: this.s2,
      angle_deg: (this.th * 180) / Math.PI,
      chi_deg: (this.chi * 180) / Math.PI,
      momentum_error: this.after.dP,
      energy_error: this.after.dE,
    };
  }
}
