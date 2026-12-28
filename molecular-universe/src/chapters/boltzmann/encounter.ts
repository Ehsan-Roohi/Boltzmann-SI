/** One collision in two pictures: the molecules in space and their velocities on a map. */
import { C, hex } from '../../engine/colors';
import { button, buttons, group, para } from '../../ui/controls';
import { clear, h } from '../../ui/dom';
import { INK, type P3 } from '../../app/pen';
import type { Badge } from '../../app/chapter';
import { GAIN, LOSS, LOW, MID, Scene, ramp, sgn } from './scene';
import { VelMap } from './velmap';

type V2 = [number, number];
const R = 2.3, // half width of the map in units of v0
  D = 0.52, // drawn diameter
  K = 0.62, // scene units per second and v0
  ARROW = 0.78,
  A0: V2 = [1.45, 0.3],
  B0: V2 = [-1.25, -0.2],
  CELL: V2 = [1.4, 0],
  HALF = 0.32,
  /** other molecules that have about the velocity of the cell */
  REST: V2[] = [
    [1.24, 0.16],
    [1.58, -0.14],
    [1.28, -0.19],
    [1.6, 0.18],
  ],
  CA = hex(C.hot),
  CB = hex(C.cold),
  V0 = 337;
/** Equal hard spheres exchange the velocities along the line of centres n. */
const bounce = (a: V2, b: V2, n: V2): [V2, V2] => {
  const d = (a[0] - b[0]) * n[0] + (a[1] - b[1]) * n[1];
  return [
    [a[0] - d * n[0], a[1] - d * n[1]],
    [b[0] + d * n[0], b[1] + d * n[1]],
  ];
};
/** Line of centres that turns the relative velocity of a and b into the direction th. */
const centres = (a: V2, b: V2, th: number): V2 => {
  const g = [a[0] - b[0], a[1] - b[1]],
    c = Math.hypot(g[0], g[1]),
    d = [c * Math.cos(th) - g[0], c * Math.sin(th) - g[1]],
    l = Math.hypot(d[0], d[1]) || 1;
  return [d[0] / l, d[1] / l];
};

export class EncounterScene extends Scene {
  private map = new VelMap(R, LOW.r / R, LOW.r / R, LOW.y, LOW.y);
  private a: V2 = A0;
  private b: V2 = B0;
  private n: V2 = [-1, 0];
  private k = 0;
  private dots: V2[] = [];
  private tab = h('div');
  open(mode: string): void {
    super.open(mode);
    this.k = 0;
    this.dots = [];
    this.deal();
    this.app.world.depart(0.8);
  }
  again(): void {
    this.open(this.mode);
  }
  private get before(): number {
    return this.mode === 'circle' ? 0.95 : 2.1;
  }
  private get period(): number {
    return this.mode === 'circle' ? 2.1 : 5.4;
  }
  /** Choose the next collision. */
  private deal(): void {
    const turn = [1.05, -0.8, 2.3, -1.6, 0.6, -2.4, 1.7][this.k % 7];
    if (this.mode === 'leave') {
      this.a = [1.4, 0.02];
      this.b = [[-0.9, 0.7] as V2, [-0.7, -0.9] as V2, [0.2, 1.3] as V2][this.k % 3];
      this.n = centres(this.a, this.b, [1.75, -1.9, -2.2][this.k % 3]);
    } else if (this.mode === 'arrive') {
      // a collision run backwards from the wanted result
      const a1: V2 = [1.4, 0.02],
        b1 = [[-0.55, 0.35] as V2, [-0.2, -0.75] as V2, [-0.9, 0.1] as V2][this.k % 3],
        n = centres(a1, b1, [1.5, -1.35, -1.75][this.k % 3]);
      [this.a, this.b] = bounce(a1, b1, n);
      this.n = [-n[0], -n[1]];
    } else {
      this.a = A0;
      this.b = B0;
      this.n = centres(A0, B0, this.mode === 'circle' && this.k > 6 ? Math.random() * 6.283 : turn);
    }
  }

