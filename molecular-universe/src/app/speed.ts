import { h } from '../ui/dom';
import { QUALITY, type QualityName } from '../engine/stage';
import { GpuGas } from '../engine/gpugas';
import type { App } from './app';

/**
 * A test of the reader's own computer: six scenes in full resolution, about half a minute in all. It then picks the
 * highest quality setting that still gives a smooth picture, and measures the solver on the graphics card.
 */
export interface SpeedResult {
  graphics: string;
  size: string;
  rows: { scene: string; quality: QualityName; fps: number; slow: number }[];
  /** particle updates per second of the solver on the graphics card */
  updates: number;
  chosen: QualityName;
}

const LEVELS = Object.keys(QUALITY) as QualityName[];
const SCENES: { id: string; name: string; set?: (chapter: unknown) => void }[] = [
  { id: 'air', name: 'Molecules of air', set: (c) => (c as { go: (z: number, s: number) => void }).go(-7.3, 0.4) },
  { id: 'follow-a-molecule', name: 'One molecule' },
  { id: 'boltzmann-equation', name: 'The Boltzmann equation' },
  { id: 'knudsen', name: 'Gas between plates' },
  { id: 'molecules-to-fluids', name: 'Molecular dynamics and DSMC' },
  {
    id: 'future',
    name: 'A quarter of a million simulators',
    set: (c) => (c as { show: (v: string) => void }).show('gpu'),
  },
];
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export class SpeedTest {
  private stopped = false;
  constructor(private app: App) {}

  /** What the browser says about the graphics hardware. */
  static graphics(app: App): string {
    const g = app.stage.renderer.getContext(),
      x = g.getExtension('WEBGL_debug_renderer_info');
    return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER));
  }

  /** Median and slowest twentieth of the frame rate over a stretch of time. */
  private async sample(ms: number): Promise<{ fps: number; slow: number }> {
    const list: number[] = [];
    this.app.stage.probe = (q) => list.push(q);
    await wait(ms);
    this.app.stage.probe = null;
    list.sort((a, b) => a - b);
    const at = (f: number) => list[Math.min(list.length - 1, Math.floor(f * list.length))] || 1000;
    return { fps: 1000 / at(0.5), slow: 1000 / at(0.95) };
  }
  private async scene(k: number): Promise<{ fps: number; slow: number }> {
    const s = SCENES[k];
    await this.app.goto(s.id, true);
    s.set?.(this.app.current);
    await wait(1300);
    return this.sample(2200);
  }

  async run(say: (text: string) => void): Promise<SpeedResult | null> {
    const { app } = this,
      st = app.stage,
      rows: SpeedResult['rows'] = [];
    st.hold(true);
    try {
      for (let k = 0; k < SCENES.length && !this.stopped; k++) {
        say(`Scene ${k + 1} of ${SCENES.length}: ${SCENES[k].name}`);
        rows.push({ scene: SCENES[k].name, quality: st.quality.name, ...(await this.scene(k)) });
      }
      if (this.stopped) return null;
      // the last scene has its own number of simulators, so the setting is chosen with the slowest of the others
      const own = rows.slice(0, -1),
        k = own.indexOf(own.reduce((a, b) => (b.fps < a.fps ? b : a)));
      let best = st.quality.name,
        now = own[k];
      const smooth = (r: { fps: number; slow: number }) => r.fps >= 48 && r.slow >= 28;
      for (const step of smooth(now) ? [1] : [-1])
        for (let q = LEVELS.indexOf(best) + step; q >= 0 && q < LEVELS.length && !this.stopped; q += step) {
          say(`Trying the setting ${LEVELS[q]}`);
          await app.goto(k === 0 ? SCENES[1].id : SCENES[0].id, true);
          app.quality(LEVELS[q], false);
          now = { scene: own[k].scene, quality: LEVELS[q], ...(await this.scene(k)) };
          rows.push(now);
          if (step > 0 && !smooth(now)) break;
          best = LEVELS[q];
          if (step < 0 && smooth(now)) break;
        }
      if (this.stopped) return null;
      say('The solver on the graphics card');
      const updates = GpuGas.available(st.renderer) ? this.solver() : 0;
      app.quality(best, true);
      return {
        graphics: SpeedTest.graphics(app),
        size: `${st.renderer.domElement.width} × ${st.renderer.domElement.height}`,
        rows,
        updates,
        chosen: best,
      };
    } finally {
      st.probe = null;
      st.hold(false);
    }
  }
  /** One million simulators as fast as the card allows, without waiting for the screen. */
  private solver(): number {
    const g = new GpuGas(this.app.stage.renderer, { side: 1024, Mach: 5, Kn: 0.3, Tw: 1.5 });
    g.sync();
    let steps = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 900 && steps < 4000) {
      for (let i = 0; i < 4; i++) g.step();
      g.sync();
      steps += 4;
    }
    const rate = (steps * g.N * 1000) / (performance.now() - t0);
    g.dispose();
    return rate;
  }
  stop(): void {
    this.stopped = true;
  }

  static text(r: SpeedResult): string {
    return [
      `The Molecular Universe, speed test, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
      `Graphics: ${r.graphics}`,
      `Picture: ${r.size} pixels`,
      ...r.rows.map(
        (q) => `${q.scene} (${q.quality}): ${q.fps.toFixed(0)} pictures per second, slowest ${q.slow.toFixed(0)}`,
      ),
      `Solver on the graphics card: ${(r.updates / 1e6).toFixed(0)} million particle updates per second`,
      `Setting chosen: ${r.chosen}`,
    ].join('\n');
  }

  /** The result as a table for the page about the program. */
  static table(r: SpeedResult): HTMLElement {
    const cell = (t: string) => h('td', null, t);
    return h(
      'div',
      null,
      h(
        'div',
        { class: 'wide' },
        h(
          'table',
          { class: 'agree' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              ['Scene', 'Setting', 'Pictures per second', 'Slowest'].map((t) => h('th', null, t)),
            ),
          ),
          h(
            'tbody',
            null,
            r.rows.map((q) =>
              h('tr', null, cell(q.scene), cell(q.quality), cell(q.fps.toFixed(0)), cell(q.slow.toFixed(0))),
            ),
          ),
        ),
      ),
      h(
        'p',
        null,
        `${r.graphics}, ${r.size} pixels. The solver on the graphics card moves ${(r.updates / 1e6).toFixed(0)} million simulators per second. Screens limit the rate, often to 60 or 120. The setting is now ${r.chosen}.`,
      ),
    );
  }
}
