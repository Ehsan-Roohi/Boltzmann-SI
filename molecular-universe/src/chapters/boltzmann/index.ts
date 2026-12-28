/** Chapter 5. The Boltzmann equation: every term explained step by step, in space and on the map of velocities. */
import type * as THREE from 'three';
import { Chapter, type Badge, type Region, type TourStep } from '../../app/chapter';
import type { Plot } from '../../ui/plot';
import { group } from '../../ui/controls';
import { clear, fmt, h } from '../../ui/dom';
import { tex } from '../../ui/tex';
import { SHARED } from '../../engine/cloud';
import { TOP, type Host, type Scene } from './scene';
import { LayerScene } from './layer';
import { PhaseScene } from './phase';
import { EncounterScene } from './encounter';
import { StreamsScene } from './streams';
import { ChaosScene } from './chaos';
import { GROUPS, LESSONS, type SceneName, type TermName } from './lessons';

const TERMS: { id: TermName; tex: string; name: string; topic: string; step?: number }[] = [
  { id: 'rate', tex: '\\frac{\\partial f}{\\partial t}', name: 'change', topic: 'rate' },
  { id: 'stream', tex: '\\mathbf v\\cdot\\nabla_{\\!\\mathbf x}f', name: 'streaming', topic: 'stream' },
  { id: 'force', tex: '\\mathbf a\\cdot\\nabla_{\\!\\mathbf v}f', name: 'force', topic: 'force' },
  {
    id: 'gain',
    tex: '\\textstyle\\iint f^{\\prime}f_1^{\\prime}\\,c_r\\sigma\\,d\\Omega\\,d\\mathbf v_1',
    name: 'gain',
    topic: 'gain',
    step: 1,
  },
  {
    id: 'loss',
    tex: '\\textstyle\\iint f f_1\\,c_r\\sigma\\,d\\Omega\\,d\\mathbf v_1',
    name: 'loss',
    topic: 'gain',
    step: 0,
  },
];

