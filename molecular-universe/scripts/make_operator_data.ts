/** Training pairs (state, exact collision term) for the learned operator of chapter 11. Usage: tsx make_operator_data.ts out.bin */
import { writeFileSync } from 'fs';
import { OperatorLab, randomState, OP } from '../src/physics/learned';
import { Rng } from '../src/physics/rng';
const lab = new OperatorLab(null),
  N = OP.N,
  rng = new Rng(20261227),
  out: number[] = [],
  states = 2600,
  q = new Float64Array(N);
let kept = 0;
for (let k = 0; k < states; k++) {
  const g = lab.state(randomState(() => rng.next()));
  if (g.some((x) => x < 0 || !Number.isFinite(x))) continue;
  kept++;
  let t = 0;
  for (const T of [0, 0.3 * rng.next(), 0.4 + 0.5 * rng.next(), 1 + 1.4 * rng.next(), 2.6 + 2 * rng.next()]) {
    while (t < T - 1e-9) {
      const d = Math.min(0.08, T - t);
      lab.step(g, d, 'exact');
      t += d;
    }
    lab.exact(g, q);
    for (let i = 0; i < N; i++) out.push((g[i] - lab.gM[i]) / lab.r[i]);
    for (let i = 0; i < N; i++) out.push(q[i] / lab.r[i]);
  }
}
writeFileSync(process.argv[2], Buffer.from(Float32Array.from(out).buffer));
console.log('states', kept, 'pairs', out.length / 2 / N);
