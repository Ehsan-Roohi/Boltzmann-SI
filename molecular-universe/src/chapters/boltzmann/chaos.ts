/** The test of molecular chaos: collisions counted in molecular dynamics against the product of two distributions. */
import { C } from '../../engine/colors';
import { button, buttons, group, readout, type Readout } from '../../ui/controls';
import { Plot } from '../../ui/plot';
import { int } from '../../ui/dom';
import { GASES } from '../../physics/gases';
import { ATM, KB } from '../../physics/constants';
import { GasBox } from '../../app/gasbox';
import { INK, LINE } from '../../app/pen';
import type { Badge } from '../../app/chapter';
import { LOW, MID, Scene, TOP, type Host } from './scene';

const R = 0.78, // half width of the map, nm/ps
  T = 293.15;

export class ChaosScene extends Scene {
  private g!: GasBox;
  private pairs: number[] = [];
  private from = 0;
  private cnt = 0;
  private pred = 0;
  private last = 0;
  /** sums of x, y, xx, yy, xy over the velocities before a collision */
  private S = new Float64Array(5);
  private ratio: { t: number[]; r: number[] } = { t: [], r: [] };
  private pl: Plot | null = null;
  private R: Record<string, Readout> = {};
  private flash: { x: number; y: number; z: number; t: number }[] = [];
  private busy = 0;
  constructor(host: Host) {
    super(host);
    this.make();
  }
  private make(): void {
    const g = (this.g = new GasBox({
      comps: [{ gas: GASES.Ar, x: 1 }],
      T,
      n: ATM / (KB * T),
      N: Math.min(5000, this.app.stage.quality.molecules),
      seed: 5,
      size: 2 * TOP.x,
      aspect: [2 * TOP.x, TOP.y1 - TOP.y0, 2 * TOP.z],
    }));
    this.pred = this.cnt = this.last = this.from = 0;
    this.ratio = { t: [], r: [] };
    this.pairs = [];
    this.flash = [];
    this.S.fill(0);
    const md = g.md,
      old = new Float32Array(md.n);
    for (let i = 0; i < md.n; i++) old[i] = md.vx[i];
    md.onCollision = (i, j) => {
      // the partners have no order, so the first is drawn by lot
      const [a, b] = this.cnt & 1 ? [old[i], old[j]] : [old[j], old[i]],
        S = this.S;
      this.cnt++;
      S[0] += a;
      S[1] += b;
      S[2] += a * a;
      S[3] += b * b;
      S[4] += a * b;
      if (this.pairs.length < 5200) this.pairs.push(a, b);
      else {
        this.pairs[this.from] = a;
        this.pairs[this.from + 1] = b;
        this.from = (this.from + 2) % 5200;
      }
      if (this.busy <= 0 && this.flash.length < 6) {
        this.busy = 0.22;
        this.flash.push({
          x: (md.x[i] - g.L[0] / 2) * g.S,
          y: (md.y[i] - g.L[1] / 2) * g.S + MID,
          z: (md.z[i] - g.L[2] / 2) * g.S,
          t: 0,
        });
      }
      old[i] = md.vx[i];
      old[j] = md.vx[j];
    };
  }
  again(): void {
    this.make();
  }
  open(mode: string): void {
    const first = !this.mode;
    super.open(mode);
    if (!first) this.app.world.depart(0.6);
  }
  frame(dt: number): void {
    const g = this.g,
      md = g.md,
      w = this.app.world,
      pen = this.pen;
    if (this.host.playing) {
      this.busy -= dt;
      g.advance(70 * this.host.rate * dt);
      // expected collisions from the velocities of this moment: N/2 n pi d^2 <g>
      let s = 0;
      const M = 1500;
      for (let k = 0; k < M; k++) {
        const i = md.rng.int(g.N),
          j = md.rng.int(g.N);
        s += Math.hypot(md.vx[i] - md.vx[j], md.vy[i] - md.vy[j], md.vz[i] - md.vz[j]);
      }
      this.pred +=
        (g.N / 2) * g.n * 1e-27 * Math.PI * g.d[0] ** 2 * (s / M) * (g.N / (g.N - 1)) * (md.time - this.last);
      this.last = md.time;
    }
    pen.begin();
    g.write(w, 'speed', 3, [0, MID, 0]);
    let n = g.N;
    const f = LOW.r / R;
    for (let k = 0; k < this.pairs.length; k += 2) {
      const a = this.pairs[k],
        b = this.pairs[k + 1];
      if (Math.abs(a) > R || Math.abs(b) > R) continue;
      w.put(n, a * f, LOW.y + b * f, 0, 0.032);
      w.color(n++, [0.84, 0.9, 0.96], 1);
    }
    w.commit(dt, n);
    pen.lines.box(-TOP.x, TOP.y0, -TOP.z, TOP.x, TOP.y1, TOP.z, LINE, 0.45, 1);
    pen.text('sp', '<b>In space</b>: real paths, computed one by one', [-TOP.x, TOP.y1, 0], '', {
      align: 'l',
      dy: -14,
    });
    this.flash = this.flash.filter((q) => (q.t += dt) < 0.9);
    for (const q of this.flash) pen.ring([q.x, q.y, q.z], 0.1 + 0.32 * q.t, INK, 1 - q.t / 0.9, 2);
    pen.text('mp', '<b>One point per collision</b>', [-TOP.x, LOW.y + LOW.r, 0], '', { align: 'l' });
    const r = LOW.r;
    pen.arrow([-r, LOW.y, 0], [r * 1.06, LOW.y, 0], INK, 0.75, 1.5, 9, pen.lines);
    pen.arrow([0, LOW.y - r, 0], [0, LOW.y + r * 1.06, 0], INK, 0.75, 1.5, 9, pen.lines);
    pen.text('x1', 'one molecule<br>flies right', [r * 1.08, LOW.y, 0], 'ax', { align: 'l' });
    pen.text('x0', 'one molecule<br>flies left', [-r * 1.04, LOW.y, 0], 'ax', { align: 'r' });
    pen.text('y1', 'its partner flies right', [0, LOW.y + r * 1.08, 0], 'ax', { dy: -8 });
    pen.text('y0', 'its partner flies left', [0, LOW.y - r * 1.04, 0], 'ax', { dy: 9 });
    pen.end();
  }
  panel(): (HTMLElement | null)[] {
    this.pl = new Plot({
      title: 'Collisions counted / predicted',
      x: { label: 'Collisions counted', log: true, min: 30 },
      y: { label: 'Ratio', min: 0.8, max: 1.2 },
      height: 160,
    });
    this.R = {
      n: readout('Collisions counted', '', { big: true }),
      p: readout('Predicted by the product', '', { big: true }),
      r: readout('Ratio'),
      c: readout('Correlation of the two velocities', '', { note: 'predicted −0.143' }),
    };
    return [
      group(null, this.R.n.el, this.R.p.el, this.R.r.el),
      group(null, this.host.plot(this.pl)),
      group(null, this.R.c.el),
      group(null, buttons(button('Start again', () => this.again()))),
    ];
  }
  ui(): void {
    if (this.cnt < 3 || !this.pred) return;
    const r = this.cnt / this.pred,
      H = this.ratio;
    H.t.push(this.cnt);
    H.r.push(r);
    if (H.t.length > 700) {
      H.t = H.t.filter((_, i) => i % 2 === 0);
      H.r = H.r.filter((_, i) => i % 2 === 0);
    }
    const e = H.t.map((q) => 1 / Math.sqrt(q)),
      band = { mark: 'line' as const, dash: [4, 4], color: C.boltz, x: H.t };
    this.pl?.set(
      [
        {
          id: 'r',
          name: 'Counted / predicted',
          mark: 'line',
          color: C.md,
          x: H.t,
          y: H.r,
          source: 'live molecular dynamics',
        },
        { id: 'u', name: 'Expected scatter, ±1/√N', ...band, y: e.map((q) => 1 + q) },
        { id: 'd', name: '', ...band, y: e.map((q) => 1 - q) },
      ],
      [{ axis: 'y', at: 1 }],
    );
    this.R.n.set(int(this.cnt));
    this.R.p.set(int(this.pred));
    this.R.r.set(r.toFixed(3), 'equal to 1 if the assumption holds');
    const n = this.cnt,
      S = this.S,
      c = (S[4] / n - (S[0] * S[1]) / n / n) / Math.sqrt((S[2] / n - (S[0] / n) ** 2) * (S[3] / n - (S[1] / n) ** 2));
    if (n > 60) this.R.c.set(c.toFixed(3).replace('-', '−'));
  }
  badge(): Badge {
    return {
      kind: 'molecule',
      text: `**Above, each sphere is one molecule**, drawn three times too large: ${int(this.g.N)} argon atoms at atmospheric pressure. Below, each point is one collision.`,
    };
  }
  clock(): string {
    return `${this.g.md.time.toFixed(0)} ps`;
  }
}
