import * as THREE from 'three';
import { Chapter, type Level, type Region, type TourStep } from '../app/chapter';
import { SHARED } from '../engine/cloud';
import { choice, group, para } from '../ui/controls';
import { clear, fmt, h } from '../ui/dom';
import { METHOD, type Problem } from './fluids/problem';
import { PlaneProblem } from './fluids/plane';
import { ShockProblem } from './fluids/shock';
import { CavityProblem } from './fluids/cavity';
import { CreepProblem, ExpansionProblem, VaneProblem } from './fluids/open';

type Id = 'couette' | 'fourier' | 'shock' | 'cavity' | 'vacuum' | 'creep' | 'vane';
/** Chapter 10: the same flows described by molecules, simulators, distributions, fields and networks. */
export class FluidsChapter extends Chapter {
  readonly id = 'molecules-to-fluids';
  readonly title = 'From molecules to fluid mechanics';
  readonly short = 'Flows';
  readonly blurb =
    'Seven classic flows, each described by several methods at once, with the origin of every curve stated.';
  readonly story: Record<Level, string> = {
    1: `The same flow can be told as a story of molecules, of representatives, of distributions or of smooth fields. When all of them are right, they agree.

Choose a flow and see which descriptions agree, which one fails, and where the numbers come from.`,
    2: `**Molecular dynamics** follows molecules. **DSMC** follows simulators. The **Boltzmann equation** follows the distribution function, **Navier–Stokes** a few of its moments. A **neural network** can learn any of them.

The table on the right names for each method whether it runs live in your browser, was computed beforehand, was published, or is an exact formula. Where a method was not run, the table says so.`,
    3: `Every step down this ladder trades generality for cost. From Newton to Boltzmann: molecular chaos and binary collisions. From Boltzmann to Navier–Stokes: a small Knudsen number (Chapman–Enskog, first order). From either to a network: the range of the training data.

Published reference data come from the open Boltzmann-SI benchmark. They are shown without change and are marked as published.`,
  };
  readonly compact = true;
  private pid: Id = 'couette';
  private p!: Problem;
  private all: Partial<Record<Id, Problem>> = {};
  private root!: THREE.Group;
  private body!: HTMLElement;
  private tab!: HTMLElement;
  private playing = true;
  private tUI = 0;
  private ctl!: { set: (v: Id, s?: boolean) => void };
  private key = '';
  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    rate: {
      min: 0.2,
      max: 6,
      get: () => this.p?.rate ?? 1,
      set: (v: number) => {
        if (this.p) this.p.rate = v;
      },
      label: (v: number) => `${fmt(v, 2)} × normal speed`,
    },
    clock: () => this.p?.clock() ?? '',
  };
  tour: TourStep[] = [
    {
      say: 'Couette flow. On the left real molecules, computed one by one. On the right DSMC. In the plot the Boltzmann equation, a kinetic model and Navier–Stokes. At this Knudsen number the last one is off.',
      do: () => this.show('couette'),
    },
    {
      say: 'The inside of a shock wave at Mach 5. The landscape below is the distribution function, and in the middle it has two ridges at once.',
      do: () => this.show('shock'),
    },
    {
      say: 'A cavity with a sliding lid. White lines follow the gas, amber lines the heat. In places heat flows from cold to warm.',
      do: () => this.show('cavity'),
    },
    {
      say: 'Gas released into empty space, between two exact limits: free flight and the wave of the Euler equations.',
      do: () => this.show('vacuum'),
    },
    {
      say: 'Two chambers joined by a slit. The hot one keeps a higher pressure, with nothing moving and no pump at work.',
      do: () => this.show('creep'),
    },
    {
      say: 'And the vane of the little light mill from the opening room. The force comes from molecules, not from light.',
      do: () => this.show('vane'),
    },
  ];
  private make(id: Id): Problem {
    const a = this.app,
      r = () => {
        if (this.p === this.all[id]) {
          this.table();
          this.setBadgeOf();
        }
      };
    return id === 'couette' || id === 'fourier'
      ? new PlaneProblem(a, r, id)
      : id === 'shock'
        ? new ShockProblem(a, r)
        : id === 'cavity'
          ? new CavityProblem(a, r)
          : id === 'vacuum'
            ? new ExpansionProblem(a, r)
            : id === 'creep'
              ? new CreepProblem(a, r)
              : new VaneProblem(a, r);
  }
  enter(root: THREE.Group, panel: HTMLElement): void {
    this.root = root;
    this.all = {};
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 60;
    SHARED.uFog0.value = 30;
    const c = choice<Id>({
      label: 'Flow',
      wrap: true,
      options: [
        { id: 'couette', label: 'Couette' },
        { id: 'fourier', label: 'Heat' },
        { id: 'shock', label: 'Shock wave' },
        { id: 'cavity', label: 'Cavity' },
        { id: 'vacuum', label: 'Into vacuum' },
        { id: 'creep', label: 'Transpiration' },
        { id: 'vane', label: 'Radiometer' },
      ],
      value: this.pid,
      on: (v) => this.show(v),
    });
    this.ctl = c;
    this.body = h('div');
    panel.append(group(null, c.el), this.body);
    this.show(this.pid);
  }
  exit(): void {
    this.p?.stop();
    this.all = {};
    (this as unknown as { p?: Problem }).p = undefined;
  }
  reset(): void {
    this.p.reset();
    this.playing = true;
    this.table();
    this.setBadgeOf();
  }
  onLevel(): void {
    if (this.body && this.p) this.build();
  }
  private setBadgeOf(): void {
    this.badge = this.p.badge();
    this.app.setBadge(this.badge);
  }
  show(id: Id): void {
    if (this.p) {
      this.p.stop();
      this.p.clearTags();
      for (const q of this.plots) q.dispose();
    }
    this.pid = id;
    this.ctl.set(id, true);
    this.p = this.all[id] ??= this.make(id);
    this.p.root = this.root;
    const w = this.app.world;
    w.over.clear();
    w.over.commit();
    this.p.start();
    const nar = this.app.stage.width < this.app.stage.height,
      ps = this.p.pose(nar);
    if (!nar) ps.target = [ps.target![0], ps.target![1] + 0.55, ps.target![2]];
    this.app.stage.rig.flyTo(ps, 1.4);
    this.playing = true;
    this.build();
    this.app.syncTransport();
  }
  private build(): void {
    for (const q of this.plots) q.dispose();
    clear(this.body);
    this.tab = h('div', { class: 'meth' });
    this.body.append(
      group(this.p.name, ...this.p.text[this.app.level.value].split(/\n\s*\n/).map((t) => para(t))),
      ...this.p.panel(),
      group('Where the numbers come from', this.tab),
    );
    this.plots = this.p.plots;
    this.key = '';
    this.table();
    this.setBadgeOf();
  }
  private table(): void {
    if (!this.tab) return;
    const R = this.p.rows(),
      k = JSON.stringify(R);
    if (k === this.key) return;
    this.key = k;
    const q = (this.p as { quantity?: () => string }).quantity?.();
    clear(this.tab).append(
      ...(q && R.some((r) => r.value) ? [h('p', { class: 'hint', html: q })] : []),
      ...R.map((r) =>
        h(
          'div',
          { class: `mrow${r.how ? '' : ' off'}` },
          h('i', { class: METHOD[r.m].dash ? 'ln da' : 'ln', style: `--c:${METHOD[r.m].color}` }),
          h('span', { class: 'mn' }, METHOD[r.m].name),
          h('span', { class: 'mv' }, r.value ?? ''),
          h(
            'span',
            { class: 'mh' },
            r.how ? `${r.how[0].toUpperCase()}${r.how.slice(1)}. ${r.note}` : `Not available. ${r.note}`,
          ),
        ),
      ),
    );
  }
  frame(dt: number): void {
    if (!this.p) return;
    this.p.frame(dt, this.playing);
    this.tUI += dt;
    if (this.tUI > 0.3) {
      this.tUI = 0;
      this.p.ui();
      this.table();
    }
  }
  region(): Region | null {
    return this.p?.region() ?? null;
  }
  parameters() {
    return this.p.parameters();
  }
}