export class BoltzmannChapter extends Chapter {
  readonly id = 'boltzmann-equation';
  readonly title = 'The Boltzmann equation';
  readonly short = 'The equation';
  readonly blurb =
    'The centre of the whole subject. Touch any term of the equation and see what it does to the molecules.';
  readonly story = { 1: '', 2: '', 3: '' };
  topics = LESSONS;
  frame3 = { w: 10.6, h: 9.1, dist: 22.5 };
  private scenes: Partial<Record<SceneName, Scene>> = {};
  private at: SceneName | null = null;
  private eq!: HTMLElement;
  private list!: HTMLElement;
  private body!: HTMLElement;
  private host!: Host;
  private tUI = 0;
  private playing = true;
  private rate = 1;
  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = this.host.playing = !this.playing;
    },
    rate: {
      min: 0.1,
      max: 5,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = this.host.rate = v;
      },
      label: (v: number) => `${fmt(v, 2)} × normal speed`,
    },
    clock: () => this.scene?.clock() ?? '',
  };
  tour: TourStep[] = [
    {
      say: 'This is Boltzmann’s equation of 1872. Its unknown, $f$, counts the molecules that are at one place and fly in one way. Here it is the hill: every point of the ground is a velocity, and the height says how many molecules have it.',
      do: () => this.app.openTopic('f', 2),
    },
    {
      say: 'Phase space puts place and velocity into one picture. Sideways is the position, upwards the velocity. A molecule that flies slides sideways. A collision makes it jump up or down.',
      do: () => this.app.openTopic('phase', 2),
    },
    {
      say: 'Streaming. Molecules that start at the same place with different velocities are soon at different places. The picture leans over.',
      do: () => this.app.openTopic('stream', 1),
    },
    {
      say: 'Force. A constant push raises every velocity by the same amount per second, so the whole cloud moves up.',
      do: () => this.app.openTopic('force', 1),
    },
    {
      say: 'Loss. A molecule with the velocity of the white frame is hit. It flies on with another velocity, and the frame has lost it.',
      do: () => this.app.openTopic('gain', 0),
    },
    {
      say: 'Gain. Two others collide, and one of them leaves with exactly the velocity of the frame.',
      do: () => this.app.openTopic('gain', 1),
    },
    {
      say: 'Gain minus loss for all velocities at once. Green grows, red shrinks. Molecules leave the two streams and fill the space between them.',
      do: () => this.app.openTopic('gain', 5),
    },
    {
      say: 'When gain equals loss at every velocity, the shape stops changing. That shape is Maxwell’s distribution.',
      do: () => this.app.openTopic('equil', 2),
    },
    {
      say: 'And this is where fluid mechanics comes from. Friction and heat flux are sums over the cloud, with plus and minus parts that do not quite cancel.',
      do: () => this.app.openTopic('moments', 3),
    },
  ];

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    r.min = 6;
    r.max = 60;
    r.flyTo({ target: [0, -0.06, 0], yaw: 0, pitch: 0.13, dist: this.frame3.dist }, 1.2);
    SHARED.uFog0.value = 40;
    r.onTap = (x, y) => this.scene?.tap(this.app.stage.ray(x, y));
    this.playing = true;
    this.host = {
      app: this.app,
      root,
      rate: this.rate,
      playing: true,
      plot: (p: Plot) => {
        this.plots.push(p);
        return p.el;
      },
      refresh: () => this.fill(),
    };
    const op = (s: string) => h('span', { class: 'op', html: tex(s) }),
      term = (id: TermName) => {
        const t = TERMS.find((q) => q.id === id)!;
        return h(
          'button',
          {
            type: 'button',
            class: `term ${id}`,
            'data-term': id,
            title: `Explain this term: ${t.name}`,
            onclick: () => this.app.openTopic(t.topic, t.step ?? 0),
          },
          h('span', { class: 'tx', html: tex(`\\displaystyle ${t.tex}`) }),
          h('span', { class: 'nm' }, t.name),
        );
      };
    this.eq = this.app.addExtra(
      h(
        'div',
        { class: 'bigeq terms', role: 'group', 'aria-label': 'The Boltzmann equation, term by term' },
        h('div', { class: 'side' }, term('rate'), op('+'), term('stream'), op('+'), term('force')),
        h('div', { class: 'side' }, op('='), term('gain'), op('-'), term('loss')),
      ),
    );
    this.list = h(
      'div',
      { class: 'topics' },
      GROUPS.map(([g, ids]) => [
        h('p', null, g),
        h(
          'div',
          null,
          ids.map((id) =>
            h(
              'button',
              { type: 'button', 'data-topic': id, onclick: () => this.app.openTopic(id) },
              LESSONS.find((q) => q.id === id)!.name,
            ),
          ),
        ),
      ]),
    );
    this.body = h('div');
    panel.append(group(null, this.list), this.body);
  }
  private get scene(): Scene | null {
    return this.at ? (this.scenes[this.at] ?? null) : null;
  }
  private make(n: SceneName): Scene {
    const H = this.host;
    return (this.scenes[n] ??=
      n === 'layer'
        ? new LayerScene(H)
        : n === 'phase'
          ? new PhaseScene(H)
          : n === 'encounter'
            ? new EncounterScene(H)
            : n === 'streams'
              ? new StreamsScene(H)
              : new ChaosScene(H));
  }
  onTopic(id: string, step: number): void {
    const s = LESSONS.find((q) => q.id === id)!.steps[step],
      [name, mode] = s.view;
    if (name !== this.at) {
      this.scene?.leave();
      this.at = name;
      this.app.world.depart(1.1);
    }
    this.make(name).open(mode);
    this.playing = this.host.playing = true;
    for (const b of this.list.querySelectorAll<HTMLElement>('[data-topic]')) {
      const on = b.dataset.topic === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-current', String(on));
    }
    for (const b of this.eq.querySelectorAll<HTMLElement>('[data-term]')) {
      const on = !!s.terms?.includes(b.dataset.term as TermName) && id !== 'equation';
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    this.fill();
    this.app.syncTransport();
  }
  /** Instruments of the present view. */
  private fill(): void {
    for (const p of this.plots) p.dispose();
    this.plots = [];
    clear(this.body);
    const s = this.scene;
    if (!s) return;
    for (const e of s.panel()) if (e) this.body.append(e);
    s.ui();
    this.badge = s.badge();
    this.app.setBadge(this.badge);
  }
  frame(dt: number): void {
    const s = this.scene;
    if (!s) return;
    s.frame(dt);
    this.tUI += dt;
    if (this.tUI > 0.16) {
      this.tUI = 0;
      s.ui();
    }
  }
  reset(): void {
    this.scene?.again();
    this.playing = this.host.playing = true;
  }
  onQuality(): void {
    const keep = this.at;
    this.scene?.leave();
    (this.scenes.streams as StreamsScene | undefined)?.stop();
    this.scenes = {};
    this.at = null;
    if (keep) this.app.openTopic(LESSONS[this.app.topic].id, this.app.step);
  }
  exit(): void {
    this.scene?.leave();
    (this.scenes.streams as StreamsScene | undefined)?.stop();
    this.scenes = {};
    this.at = null;
  }
  region(): Region | null {
    return this.at === 'encounter'
      ? null
      : {
          min: [-TOP.x, TOP.y0, -TOP.z],
          max: [TOP.x, TOP.y1, TOP.z],
          n: [4, 1, 1],
          pull: 'Pull the places apart',
        };
  }
  parameters(): Record<string, number | string | boolean> {
    return { view: `${this.app.topic + 1}.${this.app.step + 1}`, ...(this.scene?.parameters() ?? {}) };
  }
}
export type { Badge };
