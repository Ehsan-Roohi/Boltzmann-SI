import * as THREE from 'three';
import { picture } from './picture';
import { SpeedTest, type SpeedResult } from './speed';
import { append, h, Signal, clear } from '../ui/dom';
import { rich } from '../ui/tex';
import { Stage, disposeTree, type QualityName } from '../engine/stage';
import { SHARED } from '../engine/cloud';
import { World } from './world';
import { ViewTool } from './viewtool';
import { ICON, KIND } from './icons';
import type { Chapter, Level, TourStep } from './chapter';
import { history as HISTORY } from '../content/history';
import { aboutHtml } from '../content/about';

const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(`mu.${k}`);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(`mu.${k}`, v);
    } catch {
      /* private mode */
    }
  },
};

/** The frame around the chapters: layout, story, instruments, transport, chapter path, tours, sheets, keys and export. */
export class App {
  readonly level = new Signal<Level>(Number(store.get('level')) > 1 ? 3 : 1);
  readonly stage: Stage;
  readonly world: World;
  chapters: Chapter[] = [];
  current: Chapter | null = null;
  readonly tool: ViewTool;
  private group = new THREE.Group();
  readonly root: HTMLElement;
  readonly view: HTMLElement;
  private storyEl: HTMLElement;
  private panelScroll: HTMLElement;
  private badgeEl: HTMLElement;
  private transEl: HTMLElement;
  private pathEl: HTMLElement;
  private capEl: HTMLElement;
  private sheets: Record<string, HTMLElement> = {};
  private bPlay!: HTMLButtonElement;
  private bStep!: HTMLButtonElement;
  private bBack!: HTMLButtonElement;
  private rate!: HTMLInputElement;
  private rateL!: HTMLElement;
  private clock!: HTMLElement;
  private rateBox!: HTMLElement;
  private lastClock = '';
  private lastPlay = true;
  touring: { steps: { ch: Chapter; s: TourStep }[]; i: number } | null = null;
  private inline = false;
  private story!: HTMLElement;
  private levelsEl!: HTMLElement;
  private topEl!: HTMLElement;
  /** where the reader is in the explanation of the chapter */
  topic = 0;
  step = 0;
  /** name of the open topic */
  get topicId(): string {
    return this.current?.topics[this.topic]?.id ?? '';
  }
  narrow = false;
  /** a phone held sideways */
  private side = false;
  private wasUpright: boolean | null = null;
  private busy = false;

