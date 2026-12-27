// Drives the built page in headless Chrome and takes pictures. Usage: node tools/shot.mjs plan.json
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import http from 'http';
import path from 'path';
import fs from 'fs';
const require = createRequire(process.env.PW || import.meta.url);
const { chromium } = require('playwright');
const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const root = path.resolve(plan.root || 'dist');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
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
const port = srv.address().port;
const b = await chromium.launch({
  executablePath: process.env.CHROME,
  args: [
    '--no-sandbox',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-background-networking',
    '--disable-component-update',
    '--host-resolver-rules=MAP accounts.google.com 127.0.0.1',
    ...(plan.args || []),
  ],
});
const ctx = await b.newContext({
  viewport: { width: plan.w || 1440, height: plan.h || 860 },
  deviceScaleFactor: plan.dpr || 1,
  isMobile: !!plan.mobile,
  hasTouch: !!plan.mobile,
});
const p = await ctx.newPage();
let errors = 0;
p.on('console', (m) => {
  if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) {
    errors++;
    console.log(`[${m.type()}]`, m.text().slice(0, 500));
  }
});
p.on('pageerror', (e) => {
  errors++;
  console.log('[pageerror]', e.message, (e.stack || '').split('\n').slice(1, 4).join(' | '));
});
await p.goto(`http://localhost:${port}/?still${plan.query || ''}${plan.hash ? '#' + plan.hash : ''}`);
await p
  .waitForFunction(() => window.mu && window.mu.current, null, { timeout: 120000 })
  .catch(() => console.log('no chapter started'));
for (const s of plan.steps) {
  const t0 = Date.now();
  if (s.eval) {
    const r = await p.evaluate(`(async () => { const app = window.mu; ${s.eval} })()`);
    if (r !== undefined) console.log(s.name || '', JSON.stringify(r).slice(0, 1500));
  }
  if (s.ticks)
    await p.evaluate(
      async ([n, dt]) => {
        const g = window.mu.stage;
        const rnd = g.render.bind(g);
        g.render = () => {};
        for (let i = 0; i < n; i++) {
          g.tick(dt);
          if (i % 20 === 19) await new Promise((q) => setTimeout(q, 0));
        }
        g.render = rnd;
        g.render();
      },
      [s.ticks, s.dt || 1 / 30],
    );
  if (s.wait) await p.waitForTimeout(s.wait);
  if (s.click) await p.click(s.click);
  if (s.out) {
    await p.evaluate(() => {
      window.mu.stage.render();
      return new Promise((q) => requestAnimationFrame(() => q()));
    });
    await p.screenshot({ path: s.out });
  }
  console.log('step', s.name || s.out || '', `${Date.now() - t0} ms`);
}
console.log('errors', errors);
await b.close();
srv.close();
process.exit(0);
