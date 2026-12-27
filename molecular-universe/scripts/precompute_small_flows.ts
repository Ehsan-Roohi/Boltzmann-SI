/** Long DSMC runs of thermal transpiration through a slit and of the force on a radiometer vane, for chapter 10. Writes public/data/small-flows.json. */
import { writeFileSync, existsSync, readFileSync } from 'fs';
import { radiometer, transpiration } from '../src/solvers/cases';
const file = new URL('../public/data/small-flows.json', import.meta.url),
  quick = process.argv[2] === 'quick',
  out = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {},
  f = quick ? 0.03 : 1,
  t0 = Date.now();
const stat = (a: number[]) => {
  const m = a.reduce((x, y) => x + y, 0) / a.length;
  return [m, Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1) / a.length)];
};
{
  const Thot = 450,
    Tcold = 300,
    box = 2.6,
    o = { Kn: [] as number[], force: [] as number[], err: [] as number[], Thot, Tcold, box };
  for (const Kn of [0.04, 0.07, 0.12, 0.2, 0.35, 0.6, 1, 2, 5, 15]) {
    const cells = Kn < 0.08 ? 78 : 52,
      { sim, h, p0 } = radiometer({ Kn, Thot, Tcold, N: 30000, cells, box, seed: 91 });
    for (let i = 0; i < 2500 * Math.max(f, 0.2); i++) sim.step(false);
    sim.resetSampling();
    const B = 10,
      S: number[] = [];
    let last = 0,
      lt = 0;
    const n = Math.round((Kn < 0.3 ? 48000 : 30000) * f);
    for (let b = 0; b < B; b++) {
      for (let i = 0; i < n / B; i++) sim.step(false);
      const F = sim.plateSum[0] + sim.plateSum[1];
      S.push(((F - last) * sim.Fnum) / (sim.surfTime - lt) / (h * sim.Lz) / p0);
      last = F;
      lt = sim.surfTime;
    }
    const [m, e] = stat(S);
    o.Kn.push(Kn);
    o.force.push(+m.toFixed(5));
    o.err.push(+e.toFixed(5));
    console.log('vane', Kn, m.toFixed(5), '+-', e.toFixed(5), ((Date.now() - t0) / 1000).toFixed(0) + 's');
    out.vane = o;
    writeFileSync(file, JSON.stringify(out));
  }
}
{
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
