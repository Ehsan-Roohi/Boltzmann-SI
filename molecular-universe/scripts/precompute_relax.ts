/** Relaxation of two opposing streams by the full Boltzmann equation, for chapter 5. Writes public/data/relax.{json,bin}. */
import { writeFileSync } from 'fs';
import { relax, type RelaxFrame } from '../src/solvers/jobs';
const steps = 64,
  t0 = Date.now(),
  N = Number(process.argv[2] ?? 32),
  F: RelaxFrame[] = [];
for (const f of relax({ N, steps, dt: 4 / steps, a: 1.42, fine: true })) {
  F.push(f);
  if (f.k % 8 === 0)
    console.log(
      f.t.toFixed(2),
      'H',
      (f.H / f.n).toFixed(5),
      'n',
      f.n.toFixed(6),
      'T',
      f.T.toFixed(6),
      'Tx',
      f.Tx.toFixed(4),
      'max|Q|',
      Math.max(...f.gain.map((g, i) => Math.abs(g - f.loss[i]))).toExponential(2),
      'raw',
      f.raw.map((x) => x.toExponential(1)).join(' '),
      ((Date.now() - t0) / 1000).toFixed(0) + 's',
    );
}
const ks = ['f', 'gain', 'loss'] as const,
  sc = ks.map((k) => Math.max(...F.map((f) => f[k].reduce((a, b) => Math.max(a, b), 0)))),
  n2 = N * N,
  B = new Uint16Array(F.length * 3 * n2);
F.forEach((f, i) =>
  ks.forEach((k, j) => {
    for (let q = 0; q < n2; q++) B[(i * 3 + j) * n2 + q] = Math.round((65535 * Math.max(0, f[k][q])) / sc[j]);
  }),
);
writeFileSync(new URL('../public/data/relax.bin', import.meta.url), Buffer.from(B.buffer));
writeFileSync(
  new URL('../public/data/relax.json', import.meta.url),
  JSON.stringify({
    N,
    L: F[0].L,
    steps,
    scale: sc,
    frames: F.map((f) => ({
      k: f.k,
      t: +f.t.toFixed(5),
      H: +f.H.toFixed(6),
      T: +f.T.toFixed(6),
      n: +f.n.toFixed(7),
      Tx: +f.Tx.toFixed(5),
      raw: f.raw.map((x) => +x.toPrecision(3)),
      fixed: f.fixed.map((x) => +x.toPrecision(3)),
    })),
  }),
);
console.log('bytes', B.byteLength);
