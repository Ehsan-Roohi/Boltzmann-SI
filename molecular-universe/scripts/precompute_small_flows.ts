/** Long DSMC runs of thermal transpiration through a slit and of the force on a radiometer vane, for chapter 10. Writes public/data/small-flows.json.
 * Usage: npx tsx scripts/precompute_small_flows.ts [quick | vane 0.02 ... | flow]   (vane: single points of the force are computed and added; flow: only the motion of the gas around the vane) */
import { writeFileSync, existsSync, readFileSync } from 'fs';
import { radiometer, transpiration } from '../src/solvers/cases';
import { NM } from '../src/physics/dsmc';
import { KB } from '../src/physics/constants';
const file = new URL('../public/data/small-flows.json', import.meta.url),
  quick = process.argv[2] === 'quick',
  only = process.argv[2] === 'vane' ? process.argv.slice(3).map(Number) : null,
  flow = process.argv[2] === 'flow',
  out = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {},
  f = quick ? 0.03 : 1,
  t0 = Date.now();
const stat = (a: number[]) => {
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  return [m, Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1) / a.length)];
};
if (!flow) {
  const Thot = 450,
    Tcold = 300,
    box = 2.6,
    o =
      only && out.vane
        ? out.vane
        : { Kn: [] as number[], force: [] as number[], err: [] as number[], Thot, Tcold, box };
  for (const Kn of only ?? [0.02, 0.04, 0.07, 0.12, 0.2, 0.35, 0.6, 1, 2, 5, 15]) {
    const fine = Kn < 0.03,
      cells = fine ? 150 : Kn < 0.08 ? 78 : 52,
      { sim, h, p0 } = radiometer({ Kn, Thot, Tcold, N: fine ? 160000 : 30000, cells, box, seed: 91 });
    for (let i = 0; i < (fine ? 9000 : 2500) * Math.max(f, 0.2); i++) sim.step(false);
    sim.resetSampling();
    const B = 10,
      S: number[] = [];
    let last = 0,
      lt = 0;
    const n = Math.round((fine ? 90000 : Kn < 0.3 ? 48000 : 30000) * f);
    for (let b = 0; b < B; b++) {
      for (let i = 0; i < n / B; i++) sim.step(false);
      const F = sim.plateSum[0] + sim.plateSum[1];
      S.push(((F - last) * sim.Fnum) / (sim.surfTime - lt) / (h * sim.Lz) / p0);
      last = F;
      lt = sim.surfTime;
    }
    const [m, e] = stat(S);
    const at = [...o.Kn, Infinity].findIndex((k: number) => k >= Kn);
    o.Kn.splice(at, o.Kn[at] === Kn ? 1 : 0, Kn);
    o.force.splice(at, o.force.length === o.Kn.length ? 1 : 0, +m.toFixed(5));
    o.err.splice(at, o.err.length === o.Kn.length ? 1 : 0, +e.toFixed(5));
    console.log('vane', Kn, m.toFixed(5), '+-', e.toFixed(5), ((Date.now() - t0) / 1000).toFixed(0) + 's');
    out.vane = o;
    writeFileSync(file, JSON.stringify(out));
  }
}
if (!only && !flow) {
  const T1 = 250,
    T2 = 500,
    slit = 0.1,
    o = { Kn: [] as number[], ratio: [] as number[], err: [] as number[], T1, T2, slit };
  for (const Kn of [0.1, 0.2, 0.4, 0.8, 1.5, 3, 6, 12, 30]) {
    const { sim } = transpiration({ Kn, T1, T2, N: 40000, cells: Kn < 0.3 ? 80 : 50, slit, seed: 92 });
    for (let i = 0; i < 14000 * f; i++) sim.step(false);
    const S: number[] = [];
    for (let b = 0; b < 10; b++) {
      let a = 0,
        c = 0;
      for (let i = 0; i < 900 * f; i++) {
        sim.step(false);
        if (i % 5) continue;
        for (let k = 0; k < sim.n; k++) {
          const x = sim.x[k] / sim.Lx,
            q = sim.vx[k] ** 2 + sim.vy[k] ** 2 + sim.vz[k] ** 2;
          if (x < 0.35) a += q;
          else if (x > 0.65) c += q;
        }
      }
      S.push(a / c);
    }
    const [m, e] = stat(S);
    o.Kn.push(Kn);
    o.ratio.push(+m.toFixed(4));
    o.err.push(+e.toFixed(4));
    console.log('creep', Kn, m.toFixed(4), '+-', e.toFixed(4), ((Date.now() - t0) / 1000).toFixed(0) + 's');
    out.creep = o;
    writeFileSync(file, JSON.stringify(out));
  }
}
// mean motion of the gas around the vane, and where along its height the push comes from
if (!only) {
  const nc = 64,
    g = 4,
    m = nc / g;
  out.flow = [];
  for (const Kn of [0.1, 0.5, 3]) {
    const { sim, p0 } = radiometer({ Kn, Thot: 450, Tcold: 300, N: 80000, cells: nc, box: 2.6, seed: 17 }),
      v0 = Math.sqrt((2 * KB * 300) / sim.gas.m);
    for (let i = 0; i < 4000 * f; i++) sim.step(false);
    sim.resetSampling();
    for (let i = 0; i < 56000 * f; i++) sim.step(true);
    const u: number[] = [],
      v: number[] = [],
      at = (a: number, b: number) => {
        let n = 0,
          x = 0,
          y = 0;
        for (let q = 0; q < g; q++)
          for (let p = 0; p < g; p++) {
            const k = NM * ((b * g + q) * nc + a * g + p);
            n += sim.M[k];
            x += sim.M[k + 1];
            y += sim.M[k + 2];
          }
        return [x / n / v0, y / n / v0];
      };
    // the flow is symmetric about the middle of the vane
    for (let b = 0; b < m; b++)
      for (let a = 0; a < m; a++) {
        const p = at(a, b),
          q = at(a, m - 1 - b);
        u.push(+((p[0] + q[0]) / 2).toFixed(5));
        v.push(+((p[1] - q[1]) / 2).toFixed(5));
      }
    // momentum flux in the cells beside the two faces, in units of the pressure in the box
    const P = (a: number, b: number) =>
        (sim.M[NM * (b * nc + a) + 4] * sim.Fnum * sim.gas.m) / (sim.samples * sim.Vc) / p0,
      push: number[] = [],
      y: number[] = [];
    for (let b = Math.ceil((nc * 0.8) / 2.6); b < Math.floor((nc * 1.8) / 2.6); b++) {
      const d = (k: number) => P(nc / 2 - 1, k) - P(nc / 2, k);
      y.push(+(((b + 0.5) / nc - 0.5) * 2.6).toFixed(4));
      push.push(+((d(b) + d(nc - 1 - b)) / 2).toFixed(4));
    }
    out.flow.push({ Kn, n: m, u, v, y, push });
    console.log(
      'flow',
      Kn,
      Math.max(...u.map(Math.abs)),
      push.join(' '),
      ((Date.now() - t0) / 1000).toFixed(0) + 's',
    );
    writeFileSync(file, JSON.stringify(out));
  }
}