  constructor(host: HTMLElement) {
    this.root = host;
    const auto = this.pickQuality();
    this.view = h('div', { class: 'view' });
    host.append(this.view);
    this.stage = new Stage(this.view, (store.get('quality') as QualityName) || auto);
    this.world = new World(this.stage.quality.name === 'ultra' ? 120000 : 60000);
    this.stage.root.add(this.group);
    this.world.addTo(this.stage.root);
    this.tool = new ViewTool(this);
    this.storyEl = h('div', { class: 'body' });
    this.panelScroll = h('div', { class: 'scroll' });
    this.badgeEl = h('button', { class: 'badge', type: 'button', onclick: () => this.open('about') });
    this.transEl = h('div', { class: 'trans', role: 'group', 'aria-label': 'Time' });
    this.pathEl = h('nav', { class: 'path', 'aria-label': 'Chapters' });
    this.capEl = h('div', { class: 'cap', role: 'status' });
    this.build();
    this.stage.onFrame = (dt, t) => this.frame(dt, t);
    this.level.on((l) => {
      host.dataset.level = String(l);
      store.set('level', String(l));
      if (this.current) {
        this.renderStory();
        this.current.onLevel(l);
      }
    });
    window.addEventListener('resize', () => this.layout());
    new ResizeObserver(() => this.drawPath()).observe(this.pathEl);
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('hashchange', () => this.fromHash());
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && this.root.classList.contains('present')) this.present(false);
    });
    this.layout();
  }
  private pickQuality(): QualityName {
    const c = navigator.hardwareConcurrency || 4,
      mob = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900,
      mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
    return mob ? (c >= 6 ? 'medium' : 'low') : c >= 10 && mem >= 8 ? 'high' : c >= 4 ? 'medium' : 'low';
  }

  private build(): void {
    const tool = (ic: string, name: string, f: () => void, keep = false) => {
      const b = h('button', {
        class: `tool${keep ? ' keep' : ''}`,
        type: 'button',
        title: name,
        'aria-label': name,
        onclick: f,
        html: ic,
      });
      b.append(h('span', null, name));
      return b;
    };
    const lv = h(
      'fieldset',
      { class: 'levels', 'aria-label': 'Level of explanation' },
      (
        [
          [1, 'Everyone', 'All'],
          [3, 'Advanced', 'Adv.'],
        ] as [Level, string, string][]
      ).map(([v, n, s]) => {
        const i = h('input', { type: 'radio', name: 'level', id: `lv${v}`, checked: this.level.value === v });
        i.addEventListener('change', () => {
          this.level.value = v;
        });
        this.level.on((l) => {
          i.checked = l === v;
        });
        return [
          i,
          h(
            'label',
            { for: `lv${v}`, title: n },
            h('span', { class: 'l' }, n),
            h('span', { class: 's', style: 'display:none' }, s),
          ),
        ];
      }),
    );
    this.levelsEl = lv;
    const top = (this.topEl = h(
      'header',
      { class: 'top' },
      h('button', { class: 'mark', type: 'button', onclick: () => this.open('index') }, 'The Molecular Universe'),
      h('span', { class: 'sp' }),
      lv,
      tool(ICON.index, 'Chapters', () => this.open('index')),
      tool(ICON.tour, 'Tour', () => this.startTour()),
      tool(ICON.history, 'History', () => this.open('history')),
      tool(ICON.view, 'View', () => this.tool.open(!this.tool.isOpen)),
      tool(ICON.present, 'Present', () => this.present(!this.root.classList.contains('present')), true),
      tool(ICON.data, 'Export', () => this.open('export')),
      tool(ICON.more, 'More', () => this.open('about')),
    ));
    // the share control of claude.ai, for the copy of the page that runs there; it does not exist on any other site
    void window.customElements
      ?.whenDefined('claude-share')
      .then(() => this.topEl.append(h('claude-share' as 'span', { class: 'host' })));
    this.story = h('section', { class: 'story', 'aria-live': 'off' });
    const panel = h(
      'aside',
      { class: 'panel', 'aria-label': 'Instruments' },
      h('button', {
        class: 'fold',
        type: 'button',
        'aria-label': 'Show or hide the instruments',
        html: ICON.fold,
        onclick: () => {
          this.root.classList.toggle('shut');
          this.layout();
        },
      }),
      this.panelScroll,
    );
    const ib = (ic: string, t: string, f: () => void) =>
      h('button', { type: 'button', title: t, 'aria-label': t, html: ic, onclick: f });
    this.bBack = ib(ICON.back, 'Back', () => this.current?.transport?.back?.());
    this.bPlay = ib(ICON.pause, 'Pause', () => this.current?.transport?.toggle());
    this.bStep = ib(ICON.step, 'Step', () => this.current?.transport?.step?.());
    const rs = ib(ICON.reset, 'Reset the experiment', () => this.current?.reset());
    this.rate = h('input', { type: 'range', min: 0, max: 1000, 'aria-label': 'Speed of time' });
    this.rate.addEventListener('input', () => {
      const r = this.current?.transport?.rate;
      if (r) {
        r.set(r.min * Math.pow(r.max / r.min, +this.rate.value / 1000));
        this.syncRate();
      }
    });
    this.rateL = h('span', { class: 'rl' });
    this.clock = h('span', { class: 'clock' });
    this.rateBox = h('span', { class: 'rate' }, this.rate, this.rateL);
    this.transEl.append(this.clock, this.rateBox, this.bBack, this.bPlay, this.bStep, rs);
    const dock = h('footer', { class: 'dock' }, this.pathEl);
    this.root.append(
      top,
      this.story,
      this.badgeEl,
      panel,
      dock,
      h('div', { class: 'transwrap' }, this.transEl),
      this.capEl,
    );
    dock.append(this.transEl);
    this.tool.mount(this.root);
    const sheet = (id: string, title: string, body: HTMLElement) => {
      const s = h(
        'div',
        { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('button', { class: 'btn x', type: 'button', onclick: () => this.close() }, 'Close'),
        h('h2', null, title),
        body,
      );
      this.sheets[id] = s;
      this.root.append(s);
      return body;
    };
    sheet('index', 'Chapters', h('ul', { class: 'idx' }));
    sheet(
      'history',
      'How the theory was found',
      h(
        'ol',
        { class: 'time' },
        HISTORY.map((e) =>
          h(
            'li',
            null,
            h('span', { class: 'yr' }, e.year),
            h(
              'div',
              { class: 'bd' },
              h('h3', null, e.who),
              h('p', { html: rich(e.text) }),
              e.see
                ? h(
                    'button',
                    {
                      class: 'btn',
                      type: 'button',
                      onclick: () => {
                        this.close();
                        void this.goto(e.see!.id).then(
                          () => e.see!.topic && this.openTopic(e.see!.topic, e.see!.step),
                        );
                      },
                    },
                    e.see.label,
                  )
                : null,
              h('p', { class: 'src', html: e.src }),
            ),
          ),
        ),
      ),
    );
    sheet('about', 'What you are looking at', h('div', { html: aboutHtml }));
    sheet('export', 'Save a picture or the data', h('div', { class: 'exp' }));
    this.fillSpeed(null);
    this.sheets.about.append(this.settings());
  }
  private qualitySelect: HTMLSelectElement | null = null;
  private speedEl = h('div', { class: 'speed' });
  /** Change the number of particles and the resolution; keep the choice for the next visit if asked to. */
  quality(name: QualityName, keep: boolean): void {
    if (keep) store.set('quality', name);
    if (this.qualitySelect) this.qualitySelect.value = name;
    this.stage.setQuality(name);
    this.current?.onQuality();
  }
  /** The button that measures this computer, and the result. */
  private fillSpeed(result: SpeedResult | null): void {
    const status = h('span', { class: 'hint', role: 'status' }),
      go = h(
        'button',
        { class: 'btn', type: 'button', onclick: () => void this.measure() },
        result ? 'Measure again' : 'Measure this computer',
      );
    clear(this.speedEl).append(
      h(
        'p',
        null,
        'Not sure which one fits? The test runs six scenes for about half a minute and picks the setting.',
      ),
      h('div', { class: 'buttons' }, go),
    );
    if (!result) return;
    const copy = h('button', { class: 'btn quiet', type: 'button' }, 'Copy the result');
    copy.addEventListener('click', () => {
      navigator.clipboard.writeText(SpeedTest.text(result)).then(
        () => (status.textContent = 'Copied.'),
        () => (status.textContent = 'The browser did not allow copying.'),
      );
    });
    this.speedEl.append(SpeedTest.table(result), h('div', { class: 'buttons' }, copy, status));
  }
  async measure(): Promise<SpeedResult | null> {
    if (this.root.classList.contains('measuring')) return null;
    const back = this.current?.id ?? 'air',
      test = new SpeedTest(this),
      text = h('span', null, 'Starting'),
      bar = h(
        'div',
        { class: 'meter', role: 'status' },
        text,
        h('button', { class: 'btn quiet', type: 'button', onclick: () => test.stop() }, 'Stop'),
      );
    this.close();
    this.endTour();
    this.root.classList.remove('opening');
    this.root.classList.add('measuring');
    this.root.append(bar);
    let result: SpeedResult | null = null;
    try {
      result = await test.run((t) => (text.textContent = t));
    } finally {
      bar.remove();
      this.root.classList.remove('measuring');
    }
    await this.goto(back, true);
    if (result) this.fillSpeed(result);
    this.open('about');
    if (result) this.speedEl.scrollIntoView({ block: 'center' });
    return result;
  }
  private settings(): HTMLElement {
    const q = h(
      'select',
      { id: 'qual', 'aria-label': 'Quality' },
      (['low', 'medium', 'high', 'ultra'] as QualityName[]).map((n) =>
        h(
          'option',
          { value: n, selected: n === this.stage.quality.name },
          {
            low: 'Low: phones and older laptops',
            medium: 'Medium',
            high: 'High: recent laptops',
            ultra: 'Ultra: workstation graphics',
          }[n],
        ),
      ),
    );
    q.addEventListener('change', () => this.quality(q.value as QualityName, true));
    this.qualitySelect = q;
    return h(
      'section',
      null,
      h('h3', null, 'Graphics'),
      h(
        'p',
        null,
        'The picture lowers its resolution when a frame takes too long. The choice below sets how many particles the experiments use.',
      ),
      h('p', null, q),
      this.speedEl,
      h('h3', null, 'Keys'),
      h('p', {
        html: 'Space starts and stops time. Left and right move through the steps of an explanation or a tour, Page up and Page down between chapters. 1 selects Everyone and 2 selects Advanced. F enters presentation mode, H hides the interface, R resets the experiment, S saves a picture. V opens the view controls, G starts and ends free flight. Drag to turn, scroll to zoom, right-drag or two fingers to pan.',
      }),
    );
  }
  register(list: Chapter[]): void {
    this.chapters = list;
    const ul = this.sheets.index.querySelector('.idx')!;
    ul.append(
      ...list.map((c) =>
        h(
          'li',
          null,
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                this.close();
                void this.goto(c.id);
              },
            },
            h('b', null, c.title),
            h('span', null, c.blurb),
          ),
        ),
      ),
    );
    this.drawPath();
  }

  // ---- layout -------------------------------------------------------------------------------------
  layout(): void {
    const W = window.innerWidth,
      H = window.innerHeight;
    const st = this.stage;
    if (st.host.clientWidth !== st.width || st.host.clientHeight !== st.height) st.resize();
    this.side = H <= 500 && W > H;
    this.narrow = W <= 820 && !this.side;
    const want = this.narrow || this.side;
    if (want !== this.inline) {
      this.inline = want;
      if (want) this.inlineStory();
      else {
        this.root.insertBefore(this.story, this.badgeEl);
        this.topEl.insertBefore(this.levelsEl, this.topEl.querySelector('.tool'));
      }
    } else if (!want && this.story.parentElement !== this.root) this.root.insertBefore(this.story, this.badgeEl);
    // the equation stands over the scene; on phones it leads the sheet, except in a tour, which has no sheet
    const big = this.root.querySelector<HTMLElement>('.bigeq'),
      sheet = want && !this.touring;
    if (big && sheet && big.parentElement !== this.panelScroll) this.panelScroll.prepend(big);
    else if (big && !sheet && big.parentElement !== this.root) this.root.append(big);
    const c = this.root.classList,
      shut = c.contains('shut') || c.contains('present') || c.contains('bare') || c.contains('opening'),
      free = c.contains('opening') || c.contains('bare'),
      still = !!this.current?.immersed,
      I = this.stage.inset;
    const cap = this.touring ? this.capEl.offsetHeight : 0,
      lesson = !!this.current?.topics.length,
      eqB = big && !sheet && !c.contains('bare') ? big.offsetTop + big.offsetHeight + 8 : 0;
    c.toggle('lessons', lesson);
    c.toggle('immersed', still);
    if (this.narrow) {
      I.left = I.right = 0;
      I.top = 40;
      I.bottom = free ? 0 : cap ? 84 + cap : shut ? 150 : 74 + H * 0.46;
    } else if (this.side) {
      I.left = 0;
      I.right = shut || this.touring ? 0 : this.panelWidth();
      I.top = free ? 0 : 34;
      I.bottom = free ? 0 : cap ? cap + 14 : 48;
    } else {
      I.right = shut ? 0 : this.panelWidth();
      const lead = c.contains('present') ? (still ? 0 : W * 0.17) : (this.current?.lead ?? 150);
      I.left = free ? 0 : lead * Math.min(1, (W - I.right) / 1110);
      I.top = 30;
      I.bottom = free ? 0 : cap ? 172 + cap : 84;
    }
    // the scenes were composed for a free area 1.25 times as wide as the window is high, and 87 % of its height
    const wide = (W - I.right) / H / 1.25,
      high = (H - I.top - I.bottom) / H / 0.867;
    this.stage.zoomTo = this.narrow || free || still ? 1 : Math.min(1, Math.max(0.6, Math.min(wide, high)));
    const f = this.current?.frame3;
    if (f && !c.contains('opening')) {
      // the free part of the window between the explanation, the instruments, the equation and the controls
      const top = Math.max(this.narrow ? 94 : 62, eqB),
        side = this.touring || c.contains('present') || c.contains('bare');
      I.top = c.contains('bare') ? 10 : top;
      if (this.narrow)
        I.bottom = c.contains('bare') ? 0 : cap ? 60 + cap : (shut ? 128 : 52 + this.sheetHeight()) + 44;
      else if (this.side) I.top = Math.max(48, eqB);
      else {
        I.left = side ? 0 : this.story.offsetWidth + 34;
        I.bottom = c.contains('bare') ? 10 : cap ? 172 + cap : 140;
      }
      const unit = H / (2 * f.dist * Math.tan((this.stage.camera.fov * Math.PI) / 360));
      this.stage.zoomTo = Math.min(
        3,
        Math.max(0.3, Math.min((W - I.left - I.right - 24) / f.w, (H - I.top - I.bottom) / f.h) / unit),
      );
    }
    if (lesson)
      this.story.classList.toggle('over', !want && this.storyEl.scrollHeight > this.storyEl.clientHeight + 2);
    this.turned();
    this.drawPath();
    this.fitBadge();
  }
  /** Phones: the explanation comes first in the sheet; the levels and the instruments follow. */
  private inlineStory(): void {
    if (this.current?.topics.length) this.panelScroll.prepend(this.story, this.levelsEl);
    else this.panelScroll.prepend(this.levelsEl, this.story);
  }
  private sheetHeight(): number {
    return (this.root.querySelector('.panel') as HTMLElement | null)?.offsetHeight ?? window.innerHeight * 0.44;
  }
  private panelWidth(): number {
    return (this.root.querySelector('.panel') as HTMLElement | null)?.offsetWidth || 330;
  }
  /** When a phone or tablet is turned, keep the scene at the size that fits the new shape. */
  private turned(): void {
    const up = this.stage.upright,
      c = this.current;
    if (this.wasUpright !== null && up !== this.wasUpright && c && c.id !== 'air') {
      this.stage.lens();
      if (!c.immersed) this.stage.rig.flyTo({ dist: this.stage.rig.dist * (up ? 1.7 : 1 / 1.7) }, 0.6);
    }
    this.wasUpright = up;
  }
  /** The note about the particles takes the room that the transport leaves. */
  private fitBadge(): void {
    const p = this.root.querySelector('.panel') as HTMLElement | null,
      open = !this.root.classList.contains('shut') && !this.root.classList.contains('present');
    this.badgeEl.style.maxWidth = this.narrow
      ? ''
      : `${Math.round(Math.min(560, Math.max(this.side ? 150 : 280, window.innerWidth - (open ? (p?.offsetWidth ?? 330) : 0) - (this.transEl.offsetWidth || 260) - 62)))}px`;
  }
  private drawPath(): void {
    if (!this.chapters.length) return;
    const n = this.chapters.length,
      W = Math.max(this.pathEl.clientWidth || 800, this.narrow ? n * 104 : 0),
      H = this.pathEl.clientHeight || 92,
      pad = this.narrow ? 54 : 62,
      x = (i: number) => pad + ((W - 2 * pad) * i) / (n - 1);
    const jig = [0.1, -0.7, 0.55, -0.35, 0.8, -0.6, 0.35, -0.8, 0.5, -0.45, 0.2],
      cy = H * 0.36,
      y = (i: number) => cy + jig[i % 11] * H * 0.15;
    const k = this.current ? this.chapters.indexOf(this.current) : -1;
    const pts = this.chapters.map((_, i) => `${x(i).toFixed(1)},${y(i).toFixed(1)}`);
    const ns = 'http://www.w3.org/2000/svg',
      svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    if (!this.narrow && (W - 2 * pad) / (n - 1) < 82) svg.classList.add('tight');
    svg.innerHTML = `<polyline class="leg" points="${pts.join(' ')}"/><polyline class="done" points="${pts.slice(0, Math.max(0, k + 1)).join(' ')}"/>`;
    this.chapters.forEach((c, i) => {
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', `ch${i === k ? ' on' : ''}`);
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', c.title);
      if (i === k) g.setAttribute('aria-current', 'page');
      g.innerHTML = `<title>${c.title}</title><rect x="${x(i) - 48}" y="0" width="96" height="${H}" fill="transparent"/><circle cx="${x(i)}" cy="${y(i)}" r="${i === k ? 7 : 5}"/><text x="${x(i)}" y="${H * 0.74}">${c.short}</text>`;
      g.addEventListener('click', () => void this.goto(c.id));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          void this.goto(c.id);
        }
      });
      svg.append(g);
    });
    clear(this.pathEl).append(svg);
    if (this.narrow && k >= 0) this.pathEl.scrollLeft = x(k) - this.pathEl.clientWidth / 2;
  }
  private rover(a: number, b: number): void {
    const svg = this.pathEl.querySelector('svg');
    if (!svg || a < 0 || a === b) return;
    const c = [...svg.querySelectorAll('circle')].map((q) => [
      Number(q.getAttribute('cx')),
      Number(q.getAttribute('cy')),
    ]);
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '4.5');
    dot.setAttribute('class', 'rover');
    svg.append(dot);
    const st = Math.sign(b - a),
      legs = Math.abs(b - a),
      T = Math.min(1500, 420 * legs),
      t0 = performance.now();
    const go = () => {
      const s = Math.min(1, (performance.now() - t0) / T) * legs,
        i = Math.min(legs - 1, Math.floor(s)),
        f = s - i,
        p = c[a + st * i],
        q = c[a + st * (i + 1)];
      if (!p || !q) {
        dot.remove();
        return;
      }
      dot.setAttribute('cx', String(p[0] + (q[0] - p[0]) * f));
      dot.setAttribute('cy', String(p[1] + (q[1] - p[1]) * f));
      if (s < legs) requestAnimationFrame(go);
      else dot.remove();
    };
    go();
  }

  // ---- chapters -----------------------------------------------------------------------------------
  fromHash(): boolean {
    const id = location.hash.slice(1),
      c = this.chapters.find((q) => q.id === id);
    if (c && c !== this.current) {
      void this.goto(c.id);
      return true;
    }
    return !!c;
  }
  async goto(id: string, quiet = false): Promise<void> {
    const c = this.chapters.find((q) => q.id === id);
    if (!c || c === this.current || this.busy) return;
    this.busy = true;
    this.root.classList.remove('opening');
    const a = this.current ? this.chapters.indexOf(this.current) : -1,
      b = this.chapters.indexOf(c);
    this.current?.exit();
    for (const p of this.current?.plots ?? []) p.dispose();
    if (this.current) this.current.plots = [];
    if (!quiet) this.rover(a, b);
    this.stage.clearLabels();
    disposeTree(this.group);
    clear(this.panelScroll);
    this.view.querySelectorAll('.extra').forEach((e) => e.remove());
    this.root.querySelectorAll('.extra').forEach((e) => e.remove());
    const w = this.world;
    w.lines.clear();
    w.lines.commit();
    w.over.clear();
    w.over.commit();
    w.ghost.commit(0);
    w.depart(a < 0 ? 0.01 : 1.6);
    w.n = 0;
    const r = this.stage.rig;
    r.follow = null;
    r.onZoom = null;
    r.custom = null;
    r.onTap = null;
    r.onHover = null;
    r.drift = 0;
    r.yawRange = null;
    r.pitchMin = -1.45;
    r.pitchMax = 1.45;
    r.pan = true;
    r.min = 2;
    r.max = 60;
    this.tool.reset();
    if (r.mode !== 'orbit') r.setMode('orbit');
    r.onTap = null;
    this.stage.onRender = null;
    this.stage.lens();
    this.stage.camera.near = 0.02;
    SHARED.uFogD.value = 0.045;
    SHARED.uFog0.value = 12;
    SHARED.uShaft.value = 1;
    this.stage.renderer.domElement.classList.remove('pick');
    this.current = c;
    this.topic = this.step = 0;
    if (this.inline) this.inlineStory();
    this.renderStory();
    this.buildList(c);
    await c.enter(this.group, this.panelScroll);
    if (c.topics.length) this.openTopic(c.topics[0].id);
    this.setBadge(c.badge.text ? c.badge : { kind: 'illustration', text: '' });
    this.syncTransport();
    this.layout();
    this.tool.sync();
    if (location.hash.slice(1) !== c.id) {
      try {
        window.history.replaceState(null, '', `#${c.id}`);
      } catch {
        location.hash = c.id;
      }
    }
    document.title = `${c.title} | The Molecular Universe`;
    this.busy = false;
  }
  /** The list of topics at the head of the instruments. */
  private buildList(c: Chapter): void {
    if (c.topics.length < 2) return;
    const row = (ids: string[]) =>
      h(
        'div',
        null,
        ids.map((id) =>
          h(
            'button',
            { type: 'button', 'data-topic': id, onclick: () => this.openTopic(id) },
            c.topics.find((q) => q.id === id)!.name,
          ),
        ),
      );
    this.panelScroll.append(
      h(
        'section',
        { class: 'grp topics', 'aria-label': 'Topics of this chapter' },
        c.groups ? c.groups.map(([g, ids]) => [h('p', null, g), row(ids)]) : row(c.topics.map((t) => t.id)),
      ),
    );
  }
  /** Mark the topic in the list and show only the instruments that belong to it. */
  private syncList(id: string): void {
    for (const b of this.panelScroll.querySelectorAll<HTMLElement>('[data-topic]')) {
      const on = b.dataset.topic === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-current', String(on));
    }
    for (const e of this.panelScroll.querySelectorAll<HTMLElement>('[data-for]'))
      e.hidden = !e.dataset.for!.split(' ').includes(id);
  }
  /** Open the explanation of a topic at one of its steps and set the scene for it. */
  openTopic(id: string, step = 0): void {
    const c = this.current,
      k = c ? c.topics.findIndex((t) => t.id === id) : -1;
    if (!c || k < 0) return;
    const T = c.topics[k],
      changed = k !== this.topic || !step;
    this.topic = k;
    this.step = Math.max(0, Math.min(step, T.steps.length - 1));
    this.syncList(id);
    this.tool.pullTo(0);
    c.onTopic(id, this.step, changed);
    const s = T.steps[this.step];
    s.do?.();
    if (s.pose && !this.touring) this.stage.rig.flyTo(s.pose, s.time ?? 1.4);
    this.renderStory();
    this.layout();
  }
  /** One step on or back, across the borders of topics and, at the end, into the next chapter. */
  moveStep(d: number): void {
    const c = this.current;
    if (!c?.topics.length) return;
    const n = c.topics[this.topic].steps.length;
    if (this.step + d < n && this.step + d >= 0) this.openTopic(c.topics[this.topic].id, this.step + d);
    else if (d > 0 && this.topic + 1 < c.topics.length) this.openTopic(c.topics[this.topic + 1].id);
    else if (d < 0 && this.topic > 0) {
      const t = c.topics[this.topic - 1];
      this.openTopic(t.id, t.steps.length - 1);
    } else if (d > 0) this.next(1);
  }
  private chapterHeading(c: Chapter, title = c.title): HTMLElement {
    const number = this.chapters.indexOf(c) + 1;
    const label = title === c.title ? `Chapter ${number}` : `Chapter ${number} · ${c.title}`;
    return h('h1', null, h('span', { class: 'chapter-label' }, label), h('span', { html: rich(title) }));
  }

  private renderLesson(c: Chapter): void {
    const T = c.topics[this.topic],
      S = T.steps[this.step],
      n = T.steps.length,
      lv = this.level.value,
      box = (t: string, cls = '') =>
        t
          .split(/(\$\$[^$]+\$\$)/)
          .flatMap((p) => (p.startsWith('$$') ? [p] : p.split(/\n\s*\n/)))
          .filter((p) => p.trim())
          .map((p) =>
            p.startsWith('$$')
              ? h('div', { class: `eq ${cls}`, html: rich(p) })
              : h('p', { class: cls, html: rich(p.trim().replace(/\n/g, ' ')) }),
          );
    this.story.className = 'story lesson';
    clear(this.storyEl).append(
      h('h2', { html: rich(S.title) }),
      ...box(S.say),
      ...(lv > 1 && S.more ? box(S.more, 'more') : []),
      ...(lv > 2 && S.deep ? box(S.deep, 'more') : []),
    );
    const last = this.step === n - 1,
      nt = c.topics[this.topic + 1],
      nc = this.chapters[this.chapters.indexOf(c) + 1],
      first = !this.topic && !this.step,
      then = !last ? T.steps[this.step + 1].title : nt ? nt.title : nc ? nc.title : '';
    append(clear(this.story), [
      this.chapterHeading(c, T.title),
      this.storyEl,
      h(
        'div',
        { class: 'nav' },
        h(
          'button',
          {
            class: 'btn quiet',
            type: 'button',
            disabled: first,
            'aria-label': 'One step back',
            onclick: () => this.moveStep(-1),
          },
          'Back',
        ),
        n > 1
          ? h(
              'div',
              { class: 'dots', role: 'group', 'aria-label': `Step ${this.step + 1} of ${n}` },
              T.steps.map((q, i) =>
                h('button', {
                  type: 'button',
                  class: i === this.step ? 'on' : '',
                  title: q.title.replace(/\$[^$]*\$/g, ''),
                  'aria-label': `Step ${i + 1}: ${q.title.replace(/\$[^$]*\$/g, '')}`,
                  'aria-current': i === this.step ? 'step' : null,
                  onclick: () => this.openTopic(T.id, i),
                }),
              ),
            )
          : null,
        then
          ? h(
              'button',
              { class: 'btn main', type: 'button', onclick: () => this.moveStep(1) },
              last ? (nt ? 'Next topic' : 'Next chapter') : 'Next',
            )
          : null,
      ),
      then ? h('p', { class: 'then', html: rich(then) }) : null,
    ]);
    this.storyEl.scrollTop = 0;
    if (this.inline) this.panelScroll.scrollTop = 0;
  }
  private renderStory(): void {
    const c = this.current;
    if (!c) return;
    if (c.topics.length) {
      this.renderLesson(c);
      return;
    }
    this.story.classList.remove('lesson');
    const lv = this.level.value,
      i = this.chapters.indexOf(c),
      nx = this.chapters[i + 1],
      ps = c.story[lv]
        .trim()
        .split(/\n\s*\n/)
        .map((p) => p.trim());
    clear(this.storyEl);
    const box = (p: string) =>
      p.startsWith('$$') ? h('div', { class: 'eq', html: rich(p) }) : h('p', { html: rich(p.replace(/\n/g, ' ')) });
    const fold = c.compact && ps.length > 1;
    this.storyEl.append(box(ps[0]), h('div', { class: 'rest' }, ps.slice(1).map(box)));
    this.story.classList.toggle('compact', fold);
    this.story.classList.remove('wide');
    const more = h(
      'button',
      {
        class: 'btn',
        type: 'button',
        'aria-expanded': 'false',
        onclick: () => {
          const on = this.story.classList.toggle('wide');
          more.textContent = on ? 'Show less' : 'Read on';
          more.setAttribute('aria-expanded', String(on));
        },
      },
      'Read on',
    );
    clear(this.story).append(
      this.chapterHeading(c),
      this.storyEl,
      h(
        'div',
        { class: 'foot' },
        fold ? more : null,
        c.tour.length
          ? h('button', { class: 'btn', type: 'button', onclick: () => this.startTour(c) }, 'Guide me')
          : null,
        nx
          ? h(
              'button',
              { class: 'btn quiet', type: 'button', onclick: () => void this.goto(nx.id) },
              `Next: ${nx.short}`,
            )
          : null,
      ),
    );
    this.storyEl.scrollTop = 0;
  }
  private lastBadge = '';
  setBadge(b: { kind: keyof typeof KIND; text: string }): void {
    const key = b.kind + b.text;
    if (key === this.lastBadge) return;
    this.lastBadge = key;
    this.badgeEl.innerHTML = `${KIND[b.kind]}<span>${rich(b.text)}</span>`;
    this.badgeEl.style.visibility = b.text ? '' : 'hidden';
  }
  syncTransport(): void {
    const t = this.current?.transport;
    this.transEl.style.display = t ? '' : 'none';
    if (!t) return;
    this.bStep.style.display = t.step ? '' : 'none';
    this.bBack.style.display = t.back ? '' : 'none';
    if (t.stepTitle) {
      this.bStep.title = t.stepTitle;
      this.bStep.setAttribute('aria-label', t.stepTitle);
    }
    if (t.backTitle) {
      this.bBack.title = t.backTitle;
      this.bBack.setAttribute('aria-label', t.backTitle);
    }
    this.rateBox.style.display = t.rate ? '' : 'none';
    this.clock.style.display = t.clock ? '' : 'none';
    this.lastPlay = !t.playing();
    this.syncRate();
    this.fitBadge();
  }
  syncRate(): void {
    const r = this.current?.transport?.rate;
    if (!r) return;
    const p = Math.log(r.get() / r.min) / Math.log(r.max / r.min);
    this.rate.value = String(Math.round(p * 1000));
    this.rate.style.setProperty('--p', `${p * 100}%`);
    this.rateL.textContent = r.label(r.get());
  }
  private frame(dt: number, t: number): void {
    const c = this.current;
    if (!c || this.busy) {
      return;
    }
    c.frame(dt, t);
    this.tool.frame(dt);
    const tr = c.transport;
    if (tr) {
      const p = tr.playing();
      if (p !== this.lastPlay) {
        this.lastPlay = p;
        this.bPlay.innerHTML = p ? ICON.pause : ICON.play;
        const n = p ? 'Pause' : 'Play';
        this.bPlay.title = n;
        this.bPlay.setAttribute('aria-label', n);
      }
      const k = tr.clock?.() ?? '';
      if (k !== this.lastClock) {
        this.lastClock = k;
        this.clock.textContent = k;
      }
    }
  }
  /** Extra interface elements owned by a chapter; removed when it ends. */
  addExtra<T extends HTMLElement>(e: T): T {
    e.classList.add('extra');
    this.root.append(e);
    return e;
  }

  // ---- tours and presentation ---------------------------------------------------------------------
  /** Camera distances are written for a wide screen; an upright phone needs more. */
  far(d: number): number {
    return this.stage.upright ? d * 1.5 : d;
  }
  startTour(only?: Chapter): void {
    const steps: { ch: Chapter; s: TourStep }[] = [];
    for (const ch of only ? [only] : this.chapters) for (const s of ch.tour) steps.push({ ch, s });
    if (!steps.length) return;
    let i = 0;
    if (!only && this.current) {
      const k = steps.findIndex((q) => q.ch === this.current);
      i = Math.max(0, k);
    }
    this.touring = { steps, i };
    this.root.classList.add('touring');
    this.tool.open(false);
    this.close();
    this.layout();
    void this.showStep();
  }
  private async showStep(): Promise<void> {
    const t = this.touring;
    if (!t) return;
    const { ch, s } = t.steps[t.i];
    if (this.current !== ch) await this.goto(ch.id);
    s.do?.();
    if (s.pose)
      this.stage.rig.flyTo(
        s.pose.dist ? { ...s.pose, dist: ch.immersed ? s.pose.dist : this.far(s.pose.dist) } : s.pose,
        s.time ?? 2.2,
      );
    clear(this.capEl).append(
      h('p', { html: rich(s.say) }),
      h('span', { class: 'n' }, `${ch.title}, step ${t.i + 1} of ${t.steps.length}`),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn quiet', type: 'button', onclick: () => this.endTour() }, 'End'),
        h('button', { class: 'btn', type: 'button', disabled: t.i === 0, onclick: () => this.moveTour(-1) }, 'Back'),
        h(
          'button',
          { class: 'btn main', type: 'button', onclick: () => this.moveTour(1) },
          t.i === t.steps.length - 1 ? 'Finish' : 'Next',
        ),
      ),
    );
    this.layout();
  }
  moveTour(d: number): void {
    const t = this.touring;
    if (!t || this.busy) return;
    if (t.i + d >= t.steps.length) {
      this.endTour();
      return;
    }
    t.i = Math.max(0, t.i + d);
    void this.showStep();
  }
  endTour(): void {
    this.touring = null;
    this.root.classList.remove('touring');
    if (this.root.classList.contains('present')) this.present(false);
    this.layout();
  }
  present(on: boolean): void {
    this.root.classList.toggle('present', on);
    if (on) {
      this.root.requestFullscreen?.().catch(() => undefined);
      if (!this.touring) this.startTour();
    } else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    this.layout();
  }

  // ---- sheets, keys, export -----------------------------------------------------------------------
  open(id: string): void {
    this.close();
    if (id === 'export') this.fillExport();
    const s = this.sheets[id];
    s.classList.add('open');
    s.scrollTop = 0;
    (s.querySelector('.x') as HTMLElement).focus({ preventScroll: true });
  }
  close(): void {
    for (const s of Object.values(this.sheets)) s.classList.remove('open');
  }
  private key(e: KeyboardEvent): void {
    const el = e.target as HTMLElement;
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      el.matches?.('input:not([type=range]):not([type=checkbox]):not([type=radio]), select, textarea')
    )
      return;
    const k = e.key;
    if (k === 'Escape') {
      if (Object.values(this.sheets).some((s) => s.classList.contains('open'))) this.close();
      else if (this.root.classList.contains('bare')) {
        this.root.classList.remove('bare');
        this.layout();
      } else if (this.tool.flying) this.tool.fly(false);
      else if (this.tool.isOpen) this.tool.open(false);
      else if (this.touring) this.endTour();
      return;
    }
    if (this.tool.flying && 'wasdqeWASDQE'.includes(k)) return;
    if (this.root.classList.contains('opening')) return;
    const inRange = el.matches?.('input');
    if (k === ' ' && !el.matches?.('button, a, g, input')) {
      e.preventDefault();
      this.current?.transport?.toggle();
    } else if ((k === 'ArrowRight' || k === 'PageDown') && !inRange) {
      if (this.touring) this.moveTour(1);
      else if (k === 'ArrowRight' && this.current?.topics.length) this.moveStep(1);
      else this.next(1);
    } else if ((k === 'ArrowLeft' || k === 'PageUp') && !inRange) {
      if (this.touring) this.moveTour(-1);
      else if (k === 'ArrowLeft' && this.current?.topics.length) this.moveStep(-1);
      else this.next(-1);
    } else if (k === '1' || k === '2') this.level.value = k === '1' ? 1 : 3;
    else if (k === 'f' || k === 'F') this.present(!this.root.classList.contains('present'));
    else if (k === 'h' || k === 'H') {
      this.root.classList.toggle('bare');
      this.layout();
    } else if (k === 'r' || k === 'R') this.current?.reset();
    else if (k === 'v' || k === 'V') this.tool.open(!this.tool.isOpen);
    else if (k === 'g' || k === 'G') this.tool.fly(!this.tool.flying);
    else if (k === 's' || k === 'S') this.open('export');
  }
  next(d: number): void {
    const i = this.chapters.indexOf(this.current!);
    const c = this.chapters[i + d];
    if (c) void this.goto(c.id);
  }

  /** Hand a file to the reader. Inside claude.ai the host saves it after a confirmation; on any other site it is an ordinary download. */
  private async save(name: string, data: Blob, status: HTMLElement): Promise<void> {
    const c = (
      window as {
        claude?: {
          use?: (n: string) => Promise<{ save: (r: { filename: string; data: Blob }) => Promise<unknown> } | null>;
        };
      }
    ).claude;
    if (c?.use) {
      const d = await Promise.race([
        c.use('downloads').catch(() => null),
        new Promise<null>((q) => setTimeout(() => q(null), 4000)),
      ]);
      if (d) {
        try {
          await d.save({ filename: name, data });
          status.textContent = `${name} saved.`;
        } catch (e) {
          const k = (e as { code?: string }).code;
          status.textContent =
            k === 'declined'
              ? 'Not saved.'
              : 'This view cannot save files. Press and hold the picture, or copy the data.';
        }
        return;
      }
    }
    this.saveLocal(name, data);
  }
  private saveLocal(name: string, data: Blob): void {
    const a = h('a', { href: URL.createObjectURL(data), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  private fillExport(): void {
    const box = this.sheets.export.querySelector('.exp')!;
    clear(box);
    const ch = this.current;
    if (!ch) return;
    const pic = picture(
        this.stage,
        ch.title,
        ch.badge.text.replace(/\*\*|\$/g, ''),
        this.root.querySelector('.bigeq'),
      ),
      img = h('img', {
        alt: `Picture of ${ch.title}`,
        style: 'max-width:min(100%,760px);display:block;border:1px solid var(--line);margin:0 0 12px',
      });
    img.src = pic.toDataURL('image/png');
    const status = h(
      'p',
      { class: 'hint', role: 'status' },
      'If your browser blocks the download, press and hold the picture to save it.',
    );
    const tabs = ch.tables(),
      meta = {
        chapter: ch.title,
        saved: new Date().toISOString(),
        particle: ch.badge.text.replace(/\*\*|\$/g, ''),
        ...ch.parameters(),
      };
    const csv = (t: (typeof tabs)[0]) =>
      `# The Molecular Universe\n${Object.entries(meta)
        .map(([k, v]) => `# ${k}: ${v}`)
        .join(
          '\n',
        )}\n# plot: ${t.name}\n${t.columns.map((q) => `"${q.replace(/"/g, "'")}"`).join(',')}\n${t.rows.map((r) => r.join(',')).join('\n')}\n`;
    const slug = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    box.append(
      img,
      h(
        'div',
        { class: 'buttons' },
        h(
          'button',
          {
            class: 'btn main',
            type: 'button',
            onclick: () =>
              pic.toBlob((b) => {
                if (b) void this.save(`${slug(ch.title)}.png`, b, status);
              }),
          },
          'Save the picture',
        ),
      ),
      status,
      h('h3', null, 'Data in the plots'),
      tabs.length
        ? h('p', null, 'Each file carries the parameters of the run and the source of every curve.')
        : h('p', null, 'This view has no plotted data yet.'),
      h(
        'div',
        { class: 'buttons' },
        tabs.map((t) => [
          h(
            'button',
            {
              class: 'btn',
              type: 'button',
              onclick: () => void this.save(`${slug(t.name)}.csv`, new Blob([csv(t)], { type: 'text/csv' }), status),
            },
            `Save “${t.name}”`,
          ),
          h(
            'button',
            {
              class: 'btn quiet',
              type: 'button',
              onclick: async () => {
                try {
                  await navigator.clipboard.writeText(csv(t));
                  status.textContent = `“${t.name}” copied to the clipboard.`;
                } catch {
                  status.textContent = 'The browser did not allow copying.';
                }
              },
            },
            'Copy',
          ),
        ]),
      ),
    );
  }
}
