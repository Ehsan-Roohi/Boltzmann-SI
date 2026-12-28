// Moves every slider, presses every button, switch and choice of every chapter at every level, and reports errors.
// Usage: node tools/controls.mjs   (needs a build in dist/ and Chrome)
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
const p = await (await b.newContext({ viewport: { width: 1000, height: 640 } })).newPage();
let where = '',
  errors = 0;
const bad = (kind, text) => {
  if (/GPU stall|GL Driver|accounts\.google/.test(text)) return;
  errors++;
  console.log(`[${kind}] ${where}: ${text.slice(0, 300)}`);
};
p.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') bad(m.type(), m.text());
});
p.on('pageerror', (e) => bad('exception', `${e.message} ${(e.stack || '').split('\n').slice(1, 3).join(' | ')}`));
await p.goto(`http://localhost:${srv.address().port}/?still`);
await p.waitForFunction(() => window.mu?.current, null, { timeout: 120000 });
await p.evaluate(() => document.querySelector('.open1 .btn.main')?.click());
const ids = await p.evaluate(() => window.mu.chapters.map((c) => c.id));
// chapters whose first choice changes all other instruments
const MODES = {
  dsmc: 'Step by step',
  'molecules-to-fluids': 'Flow',
  future: 'Look at',
};
// too slow on a software renderer
const HEAVY = ['1 million', '4 million', 'Steps per picture'];
let used = 0;
for (const level of (process.env.LEVELS || '1,3').split(',').map(Number)) {
  for (const id of ids.filter((q) => !process.env.ONLY || process.env.ONLY.split(',').includes(q))) {
    await p.evaluate(
      async ([id, level]) => {
        const app = window.mu;
        app.level.value = level;
        await app.goto(id);
        for (let k = 0; k < 400 && app.busy; k++) await new Promise((q) => setTimeout(q, 25));
        app.stage.tick(0.03);
      },
      [id, level],
    );
    // chapters with explanations: every step of every topic
    const steps = await p.evaluate(() =>
      window.mu.current.topics.flatMap((t) => t.steps.map((_, i) => `${t.id}:${i}`)),
    );
    const modes = steps.length
      ? steps
      : MODES[id]
        ? await p.evaluate((t) => {
            const box = [...document.querySelectorAll('.panel fieldset, .panel .ctl')].find((e) =>
              e.textContent.includes(t),
            );
            return [...box.querySelectorAll('label')].map((l) => l.textContent.trim());
          }, MODES[id])
        : [''];
    for (const mode of modes) {
      if (mode)
        await p.evaluate(async (t) => {
          const step = /^([\w-]+):(\d+)$/.exec(t);
          if (step) window.mu.openTopic(step[1], Number(step[2]));
          else [...document.querySelectorAll('.panel label')].find((l) => l.textContent.trim() === t).click();
          for (let i = 0; i < 4; i++) window.mu.stage.tick(0.03);
          await new Promise((q) => setTimeout(q, 700)); // data files and workers
          for (let i = 0; i < 4; i++) window.mu.stage.tick(0.03);
        }, mode);
      // the instruments change while they are used, so take one unseen control after another
      const seen = new Set([...(modes[0] ? modes : []), ...HEAVY]);
      for (let n = 0; n < 140; n++) {
        const what = await p.evaluate(
          (done) => {
            const app = window.mu,
              tick = (k) => {
                for (let i = 0; i < k; i++) app.stage.tick(0.03);
              };
            const list =
              '.panel input, .panel select, .panel button:not(.fold):not([data-topic]):not(.nav button):not([data-term]), .trans button, .trans input';
            for (const e of document.querySelectorAll(list)) {
              if (e.disabled || !e.offsetParent) continue;
              const label = (
                  e.labels?.[0]?.textContent ||
                  e.getAttribute('aria-label') ||
                  e.textContent ||
                  e.name
                ).trim(),
                name = e.type === 'radio' ? label : label.replace(/[-\d.,×−⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, '#').slice(0, 60);
              if (done.includes(name)) continue;
              const fire = (v) => {
                e.value = v;
                e.dispatchEvent(new Event('input', { bubbles: true }));
                e.dispatchEvent(new Event('change', { bubbles: true }));
                tick(2);
              };
              if (e.type === 'range') {
                const was = e.value;
                fire(e.min);
                fire(e.max);
                fire(was);
              } else if (e.tagName === 'SELECT') {
                const was = e.value;
                for (const o of e.options) fire(o.value);
                fire(was);
              } else {
                e.click();
                tick(3);
                if (e.type === 'checkbox') {
                  e.click();
                  tick(1);
                }
              }
              return name;
            }
            return null;
          },
          [...seen],
        );
        if (!what) break;
        where = `${id}, ${mode}, level ${level}, ${what}`;
        seen.add(what);
        used++;
        // no reading may show NaN or Infinity, and no position may be lost
        const wrong = await p.evaluate(() => {
          const t = document.querySelector('.panel').textContent,
            c = window.mu.world.cloud,
            n = c.geo.instanceCount;
          let lost = 0;
          for (let i = 0; i < 4 * Math.min(n, 20000); i++) if (!Number.isFinite(c.pos[i])) lost++;
          return [/NaN|Infinity|undefined|\[object/.exec(t)?.[0] ?? '', lost];
        });
        if (wrong[0]) bad('reading', `the panel shows ${wrong[0]}`);
        if (wrong[1]) bad('positions', `${wrong[1]} numbers are not finite`);
      }
      console.log(
        `${id}${mode ? `, ${mode}` : ''}, level ${level}: ${seen.size - HEAVY.length - (modes[0] ? modes.length : 0)} controls`,
      );
    }
  }
}
console.log(`${used} controls used, ${errors} errors`);
await b.close();
srv.close();
process.exit(errors ? 1 : 0);