  frame(dt: number): void {
    if (this.host.playing && !this.app.world.travelling) this.t += dt * this.host.rate;
    if (this.t > this.period) {
      this.t -= this.period;
      this.k++;
      this.deal();
    }
    const pen = this.pen,
      w = this.app.world,
      map = this.map,
      t = this.t - this.before,
      hit = t >= 0,
      [a1, b1] = bounce(this.a, this.b, this.n),
      q = ramp(t, 0, 0.35),
      show = 1 - ramp(t, this.period - this.before - 0.45, this.period - this.before) * 1,
      born = ramp(this.t, 0, 0.35),
      cell = this.mode === 'leave' || this.mode === 'arrive';
    map.update(dt);
    pen.begin();
    let n = 0;
    // above: the two molecules
    pen.text('sp', '<b>In space</b>', [-4.6, 4.1, 0], '', { align: 'l', dy: -14 });
    const place = (v: V2, v1: V2, s: number): P3 => {
      const u = hit ? v1 : v;
      return [s * this.n[0] * (D / 2) + u[0] * K * t, MID + s * this.n[1] * (D / 2) + u[1] * K * t, 0];
    };
    for (const [v, v1, s, c, name] of [
      [this.a, a1, 1, CA, 'A'],
      [this.b, b1, -1, CB, 'B'],
    ] as [V2, V2, number, number[], string][]) {
      const p = place(v, v1, s),
        u = hit ? v1 : v,
        near = Math.min(1, Math.max(0, (p[1] - 1.05) / 0.35)) * born * show;
      w.put(n, p[0], p[1], 0, (D / 2) * near);
      w.color(n++, c, 1);
      if (near > 0.3) {
        pen.arrow(p, [p[0] + u[0] * ARROW, p[1] + u[1] * ARROW, 0], c, near, 3.4, 14);
        pen.text(`sp${name}`, name, p, 'dark');
      }
    }
    if (hit && t < 0.4) pen.ring([0, MID, 0.3], 0.3 + t * 1.4, INK, 1 - t / 0.4, 2.4);
    // below: the map of velocities
    pen.text('mp', '<b>Map of velocities</b>', [-4.6, LOW.y + LOW.r, 0], '', { align: 'l', dy: 0 });
    map.axes(pen, { right: 'flies right', left: 'flies left', up: 'flies up', down: 'flies down' }, { edge: false });
    const s0 = map.s0,
      P = (v: V2): P3 => [v[0] * s0, LOW.y + v[1] * s0, 0],
      mid: V2 = [(this.a[0] + this.b[0]) / 2, (this.a[1] + this.b[1]) / 2],
      rad = Math.hypot(this.a[0] - this.b[0], this.a[1] - this.b[1]) / 2;
    if (this.mode === 'circle' || this.mode === 'sums') {
      const M = P(mid),
        N = 44;
      for (let i = 0; i < N; i++) {
        const u = (2 * Math.PI * i) / N,
          v = (2 * Math.PI * (i + 0.55)) / N,
          r = rad * s0;
        pen.line(
          [M[0] + r * Math.cos(u), M[1] + r * Math.sin(u), 0],
          [M[0] + r * Math.cos(v), M[1] + r * Math.sin(v), 0],
          INK,
          0.6,
          1.4,
        );
      }
      pen.line([M[0] - 0.12, M[1], 0], [M[0] + 0.12, M[1], 0], INK, 1, 2.4);
      pen.line([M[0], M[1] - 0.12, 0], [M[0], M[1] + 0.12, 0], INK, 1, 2.4);
      const z: P3 = [-LOW.r - 0.2, LOW.y - 1.75, 0];
      pen.line([M[0] - 0.1, M[1] - 0.1, 0], [z[0] + 0.05, z[1], 0], INK, 0.7, 1.2);
      pen.text('mid', 'mean velocity<br>of A and B', z, '', { align: 'r', dx: -4 });
      if (this.mode === 'sums') {
        const [u, v] = hit ? [a1, b1] : [this.a, this.b];
        pen.dash(P(u), P(v), INK, 0.8, 1.6);
      }
    }
    if (this.mode === 'circle') {
      if (this.t > this.period * 0.5 && this.dots.length < 2 * (this.k + 1)) this.dots.push(a1, b1);
      if (this.k > 2 && this.dots.length < 260 && this.host.playing) {
        const th = Math.random() * 2 * Math.PI;
        this.dots.push([mid[0] + rad * Math.cos(th), mid[1] + rad * Math.sin(th)]);
      }
      for (const d of this.dots) {
        const p = P(d);
        w.put(n, p[0], p[1], 0, 0.045);
        w.color(n++, [0.75, 0.84, 0.92], 1);
      }
    }
    let inside = 0;
    if (cell) {
      const x0 = (CELL[0] - HALF) * s0,
        x1 = (CELL[0] + HALF) * s0,
        y0 = LOW.y + (CELL[1] - HALF) * s0,
        y1 = LOW.y + (CELL[1] + HALF) * s0;
      pen.rect(x0, y0, x1, y1, 0, INK, 1, 2.6);
      const rest = this.mode === 'leave' ? REST : [...REST, [1.42, -0.02] as V2];
      for (const r of rest) {
        const p = P(r);
        w.put(n, p[0], p[1], 0, 0.06);
        w.color(n++, [0.82, 0.88, 0.94], 1);
      }
      inside = rest.length + ((this.mode === 'leave') === !hit ? 1 : 0);
      pen.text('cn', String(inside), [x1, y1, 0], 'count', { align: 'l', dx: 9, dy: 8 });
      pen.text('ct', 'molecules have<br>this velocity', [x1, y0, 0], '', { align: 'l', dx: 8, dy: 13 });
      if (hit && t < 3) {
        const lift = 0.35 * ramp(t, 0, 1.2);
        pen.text(
          'pm',
          this.mode === 'leave' ? '−1' : '+1',
          [(x0 + x1) / 2, y1 + 0.22 + lift, 0],
          `${this.mode === 'leave' ? 'loss' : 'gain'} count`,
        );
      }
    }
    for (const [v, v1, c, name] of [
      [this.a, a1, CA, 'A'],
      [this.b, b1, CB, 'B'],
    ] as [V2, V2, number[], string][]) {
      const p = P(v),
        e = P(v1),
        z: P3 = hit ? [p[0] + (e[0] - p[0]) * q, p[1] + (e[1] - p[1]) * q, 0] : p,
        out = name === 'A' && cell ? (this.mode === 'leave' ? LOSS : GAIN) : INK;
      pen.line([0, LOW.y, 0], z, c, 0.75 * born, 2.2);
      if (hit) {
        pen.ring(p, 0.11, c, 0.9, 1.8);
        pen.arrow(p, z, out, 1, name === 'A' && cell ? 4 : 2.8, 14);
      }
      w.put(n, z[0], z[1], 0, 0.14 * born);
      w.color(n++, c, 1);
      pen.text(`mp${name}`, name, z, 'dark sm');
      if (hit && t > 0.5 && !cell) pen.text(`bf${name}`, 'before', p, 'sm dim', { dy: p[1] > LOW.y ? -17 : 17 });
    }
    w.commit(dt, n);
    pen.end();
  }
  panel(): (HTMLElement | null)[] {
    const again = buttons(button('Start again', () => this.again(), 'main'));
    if (this.mode === 'sums') return [group('Sum over both molecules', this.tab), group(null, again)];
    return [
      group(
        null,
        again,
        para(
          this.mode === 'circle'
            ? 'Each small dot is a velocity after one of many collisions.'
            : 'The hollow rings mark the velocities before the collision.',
          'hint',
        ),
      ),
    ];
  }
  ui(): void {
    if (this.mode !== 'sums') return;
    const hit = this.t >= this.before,
      [a1, b1] = bounce(this.a, this.b, this.n),
      row = (name: string, f: (v: V2) => number, unit: string, d = 0) => {
        const o = [f(this.a), f(this.b)],
          e = [f(a1), f(b1)],
          s = (z: number[]) => sgn(z[0] + z[1], d);
        return h(
          'tr',
          null,
          h('td', null, `${name}`),
          h('td', null, `${s(o)}${unit}`),
          h('td', null, hit ? `${s(e)}${unit}` : '…'),
        );
      };
    clear(this.tab).append(
      h(
        'table',
        { class: 'tab' },
        h(
          'tr',
          null,
          ['', 'Before', 'After'].map((q) => h('th', { scope: 'col' }, q)),
        ),
        h('tr', null, h('td', null, 'Molecules'), h('td', null, '2'), h('td', null, hit ? '2' : '…')),
        row('Sum of vx (m/s)', (v) => v[0] * V0, ''),
        row('Sum of vy (m/s)', (v) => v[1] * V0, ''),
        row('Sum of v² (km²/s²)', (v) => (v[0] ** 2 + v[1] ** 2) * V0 * V0 * 1e-6, '', 3),
      ),
      h(
        'p',
        { class: 'hint' },
        'All molecules have the same mass, so sums of velocity stand for momentum and sums of v² for energy.',
      ),
    );
  }
  badge(): Badge {
    return {
      kind: 'illustration',
      text: 'Drawing with the exact law of impact. **Each sphere is one molecule**, much enlarged. Below, the same two molecules by velocity.',
    };
  }
}
