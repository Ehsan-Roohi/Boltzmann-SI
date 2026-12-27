import * as THREE from 'three';
import { Chapter, type Level, type Region, type TourStep } from '../app/chapter';
import { C, SPEED, hex, speciesRGB } from '../engine/colors';
import { button, buttons, choice, group, readout, slider, toggle, type Readout } from '../ui/controls';
import { Plot } from '../ui/plot';
import { fmt, int, sup } from '../ui/dom';
import { Edmd, type EdmdWall } from '../physics/edmd';
import { KB, ATM } from '../physics/constants';
import { GASES, cMean, dHS } from '../physics/gases';
import { SHARED } from '../engine/cloud';
import type { LabelHandle } from '../engine/stage';

const NX = 16,
  NV = 12;
/** ln n! by table and Stirling's series */
const LF = (() => {
  const t = new Float64Array(4001);
  for (let i = 1; i <= 4000; i++) t[i] = t[i - 1] + Math.log(i);
  return (n: number) => (n <= 4000 ? t[n] : n * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI * n) + 1 / (12 * n));
})();

/** Chapter 6: free expansion, coarse-grained entropy, and the reversal of every velocity. */
export class EntropyChapter extends Chapter {
  lead = 290;
  readonly id = 'entropy';
  readonly title = 'Entropy and the arrow of time';
  readonly short = 'Entropy';
  readonly blurb =
    'Pull out the partition, watch the gas spread, then reverse every velocity and see whether it finds its way back.';
  readonly story: Record<Level, string> = {
    1: `All molecules start on the left. Pull out the partition and they spread through the whole box. They never gather on one side again, although nothing forbids it.

Now **reverse every velocity**. The laws of motion work just as well backwards, so the molecules retrace their steps and crowd together on the left.

Wait longer before you reverse, or nudge a single molecule by a millionth, and the way back is lost. The order was hidden in exquisitely precise details.`,
    2: `Divide position and velocity into cells and count. A given set of counts $n_i$ can be realised in $W=N!/\\prod n_i!$ ways, and Boltzmann’s entropy is

$$S=k\\ln W .$$

It rises while the gas spreads and then **fluctuates**. It is not forced to rise at each step, and the plot shows that it does not. The chance to find all $N$ molecules on the left is $2^{-N}$.

Reversing the velocities brings $S$ down again. That is not a violation of the second law but a demonstration of what it is: a statement about overwhelmingly probable behaviour.`,
    3: `The gas is a set of hard spheres in molecular dynamics with elastic walls. The microscopic motion is reversible, and the fine-grained distribution keeps its entropy (Liouville). The plotted entropy is **coarse-grained**: $\\ln W$ for ${NX}×${NV} cells in $(x,v_x)$. Per molecule it equals $-H$ up to a constant, where $H=\\int f\\ln f$.

**Loschmidt (1876)** pointed out that for every motion with falling $H$ there is a reversed one with rising $H$. Boltzmann’s theorem escapes because it assumes molecular chaos **before** collisions. The reversed state violates exactly that: its molecules are correlated so as to meet again.

Errors grow by a factor of about $\\lambda/d$ in each collision. With 16-digit arithmetic the memory lasts for a handful of collisions per molecule. Reverse later than that and round-off alone destroys the return.`,
  };
  private md!: Edmd;
  private N = 1400;
  private L: [number, number, number] = [44, 22, 22];
  private S = 0.25;
  private open = false;
  private playing = true;
  private rate = 45;
  private two = false;
  private T = 293.15;
  private tOpen = 0;
  private tRev: number | null = null;
  private back = false;
  private nudge = false;
  private colour: 'speed' | 'origin' = 'origin';
  private side!: Uint8Array;
  private hs: { t: number[]; S: number[]; H: number[]; L: number[] } = { t: [], S: [], H: [], L: [] };
  private ps!: Plot;
  private pd!: Plot;
  private pn!: Plot;
  private cnt = new Float64Array(1);
  private R: Record<string, Readout> = {};
  private tUI = 0;
  private last = -1;
  private marks: { t: number; l: string }[] = [];
  private gate = 0;
  private bOpen!: HTMLButtonElement;
  private bRev!: HTMLButtonElement;
  private wall!: THREE.Mesh;
  private labs: LabelHandle[] = [];
  private d = 0.37;
  private S0 = 0;
  private Smax = 0;
  private best = 0;

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    step: () => {
      this.playing = false;
      this.go(1);
    },
    stepTitle: 'Advance 1 ps',
    rate: {
      min: 2,
      max: 400,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `1 s shows ${fmt(v, 2)} ps`,
    },
    clock: () => (this.md ? `${fmt(this.md.time, 3)} ps` : ''),
  };
  tour: TourStep[] = [
    {
      say: 'All the gas is on the left of a partition. On the right there is nothing.',
      do: () => {
        this.reset();
      },
      pose: { yaw: 0.35, pitch: 0.25, dist: 18 },
    },
    {
      say: 'Without the partition it expands. The entropy rises, quickly at first, and then only fluctuates.',
      do: () => {
        if (!this.open) this.release();
        this.playing = true;
      },
    },
    {
      say: 'The same expansion once more. After 95 picoseconds every velocity is reversed at the same instant. The molecules retrace their paths, and the entropy falls all the way back.',
      do: () => {
        this.nudge = false;
        this.reset();
        this.release();
        this.playing = true;
        this.auto = 95;
      },
    },
    {
      say: 'And again, a little longer, with one velocity changed by one part in a million before the reversal. The return fails. Irreversibility is the loss of information that no one can keep.',
      do: () => {
        this.nudge = true;
        this.reset();
        this.release();
        this.playing = true;
        this.auto = 190;
      },
    },
  ];
  private auto = 0;
  private view: 'S' | 'H' = 'S';

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    r.flyTo({ target: [0, 0, 0], yaw: 0.35, pitch: 0.25, dist: this.app.far(19.5) }, 1.4);
    r.min = 4;
    r.max = 45;
    SHARED.uFog0.value = 15;
    this.N = Math.min(2000, Math.max(900, Math.round(this.app.stage.quality.molecules * 0.4)));
    this.wall = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xbfd4e8,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.wall.rotation.y = Math.PI / 2;
    root.add(this.wall);
    this.ps = new Plot({
      title: 'Entropy of the coarse-grained state',
      x: { label: 'Time (ps)' },
      y: { label: 'S / Nk' },
      height: 178,
    });
    this.pn = new Plot({
      title: 'Share of the gas on the left',
      x: { label: 'Time (ps)' },
      y: { label: 'Fraction', min: 0, max: 1.02 },
      height: 128,
    });
    this.pd = new Plot({
      title: 'How often each split occurs',
      x: { label: 'Molecules on the left' },
      y: { label: 'Probability', min: 0 },
      height: 140,
    });
    this.plots.push(this.ps, this.pn, this.pd);
    this.pd.el.dataset.min = '2';
    this.R = {
      s: readout('Entropy now', 'k per molecule', { sym: 'S/Nk' }),
      f: readout('On the left'),
      c: readout('Collisions per molecule'),
      p: readout('Chance of all on the left at once'),
      e: readout('Return after reversal'),
    };
    this.bOpen = button('Pull out the partition', () => this.release(), 'main');
    this.bRev = button('Reverse all velocities', () => this.reverse());
    panel.append(
      group(
        null,
        buttons(this.bOpen, this.bRev),
        toggle({
          label: 'Nudge one molecule by one part in a million',
          value: this.nudge,
          on: (v) => {
            this.nudge = v;
          },
        }).el,
      ),
      group(
        null,
        choice<'S' | 'H'>({
          options: [
            { id: 'S', label: 'Entropy S' },
            { id: 'H', label: 'Boltzmann’s H' },
          ],
          value: this.view,
          on: (v) => {
            this.view = v;
            this.ui();
          },
        }).el,
        this.ps.el,
        this.R.s.el,
        this.R.c.el,
        this.R.e.el,
      ),
      group(null, this.pn.el, this.R.f.el, this.R.p.el),
      group(null, this.pd.el),
      group(
        'Start',
        choice({
          options: [
            { id: '1', label: 'Gas and vacuum' },
            { id: '2', label: 'Two gases' },
          ],
          value: this.two ? '2' : '1',
          on: (v) => {
            this.two = v === '2';
            this.reset();
          },
        }).el,
        slider({
          label: 'Number of molecules',
          min: 100,
          max: 4000,
          value: this.N,
          log: true,
          live: false,
          format: int,
          on: (v) => {
            this.N = Math.round(v);
            this.reset();
          },
        }).el,
        choice({
          label: 'Colour',
          options: [
            { id: 'origin', label: 'By side of origin' },
            { id: 'speed', label: 'By speed' },
          ],
          value: this.colour,
          on: (v) => {
            this.colour = v as 'speed';
          },
        }).el,
      ),
    );
    this.build();
  }
  exit(): void {
    this.labs = [];
  }
  private build(): void {
    this.N = 2 * Math.round(this.N / 2); // two gases need equal halves
    // the box keeps its proportions; density is chosen so that the mean free path is about half its length
    const n = (3 * ATM) / (KB * this.T),
      V = this.N / (n * 1e-27),
      a = Math.cbrt(V / 2);
    this.L = [2 * a, a, a];
    this.S = 11 / this.L[0];
    const W: EdmdWall = { kind: 'specular' },
      md = (this.md = new Edmd({
        n: this.N,
        L: this.L,
        walls: [
          [W, W],
          [W, W],
          [W, W],
        ],
        seed: 1 + Math.floor(Math.random() * 1e6),
      }));
    const A = GASES.N2,
      B = GASES.O2;
    this.d = dHS(A, this.T) * 1e9;
    this.side = new Uint8Array(this.N);
    for (let i = 0; i < this.N; i++) {
      const s = this.two && i % 2 ? 1 : 0;
      this.side[i] = s;
      md.sp[i] = s;
      const g = s ? B : A;
      md.m[i] = g.m * 1e27;
      md.r[i] = (dHS(g, this.T) * 1e9) / 2;
    }
    if (this.two) {
      md.placeRandom([0, 0, 0], [a, a, a]);
      for (let i = 0; i < this.N; i++) if (this.side[i]) md.x[i] += a;
      for (let i = 0; i < this.N; i++) {
        const x = md.x[i];
        if (x > a - md.r[i] && x < a) md.x[i] = a - md.r[i] * 1.001;
      }
    } else md.placeRandom([0, 0, 0], [a, a, a]);
    md.thermalise(KB * this.T * 1e21, false);
    md.partition = a;
    md.start();
    this.open = false;
    this.tRev = null;
    this.back = false;
    this.gate = 0;
    this.hs = { t: [], S: [], H: [], L: [] };
    this.marks = [];
    this.last = -1;
    this.cnt = new Float64Array(this.N + 1);
    this.best = 0;
    this.S0 = this.entropy().S;
    this.auto = 0;
    this.bOpen.disabled = false;
    this.bRev.disabled = true;
    this.badge = {
      kind: 'molecule',
      text: `**Each sphere is one molecule**, ${int(this.N)} in all, at three atmospheres when spread out; drawn four times true size.`,
    };
    this.app.setBadge(this.badge);
    this.R.e.set('–', '');
  }
  reset(): void {
    this.build();
    this.playing = true;
    this.pd.set([]);
  }
  private release(): void {
    if (this.open) return;
    this.md.sync();
    this.md.partition = null;
    this.md.start();
    this.open = true;
    this.tOpen = this.md.time;
    this.bOpen.disabled = true;
    this.bRev.disabled = false;
    this.marks.push({ t: this.md.time, l: 'opened' });
  }
  private reverse(): void {
    if (!this.open) {
      this.release();
      return;
    }
    if (this.nudge) {
      const i = Math.floor(Math.random() * this.N);
      this.md.sync();
      this.md.vy[i] *= 1 + 1e-6;
    }
    this.md.reverse();
    this.tRev = this.md.time;
    this.back = true;
    this.best = 0;
    this.marks.push({ t: this.md.time, l: 'reversed' });
    this.R.e.set('under way', '');
    this.playing = true;
  }
  /** S = ln W per molecule, with W = N!/prod n_i!, plus H from the same cells. */
  private entropy(): { S: number; H: number; left: number } {
    const md = this.md,
      c = new Float64Array(NX * NV * (this.two ? 2 : 1)),
      t = md.time,
      Lx = this.L[0],
      vm = 3.2 * Math.sqrt((KB * this.T * 1e21) / md.m[0]);
    let left = 0;
    for (let i = 0; i < this.N; i++) {
      const x = md.x[i] + md.vx[i] * (t - md.tl[i]),
        a = Math.min(NX - 1, Math.max(0, Math.floor((x / Lx) * NX))),
        b = Math.min(NV - 1, Math.max(0, Math.floor(((md.vx[i] / vm) * 0.5 + 0.5) * NV)));
      c[(this.two ? this.side[i] * NX * NV : 0) + a * NV + b]++;
      if (x < Lx / 2) left++;
    }
    let S = LF(this.N),
      H = 0;
    if (this.two) S = 2 * LF(this.N / 2);
    for (const n of c)
      if (n) {
        S -= LF(n);
        H += (n / this.N) * Math.log(n / this.N);
      }
    return { S: S / this.N, H, left };
  }
  private go(dt: number): void {
    const md = this.md,
      end = md.time + dt,
      t0 = performance.now();
    while (md.time < end && performance.now() - t0 < 9) {
      const next = Math.min(end, this.last < 0 ? md.time : this.last + 1.2);
      md.advance(next);
      if (this.last < 0 || md.time - this.last >= 1.2 - 1e-9) {
        this.last = md.time;
        const e = this.entropy(),
          h = this.hs;
        h.t.push(md.time);
        h.S.push(e.S);
        h.H.push(e.H);
        h.L.push(e.left / this.N);
        this.Smax = Math.max(this.Smax, e.S);
        if (h.t.length > 1600)
          for (const k of ['t', 'S', 'H', 'L'] as const) h[k] = h[k].filter((_, i) => i % 2 === 0 || i > 1200);
        if (this.open && !this.back && md.time - this.tOpen > 260) this.cnt[e.left]++;
        if (this.back && this.tRev !== null) {
          const back = md.time - this.tRev,
            need = this.tRev - this.tOpen;
          if (back < need * 1.04) this.best = Math.max(this.best, e.left / this.N);
          else {
            this.back = false;
            this.R.e.set(
              `${(this.best * 100).toFixed(1)} % on the left`,
              this.best > 0.995
                ? 'every molecule found its way back'
                : this.best > 0.7
                  ? 'the return was only partial'
                  : 'the memory was lost',
            );
          }
        }
      }
    }
  }
  frame(dt: number): void {
    if (this.playing) {
      this.go(this.rate * dt);
      if (this.auto > 0 && this.open && this.md.time - this.tOpen > this.auto) {
        this.auto = 0;
        this.reverse();
      }
    }
    this.gate += ((this.open ? 1 : 0) - this.gate) * (1 - Math.exp(-dt / 0.3));
    const w = this.app.world,
      md = this.md,
      S = this.S,
      t = md.time,
      [X, Y, Z] = this.L,
      cb = cMean(GASES.N2.m, this.T) * 1e-3,
      a = hex(C.cold),
      b = this.two ? speciesRGB('O2') : hex(C.cold),
      n2 = this.two ? speciesRGB('N2') : a;
    void a;
    for (let i = 0; i < this.N; i++) {
      const e = t - md.tl[i],
        x = md.x[i] + md.vx[i] * e;
      w.put(
        i,
        (x - X / 2) * S,
        (md.y[i] + md.vy[i] * e - Y / 2) * S,
        (md.z[i] + md.vz[i] * e - Z / 2) * S,
        md.r[i] * S * 4,
      );
      if (this.colour === 'speed') {
        SPEED.put(Math.hypot(md.vx[i], md.vy[i], md.vz[i]) / cb, w.tc, 4 * i);
        w.tc[4 * i + 3] = 1;
      } else w.color(i, this.side[i] ? b : n2);
    }
    w.commit(dt, this.N);
    w.lines.clear();
    w.over.clear();
    const hx = (X / 2) * S,
      hy = (Y / 2) * S;
    w.lines.box(-hx, -hy, -hy, hx, hy, hy, [0.66, 0.75, 0.85], 0.6, 1.2);
    const lift = this.gate * hy * 2.6;
    this.wall.scale.set(2 * hy, 2 * hy, 1);
    this.wall.position.y = lift;
    (this.wall.material as THREE.MeshBasicMaterial).opacity = 0.24 * (1 - this.gate);
    this.wall.visible = this.gate < 0.98;
    if (this.wall.visible) {
      const al = 1 - this.gate;
      w.lines.add(0, -hy + lift, -hy, 0, hy + lift, -hy, [0.93, 0.96, 0.98], al, al, 1.6);
      w.lines.add(0, -hy + lift, hy, 0, hy + lift, hy, [0.93, 0.96, 0.98], al, al, 1.6);
      w.lines.add(0, hy + lift, -hy, 0, hy + lift, hy, [0.93, 0.96, 0.98], al, al, 1.6);
      w.lines.add(0, -hy + lift, -hy, 0, -hy + lift, hy, [0.93, 0.96, 0.98], al, al, 1.6);
    }
    w.lines.commit();
    w.over.commit();
    w.ghost.commit(0);
    this.tUI += dt;
    if (this.tUI > 0.14) {
      this.tUI = 0;
      this.ui();
    }
  }
  private ui(): void {
    const h = this.hs,
      n = h.t.length,
      vH = this.view === 'H';
    if (!n) return;
    const refs = this.marks.map((m) => ({ axis: 'x' as const, at: m.t, label: m.l })),
      eqS = this.equilibriumS();
    const eqH = vH ? this.equilibriumS(true) : 0;
    this.ps.o.y.max = vH ? undefined : Math.max(eqS, this.Smax) + 0.3 * Math.max(0.25, eqS - this.S0);
    this.ps.o.y.min = vH ? eqH - 0.3 * Math.max(0.25, eqS - this.S0) : undefined;
    this.ps.o.title = vH ? 'Boltzmann’s H, from the same cells' : 'Entropy of the coarse-grained state';
    this.ps.el.querySelector('figcaption')!.textContent = this.ps.o.title;
    this.ps.o.y.label = vH ? 'H = Σ p ln p' : 'S / Nk';
    this.ps.set(
      [
        {
          id: 'S',
          name: vH ? 'H' : 'ln W / N',
          mark: 'line',
          color: C.md,
          x: h.t,
          y: vH ? h.H : h.S,
          source: 'live molecular dynamics',
        },
      ],
      [...refs, { axis: 'y', at: vH ? eqH : eqS, label: 'expected in equilibrium' }],
    );
    this.pn.set([{ id: 'L', name: '', mark: 'line', color: C.dsmc, x: h.t, y: h.L }], [{ axis: 'y', at: 0.5 }]);
    const R = this.R;
    R.s.set(
      h.S[n - 1].toFixed(3),
      `${h.S[n - 1] - this.S0 >= 0 ? '+' : '−'}${Math.abs(h.S[n - 1] - this.S0).toFixed(3)} since the start${this.two ? '' : '. With very many molecules it would be ln 2 = 0.693'}`,
    );
    R.f.set(`${int(h.L[n - 1] * this.N)} of ${int(this.N)}`);
    R.c.set(fmt((2 * this.md.collisions) / this.N, 2));
    const e = this.N * Math.log10(2);
    R.p.set(`1 in 10${sup(Math.round(e))}`, 'two to the power of the number of molecules');
    if (this.back) R.e.set(`${(100 * h.L[n - 1]).toFixed(0)} % on the left`, 'on the way back');
    const tot = this.cnt.reduce((a, b) => a + b, 0);
    if (tot > 20) {
      const mu = this.N / 2,
        sg = Math.sqrt(this.N) / 2,
        bw = Math.max(1, Math.round(sg / 3)),
        lo = Math.floor(mu - 5 * sg),
        m = Math.ceil((10 * sg) / bw),
        x = new Float64Array(m),
        y = new Float64Array(m);
      for (let i = 0; i < m; i++) {
        x[i] = lo + (i + 0.5) * bw - 0.5;
        for (let k = 0; k < bw; k++) y[i] += this.cnt[lo + i * bw + k] || 0;
        y[i] /= tot * bw;
      }
      const q = Float64Array.from({ length: 81 }, (_, i) => mu - 5 * sg + (i * 10 * sg) / 80);
      this.pd.set([
        {
          id: 'h',
          name: `${int(tot)} snapshots`,
          mark: 'bars',
          color: 'rgba(238,244,250,.7)',
          x,
          y,
          source: 'live molecular dynamics',
        },
        {
          id: 'b',
          name: 'Binomial law',
          mark: 'line',
          color: C.boltz,
          x: q,
          y: q.map((v) => Math.exp((-(v - mu) * (v - mu)) / (2 * sg * sg)) / (sg * Math.sqrt(2 * Math.PI))),
          source: 'analytical',
        },
      ]);
    }
  }
  /** Mean of ln W/N, or of H, over the occupation numbers of a gas with uniform x and Maxwellian vx. */
  private equilibriumS(H = false): number {
    const p: number[] = [],
      vm = 3.2,
      erf = (x: number) => {
        const t = 1 / (1 + 0.3275911 * Math.abs(x)),
          y =
            1 -
            ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
              t *
              Math.exp(-x * x);
        return x < 0 ? -y : y;
      };
    for (let b = 0; b < NV; b++) {
      const lo = b === 0 ? -9 : (b / NV - 0.5) * 2 * vm,
        hi = b === NV - 1 ? 9 : ((b + 1) / NV - 0.5) * 2 * vm;
      p.push((0.5 * (erf(hi / Math.SQRT2) - erf(lo / Math.SQRT2))) / NX);
    }
    const N = this.two ? this.N / 2 : this.N;
    let S = H ? 0 : LF(N);
    const g = H ? (k: number) => (k > 1 ? k * Math.log(k) : 0) : (k: number) => LF(k);
    for (const q of p) {
      const m = N * q;
      let e = 0,
        w = Math.exp(-m);
      if (m > 60) e = g(Math.round(m)) + (H ? 0.5 : 0);
      else
        for (let k = 0; k < 160; k++) {
          e += w * g(k);
          w *= m / (k + 1);
        }
      S += (H ? 1 : -1) * NX * e;
    }
    return H ? ((this.two ? 2 : 1) * S) / this.N - Math.log(this.N) : S / N;
  }
  region(): Region | null {
    const S = this.S / 2,
      [x, y, z] = this.L;
    return {
      min: [-x * S, -y * S, -z * S],
      max: [x * S, y * S, z * S],
      n: [NX, 1, 1],
      unit: { per: 1 / this.S, name: 'nm' },
      pull: 'Show the cells of the entropy',
    };
  }
  parameters() {
    return {
      molecules: this.N,
      box_nm: this.L.map((q) => q.toFixed(2)).join(' x '),
      temperature_K: this.T,
      two_gases: this.two,
      nudged: this.nudge,
      reversed_at_ps: this.tRev ?? 'no',
      collisions_per_molecule: (2 * this.md.collisions) / this.N,
      cells: `${NX} x ${NV} in (x, vx)`,
    };
  }
}
