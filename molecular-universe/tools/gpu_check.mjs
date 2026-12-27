// Checks the solver that runs on the graphics card (src/engine/gpugas.ts) in a headless browser and writes
// validation/parts/gpu.json. Needs a build in dist/ and Chrome. Usage: node tools/gpu_check.mjs
import { createRequire } from 'module';
import http from 'http';
import path from 'path';
import fs from 'fs';
const require = createRequire(process.env.PW || import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(process.env.DIST || 'dist');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};
const srv = http
  .createServer((q, r) => {
    const p = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!p.startsWith(root) || !fs.existsSync(p)) {
      r.writeHead(404);
      r.end();
      return;
    }
    r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(r);
  })
  .listen(0);
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const p = await (await b.newContext({ viewport: { width: 900, height: 600 } })).newPage();
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto(`http://localhost:${srv.address().port}/?still#future`);
await p.waitForFunction(() => window.mu?.current, null, { timeout: 120000 });
await p.evaluate(async () => {
  document.querySelector('.open1 .btn.main')?.click();
  await window.mu.goto('future');
  window.mu.current.show('gpu');
  await new Promise((q) => setTimeout(q, 1500));
  window.Gas = window.mu.current.gas.constructor;
  window.R = window.mu.stage.renderer;
});
const run = (f, a) => p.evaluate(f, a),
  t0 = Date.now(),
  log = (...q) => console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s', ...q);

// 1. Collisions: in a uniform gas the BGK model lets an anisotropy decay exactly as exp(-nu t)
const relax = await run(() => {
  const g = new window.Gas(window.R, { side: 512, Mach: 0, Kn: 0.5, Tw: 1, nx: 128, ny: 80, body: false }),
    m = g.mats.init,
    N = 512 * 512,
    A = new Float32Array(4 * N),
    B = new Float32Array(4 * N);
  m.fragmentShader = m.fragmentShader.replace('u + g.x, g.y', 'u + 1.3 * g.x, .8 * g.y');
  m.needsUpdate = true;
  g.full('init', g.s[g.si]);
  g.deposit();
  g.accumulate(1);
  const out = [],
    nu = 0.9027 / 0.5;
  const look = () => {
    const s = g.s[g.si];
    window.R.readRenderTargetPixels(s, 0, 0, 512, 512, A, undefined, 0);
    window.R.readRenderTargetPixels(s, 0, 0, 512, 512, B, undefined, 1);
    let x = 0,
      y = 0,
      z = 0,
      xx = 0,
      yy = 0,
      zz = 0;
    for (let i = 0; i < N; i++) {
      const a = A[4 * i + 2],
        b = A[4 * i + 3],
        c = B[4 * i];
      x += a;
      y += b;
      z += c;
      xx += a * a;
      yy += b * b;
      zz += c * c;
    }
    const T = [xx / N - (x / N) ** 2, yy / N - (y / N) ** 2, zz / N - (z / N) ** 2].map((q) => 2 * q),
      Tm = (T[0] + T[1] + T[2]) / 3;
    out.push([nu * Math.pow(Tm, 0.19) * g.time, T[0] / Tm, T[1] / Tm, T[2] / Tm, Tm, x / N, y / N]);
  };
  look();
  const each = Math.max(1, Math.round(0.25 / (nu * g.dt)));
  for (let k = 0; k < 14; k++) {
    for (let i = 0; i < each; i++) g.step();
    look();
  }
  g.dispose();
  return out;
});
const a0 = relax[0][1] - relax[0][2],
  fit = relax.map((q) => [q[0], (q[1] - q[2]) / a0, Math.exp(-q[0])]);
log('relaxation', fit.map((q) => q.map((v) => v.toFixed(3)).join(' ')).join(' | '));
log('energy', relax.map((q) => q[4].toFixed(4)).join(' '));

// 2. Flight, wall and inflow: without collisions the density on the axis is known exactly
const line = (o) =>
  run(async ({ side, Mach, Kn, settle, mean }) => {
    const g = new window.Gas(window.R, { side, Mach, Kn, Tw: 1.5 });
    for (let i = 0; i < settle; i++) {
      g.step();
      if (i % 100 === 99) {
        g.calibrate();
        await new Promise((q) => setTimeout(q, 0));
      }
    }
    g.restartAverage();
    g.seen = 0;
    const T0 = g.time;

    const acc = g.accumulate.bind(g);
    g.accumulate = () => acc(1 / g.seen);
    for (let i = 0; i < mean; i++) {
      g.step();
      if (i % 100 === 99) await new Promise((q) => setTimeout(q, 0));
    }
    g.calibrate();
    const n = Math.floor(((g.c[0] - 1) / g.L[0]) * g.nx),
      y0 = g.ny / 2 - 2,
      d = g.read(0, y0, n, 4),
      r = [];
    for (let i = 0; i < n; i++) {
      let a = 0,
        u = 0,
        v = 0,
        z = 0,
        e = 0;
      for (let j = 0; j < 4; j++) {
        const k = 5 * (j * n + i);
        a += d[k];
        u += d[k + 1];
        v += d[k + 2];
        z += d[k + 3];
        e += d[k + 4];
      }
      u /= a;
      v /= a;
      z /= a;
      r.push([((i + 0.5) / g.nx) * g.L[0] - g.c[0], a / 4 / g.nInf, u, ((e / a - u * u - v * v - z * z) * 2) / 3]);
    }
    // the undisturbed stream: a strip near the inlet over the whole height, where statistics are good
    const strip = g.read(1, 0, 20, g.ny),
      S = [0, 0, 0, 0, 0];
    for (let i = 0; i < strip.length; i++) S[i % 5] += strip[i];
    const um = S[1] / S[0],
      vm = S[2] / S[0],
      wm = S[3] / S[0],
      free = [S[0] / 20 / g.ny / g.nInf, um, ((S[4] / S[0] - um * um - vm * vm - wm * wm) * 2) / 3];
    const out = { line: r, free, nInf: g.nInf, time: g.time - T0, dt: g.dt };
    g.dispose();
    return out;
  }, o);
