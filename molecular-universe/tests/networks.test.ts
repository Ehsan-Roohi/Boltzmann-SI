import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { Mlp } from '../src/physics/nn';
import { BgkPinn } from '../src/physics/pinn';
import { OperatorLab, randomState, type OperatorFile } from '../src/physics/learned';
import { Rng } from '../src/physics/rng';

describe('automatic differentiation', () => {
  it('agrees with finite differences, also for the derivative of the network with respect to time', () => {
    const net = new Mlp([2, 7, 6, 1], new Rng(2)),
      x = Float64Array.from([0.3, -0.2, 0.7, 0.1, -0.5, 0.9]),
      dx = Float64Array.from([1, 0, 1, 0, 1, 0]),
      loss = () => {
        const r = net.forward(x, 3, dx);
        let L = 0;
        for (let p = 0; p < 3; p++) L += 0.5 * r.y[p] ** 2 + Math.sin(r.dy![p]);
        return L;
      };
    loss();
    const r = net.forward(x, 3, dx);
    net.backward(r.y.slice(), r.dy!.map(Math.cos));
    for (let l = 0; l < 3; l++)
      for (let k = 0; k < net.W[l].length; k++) {
        const g = net.gW[l][k],
          h = 1e-6,
          w = net.W[l][k];
        net.W[l][k] = w + h;
        const a = loss();
        net.W[l][k] = w - h;
        const c = loss();
        net.W[l][k] = w;
        expect(Math.abs((a - c) / (2 * h) - g)).toBeLessThan(1e-8);
      }
    const h = 1e-6,
      y = net.forward(x, 3, dx).dy!.slice(),
      up = net
        .forward(
          x.map((q, i) => q + h * dx[i]),
          3,
        )
        .y.slice(),
      dn = net
        .forward(
          x.map((q, i) => q - h * dx[i]),
          3,
        )
        .y.slice();
    for (let p = 0; p < 3; p++) expect(Math.abs((up[p] - dn[p]) / (2 * h) - y[p])).toBeLessThan(1e-8);
  });
});

describe('the physics-informed network', () => {
  it('learns the exact relaxation from the equation alone, and conservation terms help', () => {
    const run = (conserve: boolean) => {
      const p = new BgkPinn({ conserve });
      const a = p.error();
      for (let k = 0; k < 900; k++) p.train();
      const m = (t: number) => {
        const f = p.predict(t);
        return f.reduce((s, q) => s + q * p.w, 0) / p.n0 - 1;
      };
      return { a, b: p.error(), drift: Math.max(...[0.5, 1, 2, 4].map((t) => Math.abs(m(t)))) };
    };
    const c = run(true),
      n = run(false);
    expect(c.a).toBeGreaterThan(0.1);
    expect(c.b).toBeLessThan(0.02);
    expect(c.drift).toBeLessThan(n.drift);
  });
});

describe('the learned collision operator', () => {
  const file = JSON.parse(
      readFileSync(new URL('../public/data/operator-network.json', import.meta.url), 'utf8'),
    ) as OperatorFile,
    lab = new OperatorLab(Mlp.fromJSON(file.net));
  it('conserves density and energy after projection', () => {
    const r = new Rng(77),
      q = new Float64Array(lab.N);
    for (let k = 0; k < 20; k++) {
      const g = lab.state(randomState(() => r.next()));
      lab.learned(g, q, true);
      let a = 0,
        b = 0,
        s = 0;
      for (let i = 0; i < lab.N; i++) {
        a += q[i];
        b += q[i] * lab.e[i];
        s += Math.abs(q[i]);
      }
      expect(Math.abs(a) / s).toBeLessThan(1e-10);
      expect(Math.abs(b) / s).toBeLessThan(1e-10);
    }
  });
  it('is far closer to the Boltzmann operator than BGK on states it has not seen', () => {
    const r = new Rng(4242),
      N = lab.N,
      e = new Float64Array(N),
      l = new Float64Array(N),
      b = new Float64Array(N);
    let A = 0,
      B = 0,
      S = 0;
    for (let k = 0; k < 60; k++) {
      const g = lab.state(randomState(() => r.next()));
      lab.exact(g, e);
      lab.learned(g, l, true);
      lab.bgk(g, b);
      for (let i = 0; i < N; i++) {
        A += (l[i] - e[i]) ** 2;
        B += (b[i] - e[i]) ** 2;
        S += e[i] ** 2;
      }
    }
    expect(Math.sqrt(A / S)).toBeLessThan(0.05);
    expect(Math.sqrt(B / S)).toBeGreaterThan(0.2);
  });
});
