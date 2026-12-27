/** Finely resolved DSMC of plane Couette flow at Kn = 0.05, the reference of chapter 9. Writes src/data/couette-fine.json. */
import { writeFileSync } from 'fs';
import { slab, N0, T0 } from '../src/solvers/cases';
import { cMean } from '../src/physics/gases';
import type { CollisionModel } from '../src/physics/scattering';
const Uw = 200,
  Kn = 0.05,
  cells = 200,
  N = 50000,
  dt = 0.1,
  steps = Number(process.argv[2] ?? 50000),
  out: Record<string, unknown> = { Uw, Kn, cells, simulators: N, dt_over_tau: dt, steps, models: {} };
for (const model of ['VHS', 'HS', 'VSS'] as CollisionModel[]) {
  const S = slab({ Kn, Uw, Tl: T0, Th: T0, N, cells, model, seed: 77 }),
    s = S.sim;
  s.dt = (dt * S.lambda) / cMean(s.gas.m, T0);
  const settle = Math.round((5 * s.Ly) / S.v0 / s.dt);
  for (let i = 0; i < settle; i++) s.step(false);
  s.resetSampling();
  const P: number[] = [];
  let last = 0;
  const A = s.Lx * s.Lz,
    fr = () => {
      let p = 0;
      for (let k = 0; k < s.surf[2].length; k += 5) p += s.surf[2][k + 1];
      for (let k = 0; k < s.surf[3].length; k += 5) p -= s.surf[3][k + 1];
      return Math.abs((p * s.Fnum) / (2 * A)) / (N0 * s.gas.m * S.v0 ** 2);
    };
  const t0 = Date.now();
  for (let b = 0; b < 20; b++) {
    for (let i = 0; i < steps / 20; i++) s.step(i % 4 === 0);
    const f = fr();
    P.push((f - last) / ((s.dt * steps) / 20));
    last = f;
  }
  const m = P.reduce((a, b) => a + b, 0) / 20,
    sd = Math.sqrt(P.reduce((a, b) => a + (b - m) ** 2, 0) / 19 / 20),
    nb = 50,
    y: number[] = [],
    u: number[] = [],
    T: number[] = [];
  for (let j = 0; j < nb; j++) {
    let n = 0,
      a = 0,
      e = 0;
    for (let c = j * 4; c < j * 4 + 4; c++) {
      const k = 14 * c;
      n += s.M[k];
      a += s.M[k + 1];
      e += s.M[k + 4] + s.M[k + 5] + s.M[k + 6];
    }
    const U = a / n;
    y.push((j + 0.5) / nb);
    u.push(U / S.v0);
    T.push((((e / n - U * U) / 3) * 2) / S.v0 ** 2);
  }
  const sy = u.map((v, j) => (v - u[nb - 1 - j]) / 2),
    st = T.map((v, j) => (v + T[nb - 1 - j]) / 2);
  (out.models as Record<string, unknown>)[model] = {
    pxy: +m.toFixed(6),
    pxy_standard_error: +sd.toFixed(6),
    profile: { y, u: sy.map((v) => +v.toFixed(5)), T: st.map((v) => +v.toFixed(5)) },
  };
  console.log(
    model,
    'Pxy',
    m.toFixed(5),
    '+-',
    sd.toFixed(5),
    ((Date.now() - t0) / 1000).toFixed(0) + ' s',
    'u(0)',
    sy[0].toFixed(4),
    'Tmid',
    st[25].toFixed(4),
  );
  writeFileSync(new URL('../src/data/couette-fine.json', import.meta.url), JSON.stringify(out));
}
