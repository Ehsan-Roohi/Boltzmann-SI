import { CollisionView } from './collisionView';
import { BoardCamera } from './boardCamera';
import * as THREE from 'three';
import { Chapter, type Region, type Topic, type TourStep } from '../app/chapter';
import { GasBox } from '../app/gasbox';
import { SPEED, speciesRGB, C } from '../engine/colors';
import {
  button,
  buttons,
  choice,
  colorbar,
  group,
  only,
  readout,
  slider,
  toggle,
  type Readout,
} from '../ui/controls';
import { Plot } from '../ui/plot';
import { fmt, h, int, clear } from '../ui/dom';
import { KB, ATM } from '../physics/constants';
import type { CollisionRecord, EdmdState } from '../physics/edmd';
import type { LabelHandle } from '../engine/stage';
import { SHARED } from '../engine/cloud';

const INK = [0.93, 0.96, 0.98];
type View = 'orbit' | 'chase' | 'first';

/** Chapter 2: one molecule of real air, followed from collision to collision. */
export class FollowChapter extends Chapter {
  readonly id = 'follow-a-molecule';
  readonly immersed = true;
  readonly title = 'Follow a single molecule';
  readonly short = 'One molecule';
  readonly blurb =
    'Ride with one molecule of air. Straight flights, sudden collisions, and the averages that come out of them.';
  readonly story = { 1: '', 2: '', 3: '' };
  topics: Topic[] = [
    {
      id: 'flight',
      name: 'Flight and collision',
      title: 'Follow a single molecule',
      steps: [
        {
          title: 'Follow a single molecule',
          say: 'The ring marks the molecule we are following. We start with a nitrogen molecule in air.\n\nThe camera moves with the selected molecule. That is why it stays in the centre of the picture while the other molecules move relative to it.\n\nThe arrow shows its instantaneous velocity. The line behind it traces the path it has travelled. Colours indicate speed: [[#45bfe6|slow]], [[#f4f1e8|average]] and [[#ffb23e|fast]].\n\nChoose nitrogen, oxygen or argon in the panel, or select a molecule in the scene. The air mixture stays the same.',
          more: 'This simulation uses **event-driven molecular dynamics (EDMD)** to track a mixture of hard spheres.\n\nBetween collisions, each molecule moves in a straight line at constant velocity. The computer predicts the time of the next collision and updates the velocities of both molecules using conservation of momentum and kinetic energy.\n\nOnce the initial positions and velocities are set, the motion is **deterministic**. Classical mechanics determines the paths, which molecules collide and when. No random choices are made in those steps.',
          do: () => this.ask('orbit', 25),
          pose: { yaw: 0.7, pitch: 0.32, dist: 13 },
        },
        {
          title: 'Straight on, until it hits another one',
          say: 'The camera stays still so you can see both molecules before and after the collision. Follow [[#ffcf60|A, the gold molecule]], and [[#53e5ed|B, its collision partner]]. Between collisions there is no force. Both molecules therefore move in straight lines at constant velocity until they touch.\n\nThe arrows show velocity. Dashed lines trace the approach and solid lines show the outgoing paths. At contact, the white dot marks where the surfaces meet.\n\nSelect **Before**, **At contact** or **After** to examine each stage. **Replay** repeats this collision. **Next collision** follows A to its next encounter.',
          more: 'In event-driven molecular dynamics (EDMD), the computer predicts when the two surfaces will touch. At contact, the impulse acts along the line joining the centres. The pair’s total momentum and kinetic energy are conserved.',
          advancedNote: {
            title: 'Collision Time Prediction in EDMD',
            text: 'Let $i$ and $j$ be the two molecules. Their relative position and velocity are$$\\mathbf r_{ij}=\\mathbf r_i-\\mathbf r_j$$$$\\mathbf v_{ij}=\\mathbf v_i-\\mathbf v_j$$For diameters $d_i$ and $d_j$, the centres are $d_{ij}=(d_i+d_j)/2$ apart at contact. The time remaining until contact, $t_c$, satisfies$$|\\mathbf r_{ij}+\\mathbf v_{ij}t_c|=d_{ij}$$Squaring both sides gives$$at_c^2+2bt_c+c=0$$where$$a=\\mathbf v_{ij}\\cdot\\mathbf v_{ij}$$$$b=\\mathbf r_{ij}\\cdot\\mathbf v_{ij}$$$$c=\\mathbf r_{ij}\\cdot\\mathbf r_{ij}-d_{ij}^2$$For initially separated spheres, $b<0$ means they are approaching. If $b^2-ac>0$, the smaller root gives the time to impact:$$\\boxed{t_c=\\frac{-b-\\sqrt{b^2-ac}}{a}}$$If either molecule collides with another one first, the computer recalculates the prediction.',
          },
          do: () => {
            this.ask('orbit', 25);
            this.next();
          },
          pose: { yaw: 0.7, pitch: 0.25, dist: 7.5 },
        },
        {
          title: 'The path is a zigzag',
          say: 'From far away you can see many flights in a row. The small cloud in the middle is the box of molecules. Each collision can change the direction of motion.\n\nIn one second, a nitrogen molecule in air travels nearly **500 metres** along its zigzag path. Yet the typical straight-line distance from its starting point is only about **one centimetre**. Individual molecules can end up closer or farther away.',
          advancedNote: {
            title: 'The Einstein relation for diffusion · Why 6?',
            text: 'The **mean squared displacement (MSD)** is the average squared distance from each molecule’s starting point. In still, isotropic gas, after many collisions and before walls affect the motion, the Einstein relation gives$$\\mathrm{MSD}=\\langle|\\Delta\\mathbf r|^2\\rangle=6Dt$$Here $t$ is elapsed time and $D$ is the diffusion coefficient in $\\mathrm{m^2/s}$. Each of the three directions contributes $2Dt$, so the sum is $3(2Dt)=6Dt$.\n\nThe mean path length grows in proportion to $t$, while the root mean square displacement grows as $\\sqrt t$:$$r_{\\mathrm{rms}}=\\sqrt{6Dt}$$For $D\\approx2\\times10^{-5}\\,\\mathrm{m^2/s}$ and $t=1$ s, this gives about 1.1 cm.',
          },
          do: () => this.ask('orbit', 300, 50),
          pose: { yaw: 0.7, pitch: 0.4, dist: 185 },
        },
        {
          title: 'On board',
          say: 'Ride with the selected molecule. Most molecules pass you by. Only a sample of the surrounding molecules is shown. Press **Next collision** to skip the wait.\n\nAs the **turquoise molecule** approaches, the camera pulls back to show your **gold molecule** too. The countdown shows the time to contact. A white flash marks the contact point during a one-second pause. Watch the molecules separate before you ride along in the new direction.',
          do: () => {
            this.ask('first', 100);
            this.next();
          },
        },
      ],
    },
    {
      id: 'averages',
      name: 'Averages',
      title: 'From one molecule to a law',
      steps: [
        {
          title: 'How far, how often?',
          say: 'The instruments add up what your molecule has done so far: how long its flights were and how often it collided. After ten collisions the averages still jump about. After a few hundred collisions, the averages tend towards the predictions for the selected species. For nitrogen in air at 20 °C and 1 atm, these are about **66 nanometres** and **seven collisions per nanosecond**.',
          more: '$$\\lambda=\\frac{1}{\\sqrt2\\,\\pi d^2 n},\\qquad \\nu=\\frac{\\bar c}{\\lambda}$$ $\\lambda$ is the mean free path, $\\nu$ the collision frequency. The formula holds for one gas of hard spheres.',
          deep: 'For species $p$ of a mixture, $\\nu_p=\\sum_q n_q\\,\\pi d_{pq}^2\\sqrt{8kT/\\pi m_{pq}}$ and $\\lambda_p=\\bar c_p/\\nu_p$.',
          advancedNote: {
            title: 'What is the Enskog correction?',
            text: 'Hard spheres cannot overlap. This excluded volume makes it more likely to find another molecule just at contact than the dilute-gas formula assumes. The **Enskog correction** accounts for the resulting increase in collision frequency.\n\nFor identical hard spheres, the contact factor $\\chi$ multiplies the dilute-gas rate:$$\\nu_E=\\chi\\nu_B$$The Carnahan–Starling approximation uses the fraction $\\phi$ of space occupied by the spheres:$$\\chi=\\frac{1-\\phi/2}{(1-\\phi)^3}$$At 20 °C and 1 atm, $\\phi\\approx0.00066$. Treating the air molecules as equal spheres gives$$(\\chi-1)\\times100\\%\\approx0.165\\%$$That is **less than 0.2%**. A mixture calculation uses a separate contact factor for each species pair. The simulation already tracks contact between finite spheres, so no extra multiplier is applied to the recorded collisions.',
            relatedNote: { id: 'air', topic: 'empty', step: 1, label: 'Chapter 1 · Excluded volume' },
          },
          do: () => this.ask('orbit', 700, 80),
          pose: { yaw: 0.7, pitch: 0.35, dist: 120 },
        },
        {
          title: 'Distribution of Free Path Lengths',
          say: 'A free path is the distance a molecule travels between two successive collisions. The bars show free paths for **all molecules** in the box. Short flights are the most common. The exponential model predicts that about **one flight in twenty** lasts more than three times the mean distance.',
          more: 'The curve uses the mean free path $\\lambda$ of the whole sample. For a flight of length $\\ell$, the exponential probability density is$$p(\\ell)=\\frac{1}{\\lambda}e^{-\\ell/\\lambda}$$',
          deep: 'For hard spheres, the collision rate depends on molecular speed. Combining flights at different speeds and across species gives a distribution that is only approximately exponential.',
          advancedNote: [
            {
              title: 'Memoryless Property',
              text: 'In the exponential model, a molecule that has already flown $x$ without a collision has the same chance of flying another $y$ as one just starting out. For a random free path $L$,$$P(L>x+y\\mid L>x)=P(L>y)$$This follows from the probability of travelling farther than $\\ell$ without a collision,$$P(L>\\ell)=e^{-\\ell/\\lambda}$$The memoryless property holds exactly for the model and only approximately for the simulated gas.',
            },
            {
              title: 'Why one in twenty?',
              text: 'Set the distance to three mean free paths, $\\ell=3\\lambda$. The exponential model gives$$P(L>3\\lambda)=e^{-3}\\approx0.0498$$So about 5% of flights exceed this distance. The measured fraction can vary from sample to sample.',
            },
          ],
          do: () => this.ask('orbit', 700, 80),
          pose: { yaw: 0.9, pitch: 0.35, dist: 120 },
        },
        {
          title: 'See a collision again',
          say: 'The table lists the last collisions of your molecule: when, with whom, by how much it was turned, and how fast it was afterwards. Press **Replay** in one of the rows. The computation is exact and repeats to the last digit.',
          do: () => {
            this.ask('orbit', 25);
            this.replayIndex(this.hist.length - 1);
          },
          pose: { yaw: 0.7, pitch: 0.25, dist: 7.5 },
        },
      ],
    },
  ];
  private gas!: GasBox;
  private k = 0;
  private board!: BoardCamera;
  private view: View = 'orbit';
  private pair!: CollisionView;
  private get examining() {
    return !!this.pair && !this.pair.el.hidden;
  }
  private playing = true;
  private rate = 25;
  private slowNear = true;
  private mag = 2;
  private species = false;
  private hist: CollisionRecord[] = [];
  private trail: { x: number; y: number; z: number; t: number; v: number }[] = [];
  private snaps: EdmdState[] = [];
  private lastSnap = 0;
  private ff = false;
  private replay: { stop: number; back: EdmdState; hist: CollisionRecord[]; trail: FollowChapter['trail'] } | null =
    null;
  private hold = 0;
  /** run ahead until the path has this many flights */
  private rush = 0;
  private R: Record<string, Readout> = {};
  private listEl!: HTMLElement;
  private plot!: Plot;
  private paths: number[] = [];
  private allBins = new Float64Array(40);
  private allN = 0;
  private allSum = 0;
  private last!: Float64Array;
  private spd!: Float64Array;
  private dirS = new THREE.Vector3(1, 0, 0);
  private ring: LabelHandle | null = null;
  private lab: LabelHandle | null = null;
  private labN: LabelHandle | null = null;
  private labV: LabelHandle | null = null;
  private labP: LabelHandle | null = null;
  private tUI = 0;
  private nPath = 0;
  private nHits = 0;
  private sumPath = 0;
  private startT = 0;
  private gasCtl?: ReturnType<typeof choice<string>>;
  private viewCtl!: ReturnType<typeof choice<View>>;
  private o = [0, 0, 0];
  private show = { trail: true, vector: true, others: true };