const erf = (x) => {
  const t = 1 / (1 + 0.5 * Math.abs(x)),
    r =
      t *
      Math.exp(
        -x * x -
          1.26551223 +
          t *
            (1.00002368 +
              t *
                (0.37409196 +
                  t *
                    (0.09678418 +
                      t *
                        (-0.18628806 +
                          t *
                            (0.27886807 +
                              t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
      );
  return x >= 0 ? 1 - r : r - 1;
};
const free = (s, Mach, Tw) => {
  const U = Mach * Math.sqrt(5 / 6),
    al = Math.asin(1 / s),
    n = 400;
  let w = 0,
    cut = 0;
  for (let i = 0; i < n; i++) {
    const be = -al + (2 * al * (i + 0.5)) / n,
      B = s * Math.cos(be),
      t = B - Math.sqrt(Math.max(0, B * B - s * s + 1)),
      x = -s + t * Math.cos(be),
      y = t * Math.sin(be),
      S = -U * x;
    void y;
    w += ((Math.exp(-S * S) + Math.sqrt(Math.PI) * S * (1 + erf(S))) / Math.sqrt(Tw)) * (al / n / Math.PI);
    for (let c = 0.02; c < 6; c += 0.04)
      cut += (Math.exp(-(c * c + 2 * c * U * Math.cos(be) + U * U)) / Math.PI) * c * 0.04 * ((2 * al) / n);
  }
  return 1 - cut + w;
};
const fm = await line({ side: 256, Mach: 5, Kn: 1e6, settle: 5000, mean: 6000 }),
  cmp = fm.line.map((q) => [q[0], q[1], free(-q[0], 5, 1.5)]);
let e = 0,
  s = 0;
for (const q of cmp) {
  e += (q[1] - q[2]) ** 2;
  s += (q[2] - 1) ** 2;
}
const l2 = Math.sqrt(e / s);
log(
  'free flight, L2 of the density rise',
  l2.toFixed(4),
  cmp
    .filter((_, i) => i % 9 === 0 || i > cmp.length - 3)
    .map((q) => q.map((v) => v.toFixed(2)).join(' '))
    .join(' | '),
);

// 3. The bow shock at a small Knudsen number, against the jumps of Rankine and Hugoniot and the total temperature
const bow = await line({ side: 512, Mach: 5, Kn: 0.05, settle: 2200, mean: 2500 }),
  avg = (k) => bow.free[k - 1],
  Tmax = Math.max(...bow.line.map((q) => q[3])),
  at = bow.line.find((q) => q[3] === Tmax);
log(
  'free stream n, u, T',
  avg(1).toFixed(4),
  avg(2).toFixed(4),
  avg(3).toFixed(4),
  'top temperature',
  Tmax.toFixed(3),
  'at',
  at[0].toFixed(2),
  'density there',
  at[1].toFixed(3),
);
await b.close();
srv.close();
const pc = (x) => `${(100 * x).toFixed(2)} %`,
  dev = Math.max(...fit.map((q) => Math.abs(q[1] - q[2]))),
  dE = Math.abs(relax.at(-1)[4] / relax[0][4] - 1),
  U = 5 * Math.sqrt(5 / 6);
const checks = [
  {
    what: 'Decay of a temperature difference between two directions, greatest distance from exp(−νt)',
    got: dev.toFixed(4),
    ref: '0',
    limit: 'below 0.01',
    pass: dev < 0.01,
  },
  {
    what: 'Energy of the uniform gas after 3.5 relaxation times, change',
    got: pc(dE),
    ref: '0',
    limit: 'below 1 % (kept on average, not exactly)',
    pass: dE < 0.01,
  },
  {
    what: 'Density ahead of the cylinder without collisions, L2 against the exact integral',
    got: pc(l2),
    ref: '0',
    limit: 'below 2 %',
    pass: l2 < 0.02,
  },
  {
    what: 'Density of the free stream at Kn = 0.05, Mach 5, from the inflow',
    got: avg(1).toFixed(4),
    ref: '1',
    limit: 'within 1 %',
    pass: Math.abs(avg(1) - 1) < 0.01,
  },
  {
    what: 'Velocity of the free stream',
    got: avg(2).toFixed(4),
    ref: U.toFixed(4),
    limit: 'within 0.5 %',
    pass: Math.abs(avg(2) / U - 1) < 0.005,
  },
  {
    what: 'Temperature of the free stream',
    got: avg(3).toFixed(4),
    ref: '1',
    limit: 'within 1 %',
    pass: Math.abs(avg(3) - 1) < 0.01,
  },
  {
    what: 'Highest temperature in the bow shock, between the jump and the total temperature',
    got: Tmax.toFixed(2),
    ref: '8.68 to 9.33',
    limit: 'within 3 % of that range',
    pass: Tmax > 8.68 * 0.97 && Tmax < 9.333 * 1.03,
  },
];
for (const c of checks) console.log(c.pass ? 'pass' : 'FAIL', c.what, c.got, `(${c.ref}, ${c.limit})`);
fs.mkdirSync('validation/parts', { recursive: true });
fs.writeFileSync(
  'validation/parts/gpu.json',
  JSON.stringify({
    name: 'gpu',
    date: new Date().toISOString(),
    checks,
    curves: { relax: fit, free: cmp, bow: bow.line },
  }),
);
process.exit(0);
