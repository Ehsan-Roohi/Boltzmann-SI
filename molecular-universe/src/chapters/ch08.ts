import * as THREE from 'three';
import { Chapter, type Level, type TourStep } from '../app/chapter';
import { C, SPEED, hex } from '../engine/colors';
import { solid } from '../engine/surface';
import { SHARED } from '../engine/cloud';
import { choice, colorbar, group, para, readout, select, slider, type Control, type Readout } from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { fmt, int } from '../ui/dom';
import { tex } from '../ui/tex';
import { Rng } from '../physics/rng';
import { reflect, cllNormalPdf, cllTangentPdf, type GsiKind, type GsiModel } from '../physics/gsi';
import { sampleFluxNormal } from '../physics/maxwell';
import { KB } from '../physics/constants';
import { GASES } from '../physics/gases';
import type { LabelHandle } from '../engine/stage';

const CAP = 4000,
  H = 4.6,
  PX = -4.4,
  VX = 5.0; // stored reflections, height of the box, centres of the two views
type Src = 'beam' | 'gas';

/** Chapter 8: what a wall does to the molecules that hit it. */
export class SurfaceChapter extends Chapter {
  readonly id = 'surfaces';
  readonly title = 'Gas and surface';
  readonly short = 'Surfaces';
  readonly blurb =
    'Send molecules against a wall. Does it act as a mirror, does it forget them, or something in between?';
  readonly story: Record<Level, string> = {
    1: `A molecule that hits a wall may bounce like a ball from a mirror. More often it is trapped for a moment, takes up the temperature of the wall and leaves in a new direction, having forgotten where it came from.

On the left you see the molecules, on the right their velocities: those that arrive below the line, those that leave above it.

Change the wall and see how much the molecules remember.`,
    2: `**Specular** reflection reverses the normal velocity. It exerts pressure but no friction. **Diffuse** reflection draws a new velocity from the Maxwellian of the wall, and the directions follow the cosine law.

**Maxwell** (1879) mixed the two: a share $\\alpha$ of molecules is reflected diffusely. The **accommodation coefficient** of a quantity $\\varphi$ measures how far the wall gets its way,

$$\\alpha_\\varphi=\\frac{\\varphi_i-\\varphi_r}{\\varphi_i-\\varphi_w},$$

zero for a mirror and one for complete accommodation.`,
    3: `The **Cercignani–Lampis–Lord** kernel accommodates normal energy and tangential momentum separately and obeys reciprocity, so a gas in equilibrium with the wall stays in equilibrium. Lord’s algorithm samples it exactly. The curves are its analytic densities.

Compare a beam under Maxwell’s model and under CLL with equal coefficients. The first gives a sharp specular spike on a diffuse background, the second one broad lobe, closer to what molecular-beam experiments show.

The accommodation coefficients in the panel are measured from the reflected molecules, not copied from the sliders.`,
  };
  readonly compact = true;
  private kind: GsiKind = 'diffuse';
  private al = 0.8;
  private an = 0.6;
  private st = 0.6;
  private Tw = 300;
  private Tg = 300;
  private Uw = 0;
  private src: Src = 'beam';
  private V = 900;
  private th = 45;
  private gas = GASES.Ar;
  private playing = true;
  private rate = 1;
  private rng = new Rng(31);
  /** incident and reflected velocity (m/s) of stored events: n, t1, t2, n', t1', t2' */
  private ev = new Float32Array(CAP * 6);
  private n = 0;
  private h = 0;
  private fly: { v: number[]; w: number[]; t: number; x: number; z: number; tag: number }[] = [];
  private due = 0;
  private sum = new Float64Array(8);
  private R: Record<string, Readout> = {};
  private pt!: Plot;
  private pn!: Plot;
  private pa!: Plot;
  private tUI = 0;
  private sl: Record<string, Control> = {};
  private lab: Record<string, LabelHandle> = {};
  private plate!: THREE.Mesh;
  private shift = 0;
  private preset!: { set: (v: string, s?: boolean) => void };

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    rate: {
      min: 0.1,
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
      say: 'A beam of argon meets a perfect mirror. Every molecule leaves at the angle at which it came, and with the same speed. On the right, all reflected velocities fall on one point.',
      do: () => this.put({ kind: 'specular', src: 'beam' }),
    },
    {
      say: 'Diffuse reflection. The molecules leave with the temperature of the wall and in random directions. Nothing in the cloud on the right tells you where the beam came from.',
      do: () => this.put({ kind: 'diffuse', src: 'beam' }),
    },
    {
      say: 'Maxwell’s compromise: part mirror, part diffuse. The spike and the cloud exist side by side.',
      do: () => this.put({ kind: 'maxwell', al: 0.6, src: 'beam' }),
    },
    {
      say: 'The model of Cercignani, Lampis and Lord. One smooth lobe, because each molecule keeps a part of its velocity.',
      do: () => this.put({ kind: 'cll', an: 0.4, st: 0.4, src: 'beam' }),
    },
    {
      say: 'A gas at rest in front of a moving wall. Molecules leave with a share of the wall’s velocity. That is friction, seen one molecule at a time.',
      do: () => this.put({ kind: 'diffuse', src: 'gas', Uw: 250 }),
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig,
      nar = this.app.stage.width < this.app.stage.height;
    r.flyTo({ target: [0, nar ? 0.2 : 1.2, 0], yaw: 0.0, pitch: 0.16, dist: nar ? 40 : 22 }, 1.5);
    r.min = 6;
    r.max = 60;
    SHARED.uFog0.value = 28;
    this.plate = solid(new THREE.BoxGeometry(8.6, 0.3, 5.6), '#8ea6c0');
    this.plate.position.set(PX, -2.45, 0);
    root.add(this.plate);
    const upd = () => this.clear();
    const S = (k: string, o: Parameters<typeof slider>[0]) => (this.sl[k] = slider(o));
    const km = choice<GsiKind>({
      label: 'Reflection',
      options: [
        { id: 'specular', label: 'Specular' },
        { id: 'diffuse', label: 'Diffuse' },
        { id: 'maxwell', label: 'Maxwell' },
        { id: 'cll', label: 'CLL' },
      ],
      value: this.kind,
      on: (v) => {
        this.kind = v;
        this.show();
        upd();
      },
    });
    this.ck = km;
    const cs = choice<Src>({
      label: 'Arriving molecules',
      options: [
        { id: 'beam', label: 'A beam' },
        { id: 'gas', label: 'A gas' },
      ],
      value: this.src,
      on: (v) => {
        this.src = v;
        this.show();
        upd();
      },
    });
    this.cs = cs;
    S('al', {
      label: 'Diffuse share',
      sym: '\\alpha',
      min: 0,
      max: 1,
      value: this.al,
      step: 0.01,
      on: (v) => {
        this.al = v;
        upd();
      },
    });
    S('an', {
      label: 'Normal energy',
      sym: '\\alpha_n',
      min: 0,
      max: 1,
      value: this.an,
      step: 0.01,
      on: (v) => {
        this.an = v;
        upd();
      },
    });
    S('st', {
      label: 'Tangential momentum',
      sym: '\\sigma_t',
      min: 0,
      max: 1,
      value: this.st,
      step: 0.01,
      on: (v) => {
        this.st = v;
        upd();
      },
    });
    S('Tw', {
      label: 'Wall temperature',
      sym: 'T_w',
      min: 50,
      max: 1500,
      value: this.Tw,
      step: 10,
      unit: 'K',
      on: (v) => {
        this.Tw = v;
        upd();
      },
    });
    S('Uw', {
      label: 'Wall velocity',
      sym: 'U_w',
      min: -600,
      max: 600,
      value: this.Uw,
      step: 10,
      unit: 'm/s',
      on: (v) => {
        this.Uw = v;
        upd();
      },
    });
    S('V', {
      label: 'Speed of the beam',
      sym: 'V',
      min: 100,
      max: 3000,
      value: this.V,
      step: 10,
      unit: 'm/s',
      on: (v) => {
        this.V = v;
        upd();
      },
    });
    S('th', {
      label: 'Angle from the normal',
      sym: '\\theta_i',
      min: 0,
      max: 80,
      value: this.th,
      step: 1,
      format: (v) => `${Math.round(v)}°`,
      on: (v) => {
        this.th = v;
        upd();
      },
    });
    S('Tg', {
      label: 'Gas temperature',
      sym: 'T_g',
      min: 50,
      max: 1500,
      value: this.Tg,
      step: 10,
      unit: 'K',
      on: (v) => {
        this.Tg = v;
        upd();
      },
    });
    this.preset = select({
      label: 'Measured surface',
      options: [
        { id: '', label: 'Own values' },
        { id: 'Ar', label: 'Argon, 0.95' },
        { id: 'N2', label: 'Nitrogen, 0.85' },
        { id: 'He', label: 'Helium, 0.45' },
      ],
      value: '',
      on: (v) => {
        if (!v) return;
        this.gas = GASES[v];
        this.put({ kind: 'maxwell', al: v === 'Ar' ? 0.95 : v === 'N2' ? 0.85 : 0.45 }, false);
        this.app.setBadge(this.mkBadge());
      },
    });
    this.R = {
      E: readout('Energy', '', { sym: '\\alpha_E' }),
      n: readout('Normal momentum', '', { sym: '\\alpha_{p}' }),
      t: readout('Tangential momentum', '', { sym: '\\sigma_t' }),
      p: readout('Pressure, compared with a mirror'),
      N: readout('Molecules counted'),
    };
    this.pt = new Plot({
      title: 'Velocity along the wall',
      x: { label: 'Tangential velocity (m/s)' },
      y: { label: 'Probability per km/s', min: 0 },
      height: 150,
    });
    this.pn = new Plot({
      title: 'Velocity away from the wall',
      x: { label: 'Normal velocity (m/s)' },
      y: { label: 'Probability per km/s', min: 0 },
      height: 150,
    });
    this.pa = new Plot({
      title: 'Direction of departure',
      x: { label: 'Angle in the plane of incidence (degrees)', min: -90, max: 90 },
      y: { label: 'Flux per solid angle', min: 0 },
      height: 150,
    });
    this.pa.el.dataset.min = '2';
    this.plots.push(this.pt, this.pn, this.pa);
    panel.append(
      group(
        null,
        km.el,
        this.sl.al.el,
        this.sl.an.el,
        this.sl.st.el,
        this.sl.Tw.el,
        this.sl.Uw.el,
        (this.preset as unknown as { el: HTMLElement }).el,
        para(
          'Thermal accommodation near 0.95, 0.85 and 0.45 was measured for argon, nitrogen and helium on untreated metals and silicon (Trott and co-workers, 2011). Here it is used as the diffuse share of Maxwell’s model.',
          'hint',
        ),
      ),
      group(null, cs.el, this.sl.V.el, this.sl.th.el, this.sl.Tg.el),
      group('Accommodation, measured', this.R.E.el, this.R.t.el, this.R.n.el, this.R.p.el, this.R.N.el),
      group(null, this.pt.el, this.pn.el, this.pa.el),
      group(
        'Colour',
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: '0' },
            { p: 1 / 2.4, t: 'mean at the wall’s T' },
            { p: 1, t: '2.4 ×' },
          ],
          'Speed',
        ),
      ),
    );
    this.show();
    this.clear();
    this.badge = this.mkBadge();
  }
  private ck!: { set: (v: GsiKind, s?: boolean) => void };
  private cs!: { set: (v: Src, s?: boolean) => void };
  private mkBadge() {
    return {
      kind: 'illustration' as const,
      text: `**Each sphere is one ${this.gas.name.toLowerCase()} molecule** reflected by a statistical wall model. The atoms of the wall are not simulated, so no trajectory inside the surface is shown.`,
    };
  }
  exit(): void {
    this.lab = {};
    this.fly = [];
  }
  reset(): void {
    Object.assign(this, {
      kind: 'diffuse',
      al: 0.8,
      an: 0.6,
      st: 0.6,
      Tw: 300,
      Tg: 300,
      Uw: 0,
      src: 'beam',
      V: 900,
      th: 45,
      gas: GASES.Ar,
    });
    this.syncAll();
    this.playing = true;
    this.app.setBadge(this.mkBadge());
  }
  private put(
    o: Partial<{ kind: GsiKind; al: number; an: number; st: number; src: Src; Uw: number }>,
    clearPreset = true,
  ): void {
    Object.assign(this, { Uw: 0 }, o);
    if (clearPreset) this.preset.set('', true);
    this.syncAll();
    this.playing = true;
  }
  private syncAll(): void {
    for (const k of Object.keys(this.sl)) this.sl[k].set((this as unknown as Record<string, number>)[k], true);
    this.ck.set(this.kind, true);
    this.cs.set(this.src, true);
    this.show();
    this.clear();
  }
  private show(): void {
    const v = (k: string, b: boolean) => {
      this.sl[k].el.style.display = b ? '' : 'none';
    };
    v('al', this.kind === 'maxwell');
    v('an', this.kind === 'cll');
    v('st', this.kind === 'cll');
    v('V', this.src === 'beam');
    v('th', this.src === 'beam');
    v('Tg', this.src === 'gas');
  }
  private clear(): void {
    this.n = this.h = 0;
    this.sum.fill(0);
    this.fly = [];
  }
  private get model(): GsiModel {
    return { kind: this.kind, alpha: this.al, alphaN: this.an, sigmaT: this.st };
  }
  private event(): { v: number[]; w: number[] } {
    const s = Math.sqrt((KB * this.Tw) / this.gas.m),
      g = Math.sqrt((KB * this.Tg) / this.gas.m),
      a = (this.th * Math.PI) / 180,
      r = this.rng,
      v =
        this.src === 'beam'
          ? [-this.V * Math.cos(a), this.V * Math.sin(a), 0]
          : [-sampleFluxNormal(r, g), g * r.normal(), g * r.normal()],
      w = [v[0], v[1] - this.Uw, v[2]];
    reflect(this.model, r, w, s);
    w[1] += this.Uw;
    const k = 6 * this.h,
      S = this.sum;
    for (let i = 0; i < 3; i++) {
      this.ev[k + i] = v[i];
      this.ev[k + 3 + i] = w[i];
    }
    this.h = (this.h + 1) % CAP;
    this.n = Math.min(CAP, this.n + 1);
    S[0]++;
    S[1] -= v[0];
    S[2] += w[0];
    S[3] += v[1];
    S[4] += w[1];
    const E = (q: number[]) => q[0] ** 2 + (q[1] - this.Uw) ** 2 + q[2] ** 2;
    S[5] += E(v);
    S[6] += E(w);
    return { v, w };
  }

  frame(dt: number): void {
    const w = this.app.world,
      y0 = -2.3,
      scale = 3.1 / 1000,
      slow = this.src === 'beam' ? this.V : Math.sqrt((8 * KB * this.Tg) / Math.PI / this.gas.m),
      u = 5.2 / Math.max(400, slow); // scene units per (m/s) per second, so that a crossing stays comfortable to watch
    if (this.playing) {
      for (let i = 0; i < 24 && this.n < CAP; i++) this.event();
      this.due += dt * 34 * this.rate;
      while (this.due > 1) {
        this.due--;
        const e = this.event(),
          t = Math.min(1.6, (H * 1.05) / (-e.v[0] * u)),
          spread = this.src === 'beam' ? 0.55 : 3.2;
        this.fly.push({
          ...e,
          t: -t,
          x: PX + (this.rng.next() - 0.5) * 2 * spread,
          z: (this.rng.next() - 0.5) * 2 * Math.min(2, spread),
          tag: this.rng.next(),
        });
      }
      const d = dt * this.rate;
      for (const q of this.fly) q.t += d;
      this.fly = this.fly.filter(
        (q) => q.t < 0 || (q.w[0] * u * q.t < H && Math.abs(q.x + q.w[1] * u * q.t - PX) < 5.2 && q.t < 5),
      );
      this.shift += d * this.Uw * u;
    }
    w.lines.clear();
    w.over.clear();
    let n = 0;
    const cb = Math.sqrt((8 * KB * this.Tw) / Math.PI / this.gas.m);
    for (const q of this.fly) {
      const v = q.t < 0 ? q.v : q.w,
        X = q.x + v[1] * u * q.t,
        Y = y0 + 0.09 + v[0] * u * q.t,
        Z = q.z + v[2] * u * q.t;
      if (Math.abs(X - PX) > 4.6 || Y > y0 + H + 0.4) continue;
      w.put(n, X, Y, Z, 0.085);
      const sp = Math.hypot(v[0], v[1], v[2]) / cb;
      SPEED.put(sp, w.tc, 4 * n);
      w.tc[4 * n + 3] = 1;
      const c = w.tc.subarray(4 * n, 4 * n + 3);
      n++;
      if (q.t > 0) w.lines.add(q.x, y0 + 0.09, q.z, X, Y, Z, [c[0], c[1], c[2]], 0.12, 0.7, 1.5);
      else {
        const L = 0.09;
        w.lines.add(X - v[1] * u * L, Y - v[0] * u * L, Z - v[2] * u * L, X, Y, Z, [c[0], c[1], c[2]], 0, 0.7, 1.4);
      }
    }
    const m = Math.min(this.n, 3000);
    for (let i = 0; i < m; i++) {
      const k = 6 * ((this.h - 1 - i + 2 * CAP) % CAP),
        e = this.ev;
      for (const o of this.src === 'gas' ? [0, 3] : [3]) {
        w.put(n, VX + e[k + o + 1] * scale, e[k + o] * scale, e[k + o + 2] * scale, 0.036);
        SPEED.put(Math.hypot(e[k + o], e[k + o + 1], e[k + o + 2]) / cb, w.tc, 4 * n);
        w.tc[4 * n + 3] = o === 0 ? 0.55 : 1;
        n++;
      }
    }
    if (this.src === 'beam') {
      const a = (this.th * Math.PI) / 180;
      w.put(n, VX + this.V * Math.sin(a) * scale, -this.V * Math.cos(a) * scale, 0, 0.11);
      w.color(n++, hex(C.ink), 1);
    }
    w.commit(dt, n);
    const ink = [0.93, 0.96, 0.98],
      dim = [0.66, 0.75, 0.85];
    for (let i = 0; i < 9; i++) {
      let f = i / 9 + this.shift / 8.6;
      f -= Math.floor(f);
      const x = PX - 4.3 + 8.6 * f;
      w.lines.add(x, y0 + 0.012, -2.8, x, y0 + 0.012, 2.8, ink, 0.4, 0.4, 1.3);
      w.lines.add(x, y0, 2.805, x, y0 - 0.3, 2.805, ink, 0.55, 0.55, 1.3);
    }
    w.lines.add(VX - 3.7, 0, 0, VX + 3.7, 0, 0, ink, 0.7, 0.7, 1.3);
    w.lines.add(VX, -3.2, 0, VX, 3.4, 0, dim, 0.7, 0.7, 1.1);
    w.lines.add(VX, 0, -3.2, VX, 0, 3.2, dim, 0.5, 0.5, 1.1);
    for (const [a, b] of [
      [-3.7, -3.2],
      [3.7, -3.2],
    ])
      w.lines.add(VX + a, 0, b, VX + a, 0, 3.2, dim, 0.25, 0.25, 1);
    w.lines.add(VX - 3.7, 0, 3.2, VX + 3.7, 0, 3.2, dim, 0.25, 0.25, 1);
    w.lines.add(VX - 3.7, 0, -3.2, VX + 3.7, 0, -3.2, dim, 0.25, 0.25, 1);
    if (this.Uw) {
      const x = VX + this.Uw * scale;
      w.over.add(x, -0.2, 0, x, 0.2, 0, ink, 1, 1, 2);
    }
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.L('a', 'Molecules at the wall', PX, 3.0, 0);
    this.L('b', 'Their velocities', VX, 3.95, 0);
    this.L('c', 'leaving', VX - 3.6, 0.42, 3.2, 'dim');
    this.L('d', 'arriving', VX - 3.6, -0.55, 3.2, 'dim');
    this.L('e', tex('v_n'), VX + 0.3, 3.35, 0, 'dim');
    this.L('f', tex('v_t'), VX + 4.0, 0, 0, 'dim');
    this.tUI += dt;
    if (this.tUI > 0.2) {
      this.tUI = 0;
      this.ui();
    }
  }
  private L(k: string, html: string, x: number, y: number, z: number, cls = ''): void {
    const l = this.lab[k];
    if (!l || !l.el.isConnected) this.lab[k] = this.app.stage.label(html, new THREE.Vector3(x, y, z), cls);
  }
  private ui(): void {
    const S = this.sum,
      N = S[0];
    if (N < 30) return;
    const m = this.gas.m,
      s = Math.sqrt((KB * this.Tw) / m),
      vm = Math.SQRT2 * s,
      Ew = (4 * KB * this.Tw) / m,
      pnw = Math.sqrt(Math.PI / 2) * s,
      R = this.R,
      out = (x: number) => (Math.abs(x) < 5e-4 ? '0.000' : x.toFixed(3)).replace('-', '−');
    const dE = S[5] / N - Ew,
      dt = S[3] / N - this.Uw,
      dn = S[1] / N - pnw;
    R.E.set(
      Math.abs(dE) > 0.03 * Ew ? out((S[5] - S[6]) / N / dE) : '–',
      Math.abs(dE) > 0.03 * Ew ? '' : 'the gas already has the energy of the wall',
    );
    R.t.set(
      Math.abs(dt) > 12 ? out((S[3] - S[4]) / N / dt) : '–',
      Math.abs(dt) > 12 ? '' : 'no tangential velocity relative to the wall',
    );
    R.n.set(
      Math.abs(dn) > 0.05 * pnw ? out((S[1] - S[2]) / N / dn) : '–',
      Math.abs(dn) > 0.05 * pnw ? '' : 'same normal momentum as the wall gives',
    );
    R.p.set(`${((100 * (S[1] + S[2])) / (2 * S[1])).toFixed(0)} %`);
    R.N.set(int(N));
    const nb = 48,
      vmax = Math.max(
        3.4 * s + Math.abs(this.Uw),
        this.src === 'beam' ? this.V * 1.15 : 3.4 * Math.sqrt((KB * this.Tg) / m),
      ),
      hist = (o: number, lo: number, hi: number) => {
        const y = new Float64Array(nb),
          d = (hi - lo) / nb;
        for (let i = 0; i < this.n; i++) {
          const b = Math.floor((this.ev[6 * i + o] - lo) / d);
          if (b >= 0 && b < nb) y[b]++;
        }
        return { x: Float64Array.from(y, (_, i) => lo + (i + 0.5) * d), y: y.map((q) => (1000 * q) / this.n / d) };
      };
    const T = hist(4, -vmax, vmax),
      Q = hist(3, 0, vmax),
      a = (this.th * Math.PI) / 180,
      vt = this.V * Math.sin(a),
      vn = this.V * Math.cos(a),
      X = Float64Array.from({ length: 141 }, (_, i) => -vmax + (i * 2 * vmax) / 140),
      Y = Float64Array.from({ length: 141 }, (_, i) => (i * vmax) / 140);
    const dif = (v: number) => (1000 * Math.exp(-((v - this.Uw) ** 2) / (vm * vm))) / (Math.sqrt(Math.PI) * vm),
      difn = (v: number) => ((1000 * 2 * v) / (vm * vm)) * Math.exp((-v * v) / (vm * vm));
    let ft: ((v: number) => number) | null = null,
      fn: ((v: number) => number) | null = null;
    const g = Math.sqrt((2 * KB * this.Tg) / m),
      gasT = (v: number) => (1000 * Math.exp((-v * v) / (g * g))) / (Math.sqrt(Math.PI) * g),
      gasN = (v: number) => ((1000 * 2 * v) / (g * g)) * Math.exp((-v * v) / (g * g)),
      k = this.kind;
    if (k === 'diffuse') {
      ft = dif;
      fn = difn;
    } else if (k === 'maxwell') {
      ft = (v) => this.al * dif(v) + (this.src === 'gas' ? (1 - this.al) * gasT(v) : 0);
      fn = (v) => this.al * difn(v) + (this.src === 'gas' ? (1 - this.al) * gasN(v) : 0);
    } else if (k === 'specular' && this.src === 'gas') {
      ft = gasT;
      fn = gasN;
    } else if (k === 'cll' && this.src === 'beam') {
      ft = (v) => (1000 / vm) * cllTangentPdf((vt - this.Uw) / vm, (v - this.Uw) / vm, this.st);
      fn = (v) => (1000 / vm) * cllNormalPdf(vn / vm, v / vm, this.an);
    }
    const mk = (
      H: { x: Float64Array; y: Float64Array },
      f: ((v: number) => number) | null,
      G: Float64Array,
    ): Series[] => [
      {
        id: 'h',
        name: 'Reflected molecules',
        mark: 'bars',
        color: 'rgba(238,244,250,.6)',
        x: H.x,
        y: H.y,
        source: 'live sampling',
      },
      ...(f
        ? [
            {
              id: 'f',
              name: 'Density of the model',
              mark: 'line' as const,
              color: C.boltz,
              x: G,
              y: G.map(f),
              source: 'analytical',
            },
          ]
        : []),
    ];
    const beam = this.src === 'beam';
    this.pt.set(mk(T, ft, X), beam ? [{ axis: 'x', at: vt, label: 'arriving' }] : []);
    this.pn.set(mk(Q, fn, Y), beam ? [{ axis: 'x', at: vn, label: 'arriving' }] : []);
    const na = 36,
      y = new Float64Array(na),
      sol = new Float64Array(na);
    let tot = 0;
    for (let i = 0; i < this.n; i++) {
      const a0 = this.ev[6 * i + 3],
        b = this.ev[6 * i + 4],
        c = this.ev[6 * i + 5],
        v = Math.hypot(a0, b, c);
      if (Math.abs(c) > 0.17 * v) continue;
      const q = Math.atan2(b, a0) * (180 / Math.PI),
        j = Math.floor(((q + 90) / 180) * na);
      if (j >= 0 && j < na) {
        y[j]++;
        tot++;
      }
    }
    for (let i = 0; i < na; i++) sol[i] = 1;
    const x = Float64Array.from(y, (_, i) => -90 + ((i + 0.5) * 180) / na);
    if (tot > 40) {
      const d = Math.PI / na,
        sum = tot * d;
      const S2: Series[] = [
        {
          id: 'h',
          name: 'Reflected molecules',
          mark: 'bars',
          color: 'rgba(238,244,250,.6)',
          x,
          y: y.map((q) => q / sum),
          source: 'live sampling',
        },
      ];
      if (k === 'diffuse' && !this.Uw)
        S2.push({
          id: 'c',
          name: 'Cosine law',
          mark: 'line',
          color: C.boltz,
          x: Float64Array.from({ length: 61 }, (_, i) => -90 + i * 3),
          y: Float64Array.from({ length: 61 }, (_, i) => Math.cos(((-90 + i * 3) * Math.PI) / 180) / 2),
          source: 'analytical',
        });
      this.pa.set(S2, beam ? [{ axis: 'x', at: this.th, label: 'mirror angle' }] : []);
    }
  }
  parameters() {
    return {
      gas: this.gas.name,
      model: this.kind,
      alpha: this.al,
      alpha_n: this.an,
      sigma_t: this.st,
      T_wall_K: this.Tw,
      U_wall_m_s: this.Uw,
      source: this.src,
      beam_speed_m_s: this.V,
      beam_angle_deg: this.th,
      T_gas_K: this.Tg,
    };
  }
}