  transport = {
    playing: () => (this.examining ? this.pair.running : this.playing),
    toggle: () => {
      if (this.examining) return this.pair.toggle();
      this.playing = !this.playing;
      this.hold = 0;
    },
    step: () => this.next(),
    stepTitle: 'Go to the next collision',
    back: () => (this.examining ? this.pair.replay() : this.replayIndex(this.hist.length - 1)),
    backTitle: 'Replay the last collision',
    rate: {
      min: 0.2,
      max: 3000,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
      },
      label: (v: number) => `1 s shows ${fmt(v, 2)} ps`,
    },
    clock: () => (this.gas ? `${fmt(this.gas.md.time, this.gas.md.time < 100 ? 3 : 4)} ps` : ''),
  };
  tour: TourStep[] = [
    {
      say: 'This sphere in the middle is one nitrogen molecule of ordinary air. Everything around it is drawn in proportion, apart from the size of the spheres, which is doubled so that you can see them.',
      do: () => this.app.openTopic('flight', 0),
      pose: { yaw: 0.7, pitch: 0.35, dist: 15 },
    },
    {
      say: 'It flies straight until it touches another molecule. Watch the marked partner arrive. Both change direction, and together they keep the same momentum and energy.',
      do: () => this.app.openTopic('flight', 1),
      pose: { dist: 7, pitch: 0.25 },
    },
    {
      say: 'From further away its path is a zigzag. The segments average about 66 nanometres. After a flight of nearly 500 metres in one second the molecule is about a centimetre away from its starting point.',
      do: () => this.app.openTopic('flight', 2),
      pose: { dist: 185, pitch: 0.4 },
    },
    {
      say: 'This is the same flight as the molecule would see it. What looked crowded from outside is mostly empty.',
      do: () => this.app.openTopic('flight', 3),
    },
  ];
  /** Camera and speed for a step of the explanation. */
  private ask(v: View, rate: number, flights = 0): void {
    if (this.replay) this.endReplay();
    this.ff = false;
    this.hold = 0;
    this.rush = flights;
    this.playing = true;
    this.rate = rate;
    this.app.syncRate();
    this.setView(v);
  }

  enter(root: THREE.Group, panel: HTMLElement): void {
    this.board = new BoardCamera(this.app);
    const N = this.app.stage.quality.molecules;
    this.gas = GasBox.air(293.15, ATM, N, 11);
    this.k = this.pickSpecies(0);
    this.warm();
    const r = this.app.stage.rig;
    r.min = 1.2;
    r.max = 260;
    r.set({ target: [0, 0, 0], yaw: 0.7, pitch: 0.3, dist: 16 });
    r.pan = false;
    r.onTap = (x, y) => this.tap(x, y);
    SHARED.uFog0.value = 9;
    this.view = 'orbit';
    this.viewCtl = choice<View>({
      label: 'Camera',
      options: [
        { id: 'orbit', label: 'Around it' },
        { id: 'chase', label: 'Behind it' },
        { id: 'first', label: 'On board' },
      ],
      value: 'orbit',
      on: (v) => this.setView(v),
    });
    const R = (this.R = {
      sp: readout('Molecule'),
      v: readout('Speed', 'm/s', { sym: 'c' }),
      e: readout('Kinetic energy', '', { sym: '\\tfrac12mc^2' }),
      s: readout('Flown since the last collision', 'nm'),
      nx: readout('Next collision'),
      n: readout('Collisions so far'),
      lam: readout('Mean free path, so far', 'nm', { sym: '\\lambda' }),
      nu: readout('Collisions per nanosecond, so far', '', { sym: '\\nu' }),
      meanSpeed: readout('Mean speed', 'm/s'),
      meanPath: readout('Mean free path', 'nm'),
      frequency: readout('Collision frequency', 'ns⁻¹'),
    });
    this.plot = new Plot({
      title: 'Free paths of all molecules in the box',
      x: { label: 'Free path (nm)', min: 0, max: 300 },
      y: { label: 'Probability per nm', min: 0 },
      height: 156,
    });
    this.plots.push(this.plot);
    this.listEl = h('div');
    const layer = (label: string, value: boolean, on: (v: boolean) => void) => toggle({ label, value, on }).el;
    this.pair = new CollisionView(this.app, () => this.next());
    this.gasCtl = choice<string>({
      label: 'Select molecule species',
      value: '0',
      wrap: true,
      options: ['Nitrogen (N₂)', 'Oxygen (O₂)', 'Argon (Ar)'].map((label, i) => ({ label, id: String(i) })),
      on: (id) => this.follow(this.pickSpecies(Number(id))),
    });
    this.syncSpecies();
    panel.append(
      group(null, this.gasCtl.el),
      this.pair.info,
      group('Theory in air · 20 °C, 1 atm', R.meanSpeed.el, R.meanPath.el, R.frequency.el),
      only('averages', group('Its averages', R.n.el, R.lam.el, R.nu.el)),
      only('averages', group(null, this.plot.el)),
      only('averages', group('Its last collisions', this.listEl)),
      group('Your molecule', R.sp.el, R.v.el, R.e.el, R.s.el, R.nx.el),
      group(
        null,
        buttons(
          button('Next collision', () => this.next(), 'main'),
          button('Another molecule', () => {
            this.follow(this.pickSpecies(this.gas.md.sp[this.k], this.k));
          }),
        ),
        this.viewCtl.el,
        layer('Slow near collisions', this.slowNear, (v) => (this.slowNear = v)),
      ),
      group(
        'Show',
        layer('Path flown', true, (v) => (this.show.trail = v)),
        layer('Velocity vector', true, (v) => (this.show.vector = v)),
        layer('Other molecules', true, (v) => (this.show.others = v)),
        layer('Colour by species', false, (v) => (this.species = v)),
        slider({
          label: 'Drawn size of the spheres',
          min: 1,
          max: 6,
          value: this.mag,
          step: 0.5,
          format: (v) => (v === 1 ? 'true size' : `${v} × true`),
          on: (v) => {
            this.mag = v;
            this.setBadge();
          },
        }).el,
        colorbar(
          SPEED.gradient(),
          [
            { p: 0, t: '0' },
            { p: 1 / 2.4, t: `${int(this.gas.cbar[0] * 1000)}` },
            { p: 1, t: `${int(this.gas.cbar[0] * 2400)} m/s` },
          ],
          'Speed',
        ),
      ),
    );
    for (const child of [R.sp.el.parentElement!, this.viewCtl.el.closest('.grp')!, panel.lastElementChild!])
      child.classList.add('pair-normal');
    this.setBadge();
    this.list();
  }
  onTopic(id: string, step: number) {
    this.pair.open(id === 'flight' && step === 1);
    this.app.root.classList.toggle('follow-intro', id === 'flight' && step === 0);
    this.setBadge();
  }
  exit(): void {
    this.board.dispose();
    this.pair.open(false);
    this.pair.el.remove();
    this.app.root.classList.remove('follow-intro');
    this.gas.md.onWatch = null;
    this.gas.md.onCollision = null;
    this.snaps = [];
    this.app.stage.rig.setMode('orbit');
  }
  private setBadge(): void {
    const L = this.gas.L[0];
    this.badge = {
      kind: 'molecule',
      text: `**Each sphere is one molecule.** Air at 20 °C and 1 atm in a periodic box ${fmt(L, 3)} nm wide${this.mag > 1 ? `; spheres drawn ${this.mag} times their true size` : ''}.`,
    };
    if (this.app.topicId === 'flight' && (this.app.step <= 1 || this.app.step === 3)) this.badge.text = '';
    this.app.setBadge(this.badge);
  }
  private pickSpecies(s: number, except = -1): number {
    const md = this.gas.md;
    const candidates: number[] = [];
    for (let i = 0; i < md.n; i++) if (md.sp[i] === s && i !== except) candidates.push(i);
    return candidates[Math.floor(Math.random() * candidates.length)] ?? this.k;
  }
  private syncSpecies() {
    const g = this.gas,
      s = g.md.sp[this.k];
    this.gasCtl?.set(String(s), true);
    this.R.meanSpeed.set(int(g.cbar[s] * 1000));
    this.R.meanPath.set(fmt(g.mfp(s)));
    this.R.frequency.set(fmt(g.rate(s) * 1000));
  }
  private follow(k: number) {
    if (this.replay) this.endReplay();
    this.k = k;
    this.begin();
    this.syncSpecies();
    this.ui();
    if (this.examining) this.next();
  }
  private begin(): void {
    this.board.clear();
    const md = this.gas.md;
    md.watch = this.k;
    this.hist = [];
    this.paths = [];
    this.trail = [];
    this.nPath = 0;
    this.nHits = 0;
    this.sumPath = 0;
    this.startT = md.time;
    this.replay = null;
    this.ff = false;
    const n = md.n;
    this.last = new Float64Array(n).fill(-1);
    this.spd = new Float64Array(n);
    for (let i = 0; i < n; i++) this.spd[i] = this.gas.speed(i);
    this.allBins.fill(0);
    this.allN = 0;
    this.allSum = 0;
    const p = md.positionOf(this.k, [0, 0, 0], true);
    this.trail.push({ x: p[0], y: p[1], z: p[2], t: md.time, v: this.gas.speed(this.k) });
    md.onWatch = (c) => {
      const q = this.trail[this.trail.length - 1],
        l = Math.hypot(c.x - q.x, c.y - q.y, c.z - q.z);
      if (this.trail.length > 1) {
        this.nPath++;
        this.sumPath += l;
      }
      this.trail.push({ x: c.x, y: c.y, z: c.z, t: c.t, v: Math.hypot(...c.a) });
      if (this.trail.length > 90) this.trail.shift();
      if (this.board.watching && c.k && c.jb) {
        this.board.capture(c, this.gas, Math.max(this.last[c.i], this.last[c.j], this.startT), this.name(c.j));
        this.ff = false;
      }
      this.nHits++;
      this.hist.push(c);
      if (this.hist.length > 200) this.hist.shift();
      this.hold = this.board.watching ? 0 : 0.5;
      this.list();
    };
    md.onCollision = (i, j, t) => {
      for (const m of [i, j]) {
        if (this.last[m] >= 0) {
          const l = this.spd[m] * (t - this.last[m]);
          this.allN++;
          this.allSum += l;
          const b = Math.floor(l / 7.5);
          if (b < 40) this.allBins[b]++;
        }
        this.last[m] = t;
        this.spd[m] = this.gas.speed(m);
      }
    };
    this.snaps = [md.snapshot()];
    this.lastSnap = md.time;
    if (this.listEl) this.list();
  }
  /** Run several collision times before counting. Otherwise the long flights would still be under way and the first averages would be too short. */
  private warm(): void {
    const N = this.gas.N,
      md = this.gas.md;
    this.begin();
    md.advance(md.time + (N > 9000 ? 420 : 640));
    const h = this.hist.slice(),
      t = this.trail.slice(),
      l = this.last,
      s = this.spd;
    this.begin();
    this.last = l;
    this.spd = s;
    this.hist = h;
    this.trail = t;
    this.nPath = Math.max(0, h.length - 1);
    this.nHits = h.length;
    this.sumPath = 0;
    for (let i = 1; i < h.length; i++)
      this.sumPath += Math.hypot(h[i].x - h[i - 1].x, h[i].y - h[i - 1].y, h[i].z - h[i - 1].z);
    this.startT = 0;
  }
  reset(): void {
    const species = this.gas.md.sp[this.k];
    this.gas = GasBox.air(293.15, ATM, this.app.stage.quality.molecules, 1 + Math.floor(Math.random() * 1e6));
    this.k = this.pickSpecies(species);
    this.warm();
    this.syncSpecies();
    if (this.examining) this.next();
    this.setBadge();
  }
  private next(): void {
    if (this.examining) {
      this.pair.request();
      return;
    }
    if (this.replay) this.endReplay();
    this.board.clear();
    this.ff = true;
    this.playing = true;
  }
  private setView(v: View): void {
    this.board.clear();
    this.app.stage.camera.near = v === 'first' ? 0.002 : 0.02;
    this.view = v;
    this.viewCtl?.set(v, true);
    const r = this.app.stage.rig;
    if (v === 'orbit') {
      r.custom = null;
      r.setMode('orbit');
      this.app.stage.camera.fov = 42;
    } else {
      r.custom = (cam, dt) => this.ride(cam, dt);
      r.setMode('custom');
      this.app.stage.camera.fov = v === 'first' ? 68 : 52;
    }
    this.app.stage.resize();
  }
  private ride(cam: THREE.PerspectiveCamera, dt: number): void {
    const md = this.gas.md,
      d = new THREE.Vector3(md.vx[this.k], md.vy[this.k], md.vz[this.k]).normalize();
    if (this.view === 'first') {
      this.board.orient(cam, this.dirS, d, dt);
      return;
    }
    this.dirS.lerp(d, 1 - Math.exp(-dt / 0.28)).normalize();

    const up = Math.abs(this.dirS.y) > 0.96 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(this.dirS, up).normalize(),
      u2 = new THREE.Vector3().crossVectors(side, this.dirS);
    cam.position.copy(this.dirS).multiplyScalar(-2.6).addScaledVector(u2, 0.75);
    cam.up.copy(up);
    cam.lookAt(cam.position.clone().add(this.dirS).addScaledVector(u2, -0.12));
    cam.up.set(0, 1, 0);
  }
  private tap(cx: number, cy: number): void {
    if (this.examining) return;
    const ray = this.app.stage.ray(cx, cy),
      P = this.app.world.cloud.pos;
    let b = -1,
      best = 1e9;
    for (let i = 0; i < this.gas.N; i++) {
      if (P[4 * i + 3] <= 0) continue;
      const v = new THREE.Vector3(P[4 * i], P[4 * i + 1], P[4 * i + 2]),
        d = ray.distanceToPoint(v),
        z = v.distanceTo(ray.origin),
        a = d / z;
      if (a < Math.max(0.012, (P[4 * i + 3] * 1.3) / z) && a * 40 + z * 0.02 < best) {
        best = a * 40 + z * 0.02;
        b = i;
      }
    }
    if (b >= 0 && b !== this.k) {
      this.follow(b);
    }
  }
  /** Go back to just before a recorded collision and play it slowly. The run is deterministic, so it repeats exactly. */
  private replayIndex(i: number): void {
    const c = this.hist[i];
    if (!c || this.replay) return;
    const md = this.gas.md;
    let s = this.snaps[0];
    for (const q of this.snaps) if (q.time < c.t - 3) s = q;
    if (s.time > c.t) return;
    this.board.clear();
    this.replay = { stop: c.t + 6, back: md.snapshot(), hist: this.hist.slice(), trail: this.trail.slice() };
    md.onWatch = null;
    md.onCollision = null;
    md.restore(s);
    md.advance(Math.max(s.time, c.t - 4));
    this.playing = true;
    this.ff = false;
    const keep = this.trail.filter((q) => q.t <= c.t - 1e-9);
    if (keep.length) this.trail = keep;
  }
  private endReplay(): void {
    const r = this.replay!;
    this.replay = null;
    const save = {
      n: this.nPath,
      H: this.nHits,
      s: this.sumPath,
      bins: this.allBins.slice(),
      N: this.allN,
      S: this.allSum,
      last: this.last,
      spd: this.spd,
      snaps: this.snaps,
      ls: this.lastSnap,
      t0: this.startT,
    };
    this.gas.md.restore(r.back);
    this.begin();
    this.hist = r.hist;
    this.trail = r.trail;
    this.nPath = save.n;
    this.nHits = save.H;
    this.sumPath = save.s;
    this.allBins = save.bins;
    this.allN = save.N;
    this.allSum = save.S;
    this.last = save.last;
    this.spd = save.spd;
    this.snaps = save.snaps;
    this.lastSnap = save.ls;
    this.startT = save.t0;
    this.list();
  }
  private name(i: number): string {
    return this.gas.comps[this.gas.md.sp[i]].gas.formula;
  }
  private list(): void {
    if (!this.listEl) return;
    clear(this.listEl);
    const rows = this.hist.slice(-6).reverse();
    if (!rows.length) {
      this.listEl.append(h('p', { class: 'hint' }, 'No collision yet. Press “Next collision”.'));
      return;
    }
    this.listEl.append(
      h(
        'table',
        { class: 'tab' },
        h(
          'tr',
          null,
          ['Time (ps)', 'Partner', 'Turned by', 'Speed after', ''].map((q) => h('th', { scope: 'col' }, q)),
        ),
        rows.map((c) => {
          const a = Math.hypot(...c.a),
            b = Math.hypot(...c.b),
            an =
              (Math.acos(Math.max(-1, Math.min(1, (c.a[0] * c.b[0] + c.a[1] * c.b[1] + c.a[2] * c.b[2]) / (a * b)))) *
                180) /
              Math.PI;
          return h(
            'tr',
            null,
            h('td', null, fmt(c.t, 4)),
            h('td', null, `${this.name(c.j)} no. ${int(c.j + 1)}`),
            h('td', null, `${an.toFixed(0)}°`),
            h('td', null, `${int(a * 1000)} m/s`),
            h(
              'td',
              null,
              h(
                'button',
                {
                  class: 'btn quiet',
                  type: 'button',
                  style: 'padding:0;min-height:0',
                  'aria-label': `Replay the collision at ${fmt(c.t, 4)} picoseconds`,
                  onclick: () => this.replayIndex(this.hist.indexOf(c)),
                },
                'Replay',
              ),
            ),
          );
        }),
      ),
    );
  }

  frame(dt: number): void {
    const g = this.gas,
      md = g.md;
    if (this.examining) {
      if (this.pair.pending) {
        const start = performance.now(),
          hits = this.nHits;
        // Bound each frame while waiting for an actual watched collision.
        do {
          const nc = md.nextCollision(this.k);
          md.advance(Math.min(md.time + 1, nc && nc.t > md.time ? nc.t : Infinity), 1500);
        } while (this.nHits === hits && performance.now() - start < 9);
        if (this.nHits !== hits) {
          const c = this.hist[this.hist.length - 1];
          this.pair.set(c, [md.r[c.i], md.r[c.j]], [this.name(c.i), this.name(c.j)]);
          this.draw();
        }
      }
      this.pair.frame(dt);
      return;
    }
    if (this.board.active) {
      if (this.playing) {
        const advance = this.board.step(dt);
        if (advance > 0) {
          this.board.watching = true;
          md.advance(md.time + advance, 1500, true);
          this.board.watching = false;
        }
      }
      this.ui();
      this.draw();
      return;
    }
    if (this.playing) {
      let r = this.rate;
      const nc = md.nextCollision(this.k),
        ev = nc ? nc.t - md.time : 1e9;
      if (this.replay) {
        r = 2.2;
        if (md.time > this.replay.stop) {
          this.endReplay();
          this.playing = false;
        }
      } else if (this.nPath < this.rush) r = 9000;
      else if (this.ff) {
        if (ev < 3.5 && this.view !== 'first') {
          this.ff = false;
          this.hold = 9;
        } else r = 6000;
      }
      if (!this.replay && !this.ff && this.nPath >= this.rush) {
        const near = this.hold > 5 ? true : this.slowNear && r > 3 && (ev < 0.1 * r || this.hold > 0);
        if (near) {
          const s = this.hold > 5 ? 2.2 : Math.max(2.2, r * 0.09);
          r = Math.min(r, s);
        }
        if (this.hold > 0) this.hold = Math.max(0, this.hold - dt);
        if (
          this.hold > 5 &&
          this.hist.length &&
          md.time - this.hist[this.hist.length - 1].t > 2.5 &&
          md.time - this.hist[this.hist.length - 1].t < 1e3 &&
          ev > 4
        )
          this.hold = 0;
      }
      const want = this.ff ? Math.min(40, Math.max(0.5, ev < 1e8 ? ev - 3 : 6)) : r * dt;
      if (this.view === 'first' && !this.replay) {
        this.board.watching = true;
        md.advance(md.time + want, 1500, true);
        this.board.watching = false;
      } else g.advance(want, this.ff || this.nPath < this.rush ? 14 : 9);
      if (!this.replay && md.time - this.lastSnap > 30) {
        this.snaps.push(md.snapshot());
        this.lastSnap = md.time;
        if (this.snaps.length > 24) this.snaps.shift();
      }
    }
    this.draw();
    this.tUI += dt;
    if (this.tUI > 0.12) {
      this.tUI = 0;
      this.ui();
    }
  }
  private draw(): void {
    const g = this.gas,
      md = g.md,
      w = this.app.world,
      S = g.S,
      L = g.L,
      k = this.k,
      o = md.positionOf(k),
      t = md.time,
      u = md.positionOf(k, [0, 0, 0], true),
      nc = md.nextCollision(k),
      H = L[0] / 2,
      far = this.app.stage.rig.distance;
    // seen from far away the whole path has to stay visible
    SHARED.uFog0.value = far < 30 ? 9 : 9 + (far - 30) * 2.4;
    w.lines.clear();
    w.over.clear();
    // Stable display sample only. The solver still evolves every molecule.
    const chase = this.view === 'chase';
    const sparse = chase || (this.app.topicId === 'flight' && this.app.step === 3);
    // Keep the last partner visible as the two molecules separate.
    const lastHit = chase ? this.hist[this.hist.length - 1] : undefined;
    const departing = lastHit && t >= lastHit.t && t - lastHit.t < 6 ? lastHit.j : -1;
    for (let i = 0; i < g.N; i++) {
      const e = t - md.tl[i];
      let x = md.x[i] + md.vx[i] * e - o[0],
        y = md.y[i] + md.vy[i] * e - o[1],
        z = md.z[i] + md.vz[i] * e - o[2];
      x -= L[0] * Math.round(x / L[0]);
      y -= L[1] * Math.round(y / L[1]);
      z -= L[2] * Math.round(z / L[2]);
      const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) / H,
        f = m > 0.9 ? (1 - m) / 0.1 : 1; // fade in and out at the periodic boundary
      const hidden =
        i !== k && (!this.show.others || (sparse && i % 3 !== 0 && i !== nc?.partner && i !== departing));
      w.put(i, x * S, y * S, z * S, hidden ? 0 : md.r[i] * S * this.mag * f);
      if (this.species) w.color(i, speciesRGB(g.comps[md.sp[i]].gas.id));
      else {
        SPEED.put(g.speed(i) / g.cbar[md.sp[i]], w.tc, 4 * i);
        w.tc[4 * i + 3] = 1;
      }
    }
    const inside = this.view === 'first';
    if (inside) {
      w.tp[4 * k + 3] = 0;
      this.board.highlight(w, g);
    }
    w.commit(1 / 60, g.N);
    if (this.examining) {
      w.ghost.commit(0);
      w.lines.commit();
      w.over.commit();
      return;
    }
    if (!inside && this.show.trail) {
      const T = this.trail,
        n = T.length;
      for (let i = 0; i < n; i++) {
        const a = T[i],
          b = i + 1 < n ? T[i + 1] : { x: u[0], y: u[1], z: u[2], v: a.v },
          q = (i + 1) / n,
          c = SPEED.at(a.v / g.cbar[md.sp[k]]);
        w.lines.add(
          (a.x - u[0]) * S,
          (a.y - u[1]) * S,
          (a.z - u[2]) * S,
          (b.x - u[0]) * S,
          (b.y - u[1]) * S,
          (b.z - u[2]) * S,
          c,
          0.12 + 0.83 * q,
          0.12 + 0.83 * q,
          2.6,
        );
      }
    }
    const v = [md.vx[k], md.vy[k], md.vz[k]],
      sp = Math.hypot(v[0], v[1], v[2]),
      A = 1.9 / g.cbar[0],
      stage = this.app.stage;
    if (this.show.vector && !inside) {
      const c = SPEED.at(sp / g.cbar[md.sp[k]]);
      w.over.add(0, 0, 0, v[0] * A, v[1] * A, v[2] * A, c, 1, 1, 3, 3);
      const e = new THREE.Vector3(...(v as [number, number, number])).normalize(),
        s = new THREE.Vector3().crossVectors(e, stage.camera.position).normalize();
      for (const q of [-1, 1])
        w.over.add(
          v[0] * A,
          v[1] * A,
          v[2] * A,
          v[0] * A - e.x * 0.26 + q * s.x * 0.12,
          v[1] * A - e.y * 0.26 + q * s.y * 0.12,
          v[2] * A - e.z * 0.26 + q * s.z * 0.12,
          c,
          1,
          1,
          3,
          3,
        );
    }
    if (!this.lab) {
      this.ring = stage.label('', new THREE.Vector3(), 'ring');
      this.lab = stage.label('', new THREE.Vector3(), '', 0, -30);
      this.labN = stage.label('', new THREE.Vector3(), 'pill', 0, -26);
      this.labV = stage.label('', new THREE.Vector3(), '', 0, -14);
      this.labP = stage.label('its path', new THREE.Vector3(), 'dim', 0, -12);
    }
    if (!this.lab.el.isConnected) {
      this.lab = null;
      return;
    }
    this.lab.show = this.ring!.show = !inside;
    const rp = Math.max(
      24,
      (2.9 * w.cloud.pos[4 * k + 3] * stage.height) /
        (2 * stage.rig.distance * Math.tan((stage.camera.fov * Math.PI) / 360)),
    );
    this.ring!.el.style.width = this.ring!.el.style.height = `${rp.toFixed(0)}px`;
    this.lab.dy = -rp / 2 - 12;
    this.lab.el.textContent = this.name(k);
    // the path is named at the middle of a flight that is on the screen
    const T = this.trail,
      m = T.length - (far > 60 ? 9 : far > 25 ? 4 : 1);
    this.labP!.show = this.show.trail && !inside && m > 0;
    if (m > 0) {
      const a = T[m],
        b = T[m + 1] ?? { x: u[0], y: u[1], z: u[2] },
        q = Math.min(
          0.5,
          (0.32 * stage.rig.distance) / Math.max(1e-6, S * Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)),
        );
      this.labP!.at.set(
        (b.x + (a.x - b.x) * q - u[0]) * S,
        (b.y + (a.y - b.y) * q - u[1]) * S,
        (b.z + (a.z - b.z) * q - u[2]) * S,
      );
    }
    this.labV!.show = this.show.vector && !inside;
    this.labV!.at.set(v[0] * A, v[1] * A, v[2] * A);
    this.labV!.el.textContent = `${int(sp * 1000)} m/s`;
    if (!inside && nc && nc.t - t < 60) {
      const p = w.cloud.pos,
        j = 4 * nc.partner;
      this.labN!.show = true;
      this.labN!.at.set(p[j], p[j + 1], p[j + 2]);
      this.labN!.el.textContent = `${this.name(nc.partner)} in ${fmt(Math.max(0, nc.t - t), 2)} ps`;
      w.lines.add(0, 0, 0, p[j], p[j + 1], p[j + 2], INK, inside ? 0 : 0.35, 0.35, 1);
      w.ghost.put(0, p[j], p[j + 1], p[j + 2], p[j + 3] * 1.9);
      w.ghost.setColor(0, INK, 0.9);
      w.ghost.commit(1);
    } else {
      this.labN!.show = false;
      w.ghost.commit(0);
    }
    w.lines.commit();
    w.over.commit();
  }
  private ui(): void {
    const g = this.gas,
      md = g.md,
      k = this.k,
      s = md.sp[k],
      v = this.board.approaching ? Math.hypot(...this.hist[this.hist.length - 1].b) : g.speed(k),
      R = this.R,
      E = 0.5 * md.m[k] * v * v,
      kT = KB * g.T * 1e21,
      last = this.trail[this.trail.length - 1],
      u = md.positionOf(k, [0, 0, 0], true),
      nc = md.nextCollision(k);
    R.sp.set(`${g.comps[s].gas.name}, no. ${int(k + 1)}`);
    R.v.set(int(v * 1000));
    R.e.set(`${fmt(E)} × 10⁻²¹ J`, `${fmt(E / (1.5 * kT), 2)} times the thermal average`);
    const origin = this.board.approaching ? (this.trail[this.trail.length - 2] ?? last) : last;
    R.s.set(
      fmt(Math.max(0, Math.hypot(u[0] - origin.x, u[1] - origin.y, u[2] - origin.z) - v * this.board.remaining)),
    );
    R.nx.set(
      this.board.active
        ? this.board.message
        : nc && nc.t - md.time < 500
          ? `${this.name(nc.partner)} in ${fmt(Math.max(0, nc.t - md.time), 2)} ps`
          : 'not in reach yet',
    );
    R.n.set(int(this.nHits));
    R.lam.set(this.nPath ? fmt(this.sumPath / this.nPath) : '–');
    const el = md.time - this.startT;
    R.nu.set(el > 1 && this.hist.length ? fmt((this.nHits / el) * 1000, 2) : '–');
    if (this.allN > 40) {
      const x = Float64Array.from({ length: 40 }, (_, i) => (i + 0.5) * 7.5),
        y = this.allBins.map((b) => b / this.allN / 7.5),
        lm = this.allSum / this.allN;
      const a = Float64Array.from({ length: 61 }, (_, i) => i * 5);
      this.plot.set(
        [
          {
            id: 'h',
            name: `Measured, ${int(this.allN)} paths`,
            mark: 'bars',
            color: 'rgba(238,244,250,.72)',
            x,
            y,
            source: 'live molecular dynamics',
          },
          {
            id: 'e',
            name: 'Exponential law',
            mark: 'line',
            color: C.boltz,
            x: a,
            y: a.map((q) => Math.exp(-q / lm) / lm),
            source: 'analytical',
          },
        ],
        [{ axis: 'x', at: lm, label: `mean ${fmt(lm)} nm` }],
      );
    }
  }
  region(): Region | null {
    const h = (this.gas.L[0] / 2) * this.gas.S;
    return { min: [-h, -h, -h], max: [h, h, h], unit: { per: 1 / this.gas.S, name: 'nm' } };
  }
  parameters() {
    return {
      temperature_K: this.gas.T,
      pressure_Pa: ATM,
      molecules: this.gas.N,
      box_nm: +this.gas.L[0].toFixed(3),
      time_ps: +this.gas.md.time.toFixed(3),
      tracked_molecule: this.k + 1,
      collisions_recorded: this.hist.length,
    };
  }
  tables() {
    const t = super.tables();
    t.push({
      name: 'Collision history of the tracked molecule',
      columns: [
        't (ps)',
        'partner',
        'x (nm)',
        'y (nm)',
        'z (nm)',
        'vx before (m/s)',
        'vy before',
        'vz before',
        'vx after',
        'vy after',
        'vz after',
      ],
      rows: this.hist.map((c) => [
        c.t,
        c.j + 1,
        c.x,
        c.y,
        c.z,
        ...c.b.map((q) => q * 1000),
        ...c.a.map((q) => q * 1000),
      ]),
    });
    return t;
  }
}
