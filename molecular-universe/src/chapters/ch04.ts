/** Chapter 4. Binary collisions: one encounter in slow motion, seen from two sides, and thousands of random ones. */
import * as THREE from 'three';
import { Chapter, type Topic, type TourStep } from '../app/chapter';
import { INK, LINE, Pen, type P3 } from '../app/pen';
import { C, hex } from '../engine/colors';
import {
  button,
  buttons,
  choice,
  group,
  only,
  readout,
  select,
  slider,
  toggle,
  type Control,
  type Readout,
} from '../ui/controls';
import { Plot, type Series } from '../ui/plot';
import { fmt, h, int } from '../ui/dom';
import { tex } from '../ui/tex';
import { KB } from '../physics/constants';
import { GASES, cMean, type Gas } from '../physics/gases';
import {
  chiPdf,
  collide,
  conservationErrors,
  deflection,
  diameterAt,
  ljTrajectory,
  LJ,
  sampleCosChi,
  type CollisionModel,
  type Vec3,
} from '../physics/scattering';
import { Rng } from '../physics/rng';
import { SHARED } from '../engine/cloud';

type Model = CollisionModel | 'LJ';
type Frame = 'lab' | 'cm' | 'velocity';
type V2 = [number, number];
const A = 1e-10,
  U = 0.62; // scene units per angstrom
/** atom A is amber, atom B blue, as in the chapter on the Boltzmann equation */
const cA = hex(C.hot),
  cB = hex(C.cold),
  cV = [0.62, 0.86, 0.68];
const FLAGS = {
  vec: 'Velocities',
  imp: 'Distance off-centre',
  sigma: 'Target disc',
  size: 'Diameter',
  cm: 'Centre of mass',
  angle: 'Scattering angle',
  bars: 'Shares of the energy',
  mom: 'Momentum',
} as const;
type Flag = keyof typeof FLAGS;

/** Chapter 4: two molecules, several descriptions of their encounter, and the bookkeeping of conservation. */
export class CollisionChapter extends Chapter {
  readonly id = 'collisions';
  readonly title = 'Binary molecular collisions';
  readonly short = 'Collisions';
  readonly blurb = 'One encounter in detail. What is exact, what is a model, and what a simulation draws at random.';
  readonly story = { 1: '', 2: '', 3: '' };
  frame3 = { w: 15.4, h: 10.4, dist: 22 };
  topics: Topic[] = [
    {
      id: 'meet',
      name: 'Encounter',
      title: 'Two atoms meet',
      steps: [
        {
          title: 'On a collision course',
          say: 'Two argon atoms, [[#ffb23e|A]] and [[#4cc3ee|B]], fly towards each other. The arrows show where each one flies, and the longer an arrow, the faster the atom. They touch, push each other away and leave in new directions with new speeds. In reality all this takes about five picoseconds, five millionths of a millionth of a second.',
          more: 'Everything is drawn to scale. Argon has a diameter of about $3.6$ Å in such a collision, and 1 Å is $10^{-10}$ m.',
          do: () => this.ask({ v: [520, 330, 165], b: 0.5, show: ['vec'] }),
        },
        {
          title: 'Head-on or grazing',
          say: 'One thing decides how they leave: how far off-centre they meet. The dashed lines show the paths of the two centres without a collision. The distance between these lines now grows from try to try. Head-on, both are thrown back. Grazing, they are hardly turned. Still farther apart, they miss. Move the slider and try it yourself.',
          more: 'This distance is the **impact parameter** $b$. For hard spheres with the diameter $d$ it fixes the angle by which they are turned: $$b=d\\cos(\\chi/2)$$',
          do: () =>
            this.ask({ show: ['vec', 'imp'], tries: (k) => this.setB([0, 0.3, 0.6, 0.85, 0.97, 1.15][k % 6]) }),
        },
        {
          title: 'How large is the target?',
          say: 'Now B rests and A is aimed at it. The two touch as soon as the centre of A comes within one full diameter of the centre of B. The disc around B shows this target. If the line of flight of A goes through the disc, they collide. If it passes outside, they miss. Each try leaves its mark.',
          more: 'The area of the disc is the **total cross-section**, $\\sigma_T=\\pi d^2$. It decides how far a molecule flies from one collision to the next, $\\lambda=1/(\\sqrt2\\,n\\,\\sigma_T)$.',
          do: () =>
            this.ask({
              v: [600, 0, 180],
              show: ['vec', 'sigma'],
              tries: (k) => this.setB([0.35, 0.75, 1.2, 0.1, 0.95, 1.4, 0.55][k % 7]),
            }),
        },
        {
          title: 'Energy changes hands',
          say: 'B rests, and A hits it. A becomes slower, B begins to move. The two bars show who has how much of the energy of motion, before and after. The shares change from try to try, but both bars always have the same length. No energy is lost. It only passes from one atom to the other.',
          more: '$$\\tfrac12m_1v_1^2+\\tfrac12m_2v_2^2=\\tfrac12m_1v_1^{\\prime\\,2}+\\tfrac12m_2v_2^{\\prime\\,2}$$ Index 1 is A, index 2 is B, and a prime marks the time after the collision.',
          deep: 'This holds for atoms. Molecules such as N₂ can also rotate and vibrate, and then a collision can move energy between flight and rotation. Only the sum of everything is conserved.',
          do: () =>
            this.ask({
              v: [600, 0, 180],
              show: ['vec', 'bars'],
              tries: (k) => this.setB([0.35, 0.8, 0, 0.6][k % 4]),
            }),
        },
        {
          title: 'Momentum is shared too',
          say: 'A second thing never changes: the total **momentum**, mass times velocity, added up as arrows. Below, the arrows of A and B are put one after the other. They lead from the start to the white point. After the collision both arrows are different, but together they lead to the same point again.',
          more: '$$m_1\\mathbf v_1+m_2\\mathbf v_2=m_1\\mathbf v_1^{\\prime}+m_2\\mathbf v_2^{\\prime}$$ With the energy these are four equations for the six components of the new velocities. Two numbers stay free. They say in which direction the atoms fly apart.',
          do: () => this.ask({ v: [520, 430, 128], b: 0.4, show: ['vec', 'mom'] }),
        },
      ],
    },
    {
      id: 'middle',
      name: 'Centre of mass',
      title: 'Another point of view',
      steps: [
        {
          title: 'Seen from the middle',
          say: 'The same collision is shown twice, first as you would see it from outside. The small cross marks the middle of the pair, the **centre of mass**. It flies on evenly, as if nothing happened. Then you fly along with the middle. Now it stands still, and the atoms come and go on opposite sides. This view is much simpler.',
          more: 'The velocity of the centre of mass is $\\mathbf V=(m_1\\mathbf v_1+m_2\\mathbf v_2)/(m_1+m_2)$. It cannot change, because the total momentum cannot.',
          do: () =>
            this.ask({
              v: [600, 0, 180],
              b: 0.5,
              show: ['vec', 'cm'],
              tries: (k) => this.setFrame(k % 2 ? 'cm' : 'lab'),
            }),
        },
        {
          title: 'Only the direction turns',
          say: 'Seen from the middle, neither atom becomes faster or slower. The collision only turns the line on which they fly, both by the same angle. This **scattering angle** says everything about the collision. Head-on it is 180 degrees. A grazing collision gives a small one.',
          more: 'The relative velocity $\\mathbf g=\\mathbf v_1-\\mathbf v_2$ keeps its length and turns by $\\chi$ into $\\mathbf g^{\\prime}$. Everything else follows: $$\\mathbf v_1^{\\prime}=\\mathbf V+\\tfrac{m_2}{m_1+m_2}\\mathbf g^{\\prime},\\quad\\mathbf v_2^{\\prime}=\\mathbf V-\\tfrac{m_1}{m_1+m_2}\\mathbf g^{\\prime}$$',
          do: () =>
            this.ask({
              frame: 'cm',
              show: ['vec', 'angle'],
              tries: (k) => this.setB([0.55, 0.85, 0.25, 0.7][k % 4]),
            }),
        },
        {
          title: 'All possible outcomes',
          say: 'This picture shows no places, only velocities. An arrow begins in the middle, at speed zero, and ends at the velocity of an atom. The energy fixes how long the arrows are, so their tips stay on this sphere. The momentum keeps them opposite each other. Every direction is possible, and nothing outside the sphere is.',
          more: 'If the pair as a whole moves with $\\mathbf V$, the centre of the sphere lies at $\\mathbf V$. With different masses there are two spheres, one for each molecule.',
          deep: 'The integral over the directions $d\\Omega$ in the collision term of the Boltzmann equation runs over this sphere.',
          do: () => this.ask({ frame: 'velocity', turn: true }),
        },
      ],
    },
    {
      id: 'models',
      name: 'Models',
      title: 'What is an atom to another atom?',
      steps: [
        {
          title: 'A billiard ball',
          say: 'The simplest model of an atom is a hard sphere. It does nothing until it is touched, and then it pushes back at once. The plot shows by which angle such spheres are turned, for every distance off-centre. The white dot in the plot is the collision that you see in the scene.',
          more: '$\\chi=2\\arccos(b/d)$ for $b<d$. Beyond $b=d$ nothing happens.',
          deep: 'In a gas of hard spheres the viscosity grows as $T^{1/2}$. In real gases it grows faster. In argon it grows as $T^{0.81}$. The next models correct this.',
          do: () =>
            this.ask({ show: ['vec', 'imp'], tries: (k) => this.setB([0.55, 0.85, 0.2, 0.7, 0.96, 1.15][k % 6]) }),
        },
        {
          title: 'Real atoms attract each other first',
          say: 'Real atoms have no hard edge. From some distance they attract each other a little. Very close, they repel each other strongly. So the paths bend before anything touches. If the atoms pass at some distance, attraction wins, and the paths bend **towards** each other: in the plot the curve falls below zero.',
          more: 'The force follows from the Lennard-Jones potential $$\\phi(r)=4\\varepsilon\\left[(\\sigma/r)^{12}-(\\sigma/r)^6\\right]$$ The program solves Newton’s equations for the pair.',
          deep: 'The lowest point of the curve is the rainbow angle. Classically the deflection never becomes exactly zero, so this potential has a total cross-section only with a cut-off.',
          do: () =>
            this.ask({
              model: 'LJ',
              v: [250, 250, 180],
              show: ['vec', 'imp'],
              tries: (k) => this.setB([1.1, 0.75, 1.3, 0.3, 0.95][k % 5]),
            }),
        },
        {
          title: 'Fast atoms are smaller',
          say: 'Since the edge is soft, fast atoms come closer before they are turned away. To each other they seem smaller. The variable hard sphere, **VHS**, keeps the billiard ball, but its size depends on the speed of the encounter. Watch the diameter from try to try. Most simulations of rarefied gases use this model.',
          more: '$d\\propto c_r^{1/2-\\omega}$, where $c_r$ is the relative speed. With it the viscosity grows as $T^{\\omega}$, as measured. For argon $\\omega=0.81$.',
          do: () =>
            this.ask({
              model: 'VHS',
              v: [150, 150, 180],
              b: 0.55,
              show: ['vec', 'size'],
              tries: (k) => {
                this.s1 = this.s2 = [150, 450, 900][k % 3];
                this.cv1?.set(this.s1, true);
                this.cv2?.set(this.s2, true);
              },
            }),
        },
        {
          title: 'Gentler turns',
          deep: 'For nitrogen at 273 K, the hard-sphere diameter fitted to viscosity is about 3.75 Å. The reference diameters are 4.17 Å for VHS and 4.11 Å for VSS. Both models let the collision diameter vary with relative speed. VSS also changes the angular distribution of scattering. These diameters are model parameters for the same gas.',
          say: 'Real atoms are turned by small angles more often than billiard balls. The variable soft sphere, **VSS**, corrects this with one more number. Then the model also mixes gases at the right rate. It only knows the result of the collision, not the path. That is why the spheres may overlap in the picture.',
          more: '$b=d\\cos^{\\alpha}(\\chi/2)$ with $\\alpha$ between 1 and 2. For argon $\\alpha=1.4$, and $\\alpha=1$ is the hard sphere again.',
          do: () =>
            this.ask({
              model: 'VSS',
              show: ['vec', 'imp'],
              tries: (k) => this.setB([0.55, 0.85, 0.25][k % 3]),
            }),
        },
      ],
    },
    {
      id: 'chance',
      name: 'Chance',
      title: 'Chance takes over',
      steps: [
        {
          title: 'Nobody aims',
          say: 'In a gas nobody aims. How far off-centre two atoms meet is a matter of chance. Here the same pair collides again and again at random. Every collision leaves two dots on the sphere of possible outcomes: the new velocity of [[#ffb23e|A]] and that of [[#4cc3ee|B]]. The dots soon cover the sphere evenly. For hard spheres every direction is equally likely.',
          more: 'Large impact parameters are more frequent, since the ring $2\\pi b\\,db$ grows with $b$. With $b=d\\cos(\\chi/2)$ just as many collisions go into every solid angle $d\\Omega$. This is **isotropic scattering**.',
          do: () => this.ask({ frame: 'velocity', rain: true }),
        },
        {
          title: 'A simulation throws dice',
          say: 'This makes life easy for a simulation. It need not follow the approach of every pair. Two random numbers are enough. The first says by which angle the flight is turned, the second to which side. Over many collisions the result is right: the plot compares the angles that were drawn with the exact law. The DSMC method, the subject of a later chapter, works like this.',
          more: 'With random numbers $R_1$, $R_2$ between 0 and 1: $\\cos\\chi=2R_1-1$ and $\\varepsilon=2\\pi R_2$. Angles near 0 and 180 degrees are rare, because the sphere has little area at its poles.',
          do: () => this.ask({ frame: 'velocity', rain: true, dice: true }),
        },
        {
          title: 'When forward is more likely',
          say: 'With soft spheres the directions are no longer equally likely. More dots of A lie on the right, where A was flying anyway, and fewer on the left. The same holds for B on the other side. The rule for the dice changes only a little, and the simulation is as fast as before.',
          more: '$\\cos\\chi=2R_1^{1/\\alpha}-1$, with the probability density $\\alpha\\cos^{2\\alpha-1}(\\chi/2)\\sin(\\chi/2)$ for the angle.',
          do: () => this.ask({ model: 'VSS', frame: 'velocity', rain: true }),
        },
      ],
    },
  ];
  private g: Gas = GASES.Ar;
  private model: Model = 'HS';
  private frameSel: Frame = 'lab';
  private b = 0.55;
  private scaleD = 1;
  private ratio = 1;
  private s1 = 450;
  private s2 = 320;
  private th = Math.PI;
  private playing = true;
  private rate = 1;
  /** the pass takes about five seconds until the reader sets the speed of time */
  private auto = true;
  private t = -4;
  private T = 4;
  private hold = 0;
  /** what changes from try to try, until the reader takes over */
  private tries: ((k: number) => void) | null = null;
  private k = 0;
  /** the outcome moves over the sphere by itself */
  private turn = 0;
  /** random collisions per second, growing until the sphere is covered */
  private rain = 0;
  /** show the two random numbers behind each outcome */
  private dice = false;
  private due = 0;
  private marks: { b: number; hit: boolean }[] = [];
  private R: Record<string, Readout> = {};
  private pb!: Plot;
  private ph!: Plot;
  private table!: HTMLElement;
  private lj: ReturnType<typeof ljTrajectory> | null = null;
  private ljScale = { len: 1, time: 1 };
  private rng = new Rng(5);
  private pen!: Pen;
  private disc!: THREE.Mesh;
  private outs: { chi: number; eps: number }[] = [];
  private worst = { p: 0, e: 0, n: 0 };
  private firing = 0;
  private show = {} as Record<Flag, boolean>;
  private tog = {} as Record<Flag, { set: (v: boolean, s?: boolean) => void }>;
  private frameCtl!: { set: (v: Frame, s?: boolean) => void };
  private modelCtl!: { set: (v: Model, s?: boolean) => void };
  private cb!: Control;
  private cv1!: Control;
  private cv2!: Control;
  private cth!: Control;
  private cr0!: Control;
  private cd!: Control;
  private curves: Series[] = [];
  private curveKey = '';

  transport = {
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    step: () => {
      this.playing = false;
      if (this.frameSel !== 'velocity') this.t = this.t + 0.05 > this.T ? -this.T : this.t + 0.05;
      else if (this.turn) this.turn += 0.1;
      else {
        this.draw();
        this.hist();
      }
    },
    stepTitle: 'One step on: 0.05 ps, or one random collision',
    back: () => {
      this.playing = false;
      if (this.frameSel !== 'velocity') this.t = this.t - 0.05 < -this.T ? this.T : this.t - 0.05;
      else if (this.turn) this.turn = Math.max(0.001, this.turn - 0.1);
      else {
        this.outs.pop();
        this.hist();
      }
    },
    backTitle: 'One step back',
    rate: {
      min: 0.05,
      max: 5,
      get: () => this.rate,
      set: (v: number) => {
        this.rate = v;
        this.auto = false;
      },
      label: (v: number) =>
        this.frameSel === 'velocity' ? `${fmt(v, 2)} × the usual pace` : `1 s shows ${fmt(v, 2)} ps`,
    },
    clock: () => (this.frameSel === 'velocity' ? '' : `${this.t < 0 ? '−' : '+'}${Math.abs(this.t).toFixed(2)} ps`),
  };
  tour: TourStep[] = [
    {
      say: 'Two argon atoms collide again and again, each time a little farther off-centre. Head-on, both are thrown back. Grazing, they are hardly turned.',
      do: () => this.app.openTopic('meet', 1),
      time: 15,
    },
    {
      say: 'Seen from the middle of the pair the collision is simple. Neither atom becomes faster or slower. Only the line on which they fly turns.',
      do: () => this.app.openTopic('middle', 1),
    },
    {
      say: 'In a gas nobody aims. The outcomes of thousands of random collisions cover a sphere of velocities evenly. Chance picks one point on it.',
      do: () => this.app.openTopic('chance', 0),
    },
    {
      say: 'Real molecules have no hard edge. They attract each other before they repel, and the paths bend. The models used in simulations reproduce the consequences for viscosity and diffusion, not the path.',
      do: () => this.app.openTopic('models', 1),
    },
  ];

  /** Prepare one of the prepared experiments. */
  private ask(o: {
    model?: Model;
    frame?: Frame;
    b?: number;
    v?: [number, number, number];
    show?: Flag[];
    tries?: (k: number) => void;
    turn?: boolean;
    rain?: boolean;
    dice?: boolean;
  }): void {
    const v = o.v ?? [450, 450, 180];
    this.g = GASES.Ar;
    this.scaleD = this.ratio = 1;
    [this.s1, this.s2] = v;
    this.th = (v[2] * Math.PI) / 180;
    this.b = o.b ?? 0.55;
    this.cs?.set('Ar', true);
    this.cd?.set(1, true);
    this.cr0?.set(1, true);
    this.cv1?.set(v[0], true);
    this.cv2?.set(v[1], true);
    this.cth?.set(v[2], true);
    this.cb?.set(this.b, true);
    this.model = o.model ?? 'HS';
    this.modelCtl?.set(this.model, true);
    this.frameSel = o.frame ?? 'lab';
    this.frameCtl?.set(this.frameSel, true);
    this.look(o.show ?? []);
    this.tries = o.tries ?? null;
    this.k = 0;
    this.turn = o.turn ? 0.001 : 0;
    this.dice = !!o.dice;
    this.rain = o.rain ? (o.dice ? 0.42 : 1.4) : 0;
    this.due = 0.8;
    this.firing = 0;
    this.outs = [];
    this.marks = [];
    this.worst = { p: 0, e: 0, n: 0 };
    this.playing = this.auto = true;
    this.tries?.(0);
    this.solve();
    this.t = -this.T;
    this.hold = 0;
    this.hist();
    [this.frame3.w, this.frame3.h] = o.frame === 'velocity' ? [12.4, 10.2] : [15.4, 10.4];
    const flat = !!o.show?.some((f) => f === 'bars' || f === 'mom');
    this.app.stage.rig.flyTo(
      {
        target: [0, 0, 0],
        yaw: o.show?.includes('sigma') ? 0.85 : o.frame === 'velocity' ? 0.42 : flat ? 0 : 0.16,
        pitch: o.show?.includes('sigma') ? 0.2 : flat ? 0.02 : 0.17,
        dist: 22,
      },
      1.2,
    );
    this.app.world.depart(0.8);
  }
  private look(show: Flag[]): void {
    for (const f of Object.keys(FLAGS) as Flag[]) {
      this.show[f] = show.includes(f);
      this.tog[f]?.set(this.show[f], true);
    }
  }
  /** The reader has changed something: stop changing it from try to try. */
  private hand(): void {
    this.tries = null;
    this.turn = 0;
    this.marks = [];
    this.solve();
  }
  private setB(b: number): void {
    this.b = b;
    this.cb?.set(b, true);
  }
  private cs!: { set: (v: string, s?: boolean) => void };

  enter(root: THREE.Group, panel: HTMLElement): void {
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 50;
    this.pen = new Pen(this.app);
    SHARED.uFog0.value = 20;
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 96),
      new THREE.MeshBasicMaterial({
        color: 0x7fa6c8,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.disc.visible = false;
    root.add(this.disc);
    const R = (this.R = {
      cr: readout('Relative speed', 'm/s', { sym: 'c_r' }),
      d: readout('Diameter at this speed', 'Å', { sym: 'd' }),
      sg: readout('Cross-section', 'Å²', { sym: '\\sigma_T' }),
      chi: readout('Scattering angle', '', { sym: '\\chi' }),
      et: readout('Energy passed on to B'),
    });
    this.pb = new Plot({
      title: 'Angle of deflection',
      x: { label: 'Distance off-centre b (Å)', min: 0, max: 9 },
      y: { label: 'χ (degrees)' },
      height: 190,
    });
    this.ph = new Plot({
      title: 'Angles of the random collisions',
      x: { label: 'χ (degrees)', min: 0, max: 180 },
      y: { label: 'Probability per degree', min: 0 },
      height: 180,
    });
    this.plots.push(this.pb, this.ph);
    this.table = h('div');
    const fr = choice<Frame>({
      label: 'Seen from',
      options: [
        { id: 'lab', label: 'Outside' },
        { id: 'cm', label: 'The middle' },
        { id: 'velocity', label: 'Velocities' },
      ],
      value: this.frameSel,
      on: (v) => {
        this.tries = null;
        this.setFrame(v);
        this.solve();
      },
    });
    this.frameCtl = fr;
    const mo = choice<Model>({
      label: 'Model of the collision',
      wrap: true,
      options: [
        { id: 'HS', label: 'HS', title: 'Hard sphere' },
        { id: 'VHS', label: 'VHS', title: 'Variable hard sphere' },
        { id: 'VSS', label: 'VSS', title: 'Variable soft sphere' },
        { id: 'LJ', label: 'Lennard-Jones path', title: 'Trajectory in a Lennard-Jones potential' },
      ],
      value: this.model,
      on: (v) => {
        this.hand();
        this.setModel(v);
      },
    });
    const m2 = choice<Model>({
      label: 'Model of the collision',
      options: [
        { id: 'HS', label: 'HS', title: 'Hard sphere' },
        { id: 'VHS', label: 'VHS', title: 'Variable hard sphere' },
        { id: 'VSS', label: 'VSS', title: 'Variable soft sphere' },
      ],
      value: 'HS',
      on: (v) => this.setModel(v),
    });
    this.modelCtl = {
      set: (v, s) => {
        mo.set(v, s);
        m2.set(v === 'LJ' ? 'HS' : v, true);
      },
    };
    this.cb = slider({
      label: 'Distance off-centre',
      sym: 'b/d',
      min: 0,
      max: 1.6,
      value: this.b,
      step: 0.01,
      format: (v) => `${v.toFixed(2)} diameters`,
      on: (v) => {
        this.b = v;
        this.hand();
      },
    });
    const gas = select({
      label: 'Gas',
      options: ['Ar', 'N2', 'O2', 'He', 'Ne', 'Kr', 'Xe'].map((q) => ({ id: q, label: GASES[q].name })),
      value: this.g.id,
      on: (v) => {
        this.g = GASES[v];
        this.hand();
      },
    });
    this.cs = gas;
    this.cd = slider({
      label: 'Diameter',
      min: 0.6,
      max: 1.6,
      value: 1,
      step: 0.01,
      format: (v) => `${v.toFixed(2)} × gas value`,
      on: (v) => {
        this.scaleD = v;
        this.hand();
      },
    });
    this.cr0 = slider({
      label: 'Mass of B over mass of A',
      sym: 'm_2/m_1',
      min: 0.1,
      max: 10,
      value: 1,
      log: true,
      format: (v) => fmt(v, 2),
      on: (v) => {
        this.ratio = v;
        this.hand();
      },
    });
    const speed = (label: string, sym: string, v: number, on: (v: number) => void) =>
      slider({ label, sym, min: 0, max: 1500, value: v, step: 10, format: (q) => `${int(q)} m/s`, on });
    this.cv1 = speed('Speed of A', 'v_1', this.s1, (v) => {
      this.s1 = v;
      this.hand();
    });
    this.cv2 = speed('Speed of B', 'v_2', this.s2, (v) => {
      this.s2 = v;
      this.hand();
    });
    this.cth = slider({
      label: 'Angle between the two paths',
      min: 10,
      max: 180,
      value: 180,
      step: 1,
      format: (v) => `${int(v)}°`,
      on: (v) => {
        this.th = (v * Math.PI) / 180;
        this.hand();
      },
    });
    panel.append(
      only('chance', group(null, this.ph.el)),
      only('models', group(null, this.pb.el)),
      only('meet middle models', group(null, this.cb.el, only('middle', fr.el))),
      only('models', group(null, mo.el)),
      only(
        'chance',
        group(
          null,
          m2.el,
          buttons(
            button('2,000 more at random', () => this.fire(2000), 'main'),
            button('Clear', () => {
              this.rain = 0;
              this.outs = [];
              this.worst = { p: 0, e: 0, n: 0 };
              this.hist();
              this.info();
            }),
          ),
        ),
      ),
      only('meet middle models', group('This collision', R.cr.el, R.d.el, R.sg.el, R.chi.el, R.et.el)),
      group('Conserved, to the rounding of the computer', this.table),
      group('The two molecules', this.cv1.el, this.cv2.el, this.cth.el, gas.el, this.cr0.el, this.cd.el),
      only(
        'meet middle models',
        group(
          'Show in the scene',
          ...(Object.keys(FLAGS) as Flag[]).map((f) => {
            const q = toggle({
              label: FLAGS[f],
              value: !!this.show[f],
              on: (v) => {
                this.show[f] = v;
                this.solve();
              },
            });
            this.tog[f] = q;
            return q.el;
          }),
        ),
      ),
    );
    this.solve();
    this.hist();
  }
  exit(): void {
    this.pen.clear();
    this.tries = null;
    this.rain = this.firing = 0;
  }
  reset(): void {
    this.t = -this.T;
    this.hold = 0;
    this.playing = true;
    this.outs = [];
    this.marks = [];
    this.worst = { p: 0, e: 0, n: 0 };
    if (this.app.topicId === 'chance') {
      this.rain = 1.4;
      this.due = 0.6;
    }
    this.hist();
    this.info();
  }
  private setModel(m: Model): void {
    if (m === 'LJ' && this.frameSel === 'velocity') m = 'HS';
    this.model = m;
    this.modelCtl?.set(m, true);
    this.outs = [];
    this.worst = { p: 0, e: 0, n: 0 };
    if (this.frameSel === 'velocity' && this.app.topicId === 'chance') {
      this.rain = 40;
      this.due = 0;
    }
    this.solve();
    this.hist();
  }
  private setFrame(f: Frame): void {
    this.frameSel = f;
    this.frameCtl?.set(f, true);
    this.t = -this.T;
    this.hold = 0;
  }

  // geometry of the encounter, in the x-y plane
  private v1: Vec3 = [0, 0, 0];
  private v2: Vec3 = [0, 0, 0];
  private gh: V2 = [1, 0];
  private ph2: V2 = [0, 1];
  private cr = 0;
  private d = 1;
  private dA = 3.7;
  private chi = 0;
  private m1 = 1;
  private m2 = 1;
  private after!: ReturnType<typeof collide>;
  private miss = false;
  private solve(): void {
    const m1 = (this.m1 = this.g.m),
      m2 = (this.m2 = this.g.m * this.ratio),
      mr = (m1 * m2) / (m1 + m2);
    this.v1 = [this.s1, 0, 0];
    this.v2 = [this.s2 * Math.cos(this.th), this.s2 * Math.sin(this.th), 0];
    const gx = this.v1[0] - this.v2[0],
      gy = this.v1[1] - this.v2[1];
    this.cr = Math.max(1, Math.hypot(gx, gy));
    this.gh = [gx / this.cr, gy / this.cr];
    this.ph2 = [-this.gh[1], this.gh[0]];
    const m: CollisionModel = this.model === 'LJ' ? 'HS' : this.model;
    this.d = diameterAt(m, this.g, this.cr, 293.15, mr) * this.scaleD;
    this.dA = this.d / A;
    const b = this.b * this.d;
    this.lj = null;
    if (this.model === 'LJ') {
      const q = LJ[this.g.id] ?? LJ.Ar,
        sig = q.sigma * this.scaleD,
        eps = q.eps * KB,
        e = (0.5 * mr * this.cr * this.cr) / eps;
      this.lj = ljTrajectory(b / sig, e, 5.5);
      this.chi = this.lj.chi;
      this.miss = Math.abs(this.chi) < 1e-3;
      this.ljScale = { len: sig / A, time: sig * Math.sqrt(mr / eps) * 1e12 };
    } else {
      this.miss = b >= this.d;
      this.chi = deflection(b, this.d, this.model === 'VSS' ? this.g.alpha : 1);
    }
    // rotate g by chi towards +p in the plane; collide() works with angles about g, so build it explicitly
    const c = Math.cos(this.chi),
      s = Math.sin(this.chi),
      gp: Vec3 = [this.cr * (c * this.gh[0] + s * this.ph2[0]), this.cr * (c * this.gh[1] + s * this.ph2[1]), 0],
      M = m1 + m2,
      V: Vec3 = [(m1 * this.v1[0] + m2 * this.v2[0]) / M, (m1 * this.v1[1] + m2 * this.v2[1]) / M, 0],
      a: Vec3 = [V[0] + (m2 / M) * gp[0], V[1] + (m2 / M) * gp[1], 0],
      q: Vec3 = [V[0] - (m1 / M) * gp[0], V[1] - (m1 / M) * gp[1], 0];
    this.after = {
      v1: a,
      v2: q,
      g: [gx, gy, 0],
      gp,
      cm: V,
      chi: this.chi,
      ...conservationErrors(this.v1, this.v2, a, q, m1, m2),
    };
    this.T = this.span();
    if (this.auto) {
      this.rate = this.frameSel === 'velocity' ? 1 : Math.min(5, this.T / 2.4);
      this.app.syncRate();
    }
    if (Math.abs(this.t) > this.T) this.t = -this.T;
    this.info();
    this.deflectionPlot();
  }
  /** The encounter moves up when bars or arrows need the place below it. */
  private get low(): boolean {
    return this.show.bars || this.show.mom;
  }
  /** Time before and after the contact during which both molecules stay in the picture, in ps. */
  private span(): number {
    const V = this.after.cm,
      cm = this.frameSel === 'cm';
    let T = 9;
    for (const v of [this.v1, this.v2, this.after.v1, this.after.v2])
      for (const [k, lim] of [
        [0, 6.4],
        [1, this.low ? 1.9 : 4.1],
      ]) {
        const c = Math.abs(v[k] - (cm ? V[k] : 0)) * 0.01 * U;
        if (c > 1e-6) T = Math.min(T, lim / c);
      }
    return T;
  }
  private info(): void {
    const R = this.R;
    if (!R.cr) return;
    const E = (v: Vec3, m: number) => 0.5 * m * (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) * 1e21,
      e1 = E(this.v1, this.m1),
      e2 = E(this.v2, this.m2),
      f1 = E(this.after.v1, this.m1),
      f2 = E(this.after.v2, this.m2),
      P = (i: number, a: Vec3, b: Vec3) => (this.m1 * a[i] + this.m2 * b[i]) * 1e23;
    R.cr.set(
      int(this.cr),
      `${fmt(this.cr / (Math.SQRT2 * cMean(this.g.m, 293.15)), 2)} times the mean relative speed at 20 °C`,
    );
    R.d.set(
      fmt(this.dA),
      this.model === 'LJ'
        ? 'hard-sphere value, for scale'
        : this.model === 'HS'
          ? 'the same at every speed'
          : 'smaller for faster encounters',
    );
    R.sg.set(fmt(Math.PI * this.dA ** 2));
    R.chi.set(
      `${((this.chi * 180) / Math.PI).toFixed(1).replace('-', '−')}°`,
      this.miss ? 'the molecules miss each other' : this.chi < 0 ? 'negative: attraction wins' : '',
    );
    const de = Math.abs(f2 - e2) < 1e-9 * (e1 + e2) ? 0 : f2 - e2;
    R.et.set(de ? `${fmt(de)} × 10⁻²¹ J` : '0 J', `${int((100 * de) / (e1 + e2))} % of the energy of both`);
    const row = (n: string, a: string, b: string, c: string) =>
        h('tr', null, h('td', null, n), h('td', null, a), h('td', null, b), h('td', null, c)),
      ex = (x: number) => (Math.abs(x) < 1e-17 ? '0' : fmt(x, 2)),
      // sums that vanish exactly come out as tiny remainders
      nil = (x: number) => (Math.abs(x) < 1e-9 ? 0 : x);
    this.table.replaceChildren(
      h(
        'table',
        { class: 'tab' },
        h(
          'tr',
          null,
          ['A + B', 'Before', 'After', 'Error'].map((q) => h('th', { scope: 'col' }, q)),
        ),
        row(
          'Momentum x',
          fmt(nil(P(0, this.v1, this.v2))),
          fmt(nil(P(0, this.after.v1, this.after.v2))),
          ex((P(0, this.after.v1, this.after.v2) - P(0, this.v1, this.v2)) / (Math.abs(P(0, this.v1, this.v2)) || 1)),
        ),
        row(
          'Momentum y',
          fmt(nil(P(1, this.v1, this.v2))),
          fmt(nil(P(1, this.after.v1, this.after.v2))),
          ex(P(1, this.after.v1, this.after.v2) - P(1, this.v1, this.v2)),
        ),
        row('Kinetic energy', fmt(e1 + e2, 4), fmt(f1 + f2, 4), ex(this.after.dE)),
      ),
      h(
        'p',
        { class: 'hint' },
        `Momentum in 10⁻²³ kg m/s, energy in 10⁻²¹ J, errors relative. ${this.worst.n ? `Largest error in ${int(this.worst.n)} random collisions: ${fmt(this.worst.p, 2)} in momentum, ${fmt(this.worst.e, 2)} in energy.` : ''}`,
      ),
    );
  }
  private deflectionPlot(): void {
    if (!this.pb) return;
    const mr = (this.m1 * this.m2) / (this.m1 + this.m2),
      key = [this.g.id, this.scaleD, this.cr.toFixed(0), this.ratio].join();
    const bA = this.b * this.dA;
    if (key !== this.curveKey) {
      this.curveKey = key;
      const q = LJ[this.g.id] ?? LJ.Ar,
        sig = q.sigma * this.scaleD,
        e = (0.5 * mr * this.cr ** 2) / (q.eps * KB),
        mk = (m: CollisionModel, al: number) => {
          const d = (diameterAt(m, this.g, this.cr, 293.15, mr) * this.scaleD) / A,
            x = Float64Array.from({ length: 90 }, (_, i) => (d * i) / 89);
          return { x, y: x.map((b) => (deflection(b, d, al) * 180) / Math.PI) };
        };
      const xl = Float64Array.from({ length: 46 }, (_, i) => 0.02 + i * 0.2);
      // slow pairs can orbit each other; their curve jumps and would only confuse beside the models
      this.curves = [
        { id: 'HS', name: 'HS', mark: 'line', color: C.md, ...mk('HS', 1) },
        { id: 'VHS', name: 'VHS', mark: 'line', color: C.dsmc, ...mk('VHS', 1) },
        { id: 'VSS', name: 'VSS', mark: 'line', color: C.ns, ...mk('VSS', this.g.alpha) },
        {
          id: 'LJ',
          name: 'Lennard-Jones',
          mark: 'line',
          color: C.boltz,
          x: xl,
          y: xl.map((b) => (ljTrajectory((b * A) / sig, e, 5.5).chi * 180) / Math.PI),
        },
      ];
    }
    this.pb.set(
      [
        ...this.curves
          .filter((s) => s.id !== 'LJ' || this.model === 'LJ' || this.cr > 450)
          .map((s) => ({
            ...s,
            width: s.id === this.model ? 3.2 : 1.4,
            alpha: s.id === this.model ? 1 : 0.45,
          })),
        { id: 'now', name: '', mark: 'dots', color: '#ffffff', size: 10, x: [bA], y: [(this.chi * 180) / Math.PI] },
      ],
      [{ axis: 'y', at: 0 }],
    );
  }
  private fire(n: number): void {
    this.rain = 0;
    if (this.model === 'LJ') this.setModel('HS');
    this.firing += n;
  }
  /** One random collision of the pair. */
  private draw(): void {
    const cc = sampleCosChi(this.rng, this.model === 'VSS' ? this.g.alpha : 1),
      eps = 2 * Math.PI * this.rng.next(),
      r = collide(this.v1, this.v2, this.m1, this.m2, cc, eps);
    this.worst.p = Math.max(this.worst.p, r.dP);
    this.worst.e = Math.max(this.worst.e, Math.abs(r.dE));
    this.worst.n++;
    this.outs.push({ chi: Math.acos(cc), eps });
    if (this.outs.length > 12000) this.outs.splice(0, this.outs.length - 12000);
  }
  private hist(): void {
    if (!this.ph) return;
    const n = 36,
      y = new Float64Array(n),
      x = Float64Array.from({ length: n }, (_, i) => (i + 0.5) * 5);
    for (const o of this.outs) y[Math.min(n - 1, Math.floor((o.chi * 180) / Math.PI / 5))]++;
    const N = this.outs.length || 1,
      al = this.model === 'VSS' ? this.g.alpha : 1,
      a = Float64Array.from({ length: 91 }, (_, i) => i * 2),
      law = (al: number) => a.map((q) => (chiPdf((q * Math.PI) / 180, al) * Math.PI) / 180);
    this.ph.set([
      {
        id: 'h',
        name: this.outs.length ? `${int(this.outs.length)} collisions` : 'No collisions yet',
        mark: 'bars',
        color: 'rgba(238,244,250,.7)',
        x,
        y: y.map((q) => q / N / 5),
        source: 'random draws',
      },
      ...(al === 1
        ? []
        : [
            {
              id: 'i',
              name: 'Every direction equally likely',
              mark: 'line' as const,
              color: C.md,
              width: 1.4,
              x: a,
              y: law(1),
              source: 'analytical',
            },
          ]),
      {
        id: 't',
        name: al === 1 ? 'Every direction equally likely' : `VSS, α = ${al}`,
        mark: 'line',
        color: C.boltz,
        x: a,
        y: law(al),
        source: 'analytical',
      },
    ]);
  }

  /** separation vector from molecule B to molecule A at time t (ps), in angstrom */
  private sep(t: number): V2 {
    const g = this.cr * 1e-2,
      b = this.b * this.dA,
      [ex, ey] = this.gh,
      [px, py] = this.ph2; // m/s to angstrom/ps
    if (this.lj) {
      const { path, t: ts, tMin } = this.lj,
        q = t / this.ljScale.time + tMin,
        n = ts.length;
      let x: number, y: number;
      if (q <= 0) {
        x = path[0] + (q * (this.cr * 1e-2 * this.ljScale.time)) / this.ljScale.len;
        y = path[1];
      } else if (q >= ts[n - 1]) {
        const dt = (q - ts[n - 1]) * ((this.cr * 1e-2 * this.ljScale.time) / this.ljScale.len);
        x = path[2 * n - 2] + dt * Math.cos(this.chi);
        y = path[2 * n - 1] + dt * Math.sin(this.chi);
      } else {
        let lo = 0,
          hi = n - 1;
        while (hi - lo > 1) {
          const m = (lo + hi) >> 1;
          if (ts[m] <= q) lo = m;
          else hi = m;
        }
        const f = (q - ts[lo]) / (ts[hi] - ts[lo]);
        x = path[2 * lo] + f * (path[2 * hi] - path[2 * lo]);
        y = path[2 * lo + 1] + f * (path[2 * hi + 1] - path[2 * lo + 1]);
      }
      x *= this.ljScale.len;
      y *= this.ljScale.len;
      return [x * ex + y * px, x * ey + y * py];
    }
    const s0 = this.miss ? 0 : -Math.sqrt(Math.max(0, this.dA ** 2 - b * b));
    if (t <= 0 || this.miss) {
      const s = s0 + g * t;
      return [s * ex + b * px, s * ey + b * py];
    }
    const c = Math.cos(this.chi),
      sn = Math.sin(this.chi),
      s = g * t;
    return [s0 * ex + b * px + s * (c * ex + sn * px), s0 * ey + b * py + s * (c * ey + sn * py)];
  }
  frame(dt: number): void {
    const go = this.playing && !this.app.world.travelling;
    if (this.firing > 0) {
      const n = Math.min(this.firing, 60);
      this.firing -= n;
      for (let i = 0; i < n; i++) this.draw();
      this.hist();
      if (this.firing <= 0) this.info();
    } else if (this.rain && go) {
      // slowly at first, so that single outcomes can be followed, then faster and faster
      if (this.outs.length > (this.dice ? 7 : 6)) this.rain = Math.min(1500, this.rain * Math.exp(0.95 * dt));
      this.due += this.rain * this.rate * dt;
      const n = Math.floor(this.due);
      this.due -= n;
      for (let i = 0; i < n; i++) this.draw();
      if (n) this.hist();
      if (this.outs.length >= 5000) {
        this.rain = 0;
        this.info();
      }
    }
    if (go && this.turn) this.turn += this.rate * dt;
    if (go && this.frameSel !== 'velocity') {
      if (this.t < this.T) this.t = Math.min(this.T, this.t + this.rate * dt);
      else if ((this.hold += dt) > 0.9) {
        this.hold = 0;
        if (this.show.sigma && !this.marks.some((q) => q.b === this.b))
          this.marks.push({ b: this.b, hit: !this.miss });
        this.k++;
        this.tries?.(this.k);
        this.solve();
        this.t = -this.T;
      }
    }
    this.pen.begin();
    if (this.frameSel === 'velocity') this.drawVelocity(dt);
    else this.drawSpace(dt);
    this.pen.end();
  }
  /** Plain words for everyone, the symbol in addition for students. */
  private name(plain: string, sym: string): string {
    return this.app.level.value === 1 ? plain : `${plain} ${tex(sym)}`;
  }
  private drawSpace(dt: number): void {
    const w = this.app.world,
      pen = this.pen,
      M = this.m1 + this.m2,
      lab = this.frameSel === 'lab',
      V = this.after.cm,
      oy = this.low ? 1.7 : 0,
      f1 = this.m2 / M,
      f2 = this.m1 / M,
      mid = (t: number): V2 => (lab ? [V[0] * 1e-2 * t * U, V[1] * 1e-2 * t * U + oy] : [0, oy]),
      pos = (t: number): [V2, V2] => {
        const r = this.sep(t),
          c = mid(t);
        return [
          [c[0] + f1 * r[0] * U, c[1] + f1 * r[1] * U],
          [c[0] - f2 * r[0] * U, c[1] - f2 * r[1] * U],
        ];
      },
      [p1, p2] = pos(this.t),
      after = this.t > 0 && !this.miss,
      rad = (this.dA / 2) * U,
      a = this.after,
      [ex, ey] = this.gh,
      [px, py] = this.ph2,
      b = this.b * this.dA * U,
      far = Math.max(0, Math.min(1, (this.T - Math.abs(this.t)) / (0.06 * this.T)));
    w.put(0, p1[0], p1[1], 0, rad);
    w.color(0, cA);
    w.put(1, p2[0], p2[1], 0, rad);
    w.color(1, cB);
    w.commit(dt, 2);
    w.ghost.commit(0);
    if (!w.travelling) {
      pen.text('A', 'A', [p1[0], p1[1], rad], 'dark b');
      pen.text('B', 'B', [p2[0], p2[1], rad], 'dark b');
    }
    // the way that they have come
    const n = 90,
      n1 = Math.max(1, Math.round((n * (this.t + this.T)) / (2 * this.T)));
    let q0 = pos(-this.T);
    for (let i = 1; i <= n1; i++) {
      const q = pos(-this.T + ((this.t + this.T) * i) / n1);
      w.lines.add(q0[0][0], q0[0][1], 0, q[0][0], q[0][1], 0, cA, 0.8, 0.8, 1.8);
      w.lines.add(q0[1][0], q0[1][1], 0, q[1][0], q[1][1], 0, cB, 0.8, 0.8, 1.8);
      q0 = q;
    }
    // velocities at the molecules
    const F = (this.low ? 2.1 : 3.4) / Math.max(400, this.s1, this.s2, this.cr * 0.5);
    if (this.show.vec) {
      const put = (k: string, p: V2, v: Vec3, c: number[], sym: string) => {
        const u: V2 = lab ? [v[0], v[1]] : [v[0] - V[0], v[1] - V[1]],
          s = Math.hypot(u[0], u[1]);
        if (s < 1) {
          pen.text(k, 'at rest', [p[0], p[1] - rad, 0], 'num', { dy: 14 });
          return;
        }
        const e: P3 = [p[0] + u[0] * F, p[1] + u[1] * F, 0];
        pen.arrow([p[0], p[1], 0], e, c, 1, 3.4, 15);
        pen.text(k, this.name(`${int(s)} m/s`, sym), e, 'num', {
          dx: 26 * (u[0] / s),
          dy: Math.abs(u[1] / s) > 0.45 ? -14 * Math.sign(u[1]) : -15,
        });
      };
      put('v1', p1, after ? a.v1 : this.v1, cA, lab ? (after ? "\\mathbf v_1'" : '\\mathbf v_1') : '');
      put('v2', p2, after ? a.v2 : this.v2, cB, lab ? (after ? "\\mathbf v_2'" : '\\mathbf v_2') : '');
    }
    if (this.t > 0 && !this.miss && !this.lj) {
      // a short flash at the point of contact
      const u = this.t / Math.max(0.05, this.rate) / 0.45;
      if (u < 1) {
        const [c1, c2] = pos(0);
        pen.ring([(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, rad], 0.3 + 1.1 * u, INK, 1 - u, 2.4);
      }
    }
    if (this.show.cm) {
      const c = mid(this.t);
      for (const s of [-1, 1])
        pen.line([c[0] - 0.2, c[1] - 0.2 * s, rad], [c[0] + 0.2, c[1] + 0.2 * s, rad], cV, 1, 2.6);
      pen.text('mid', this.name('the middle', '\\mathbf V'), [c[0], c[1] - 0.35, 0], '', { dy: 12 });
      if (lab) {
        const c0 = mid(-this.T);
        pen.line([c0[0], c0[1], 0], [c[0], c[1], 0], cV, 0.8, 1.6);
      }
      pen.text('from', `<b>${lab ? 'Seen from outside' : 'Seen from the middle'}</b>`, [0, 4.7, 0], 'big');
    }
    if (this.show.imp) {
      // the paths without a collision; for crossing paths they are drawn along the relative velocity
      const c = mid(this.t),
        o1: V2 = [c[0] + f1 * b * px, c[1] + f1 * b * py],
        o2: V2 = [c[0] - f2 * b * px, c[1] - f2 * b * py],
        L = 7.2;
      pen.dash([o1[0] - L * ex, o1[1] - L * ey, 0], [o1[0] + L * ex, o1[1] + L * ey, 0], cA, 0.75, 1.3);
      pen.dash([o2[0] - L * ex, o2[1] - L * ey, 0], [o2[0] + L * ex, o2[1] + L * ey, 0], cB, 0.75, 1.3);
      const at = -4.9,
        u: P3 = [o1[0] + at * ex, o1[1] + at * ey, 0],
        v: P3 = [o2[0] + at * ex, o2[1] + at * ey, 0],
        gap = this.b * this.dA;
      if (b > 0.7) {
        pen.arrow([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, 0], u, INK, 1, 1.6, 9);
        pen.arrow([(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, 0], v, INK, 1, 1.6, 9);
      } else if (b > 0.02) pen.line(u, v, INK, 1, 1.8);
      const words =
        this.b < 0.02
          ? '<b>head-on</b>'
          : `<b>${fmt(gap, 2)} Å</b> off-centre${this.miss && !this.lj ? ', a miss' : ''}`;
      pen.text('b', this.name(words, 'b'), [Math.min(u[0], v[0]) - 0.1, Math.min(u[1], v[1]), 0], '', {
        align: 'l',
        dy: 20,
      });
    }
    this.disc.visible = this.show.sigma && this.model !== 'LJ';
    if (this.disc.visible) this.drawTarget(p1, p2, after);
    if (this.show.size) {
      const c: P3 = [p2[0], p2[1] + rad + 0.35, 0];
      pen.arrow([c[0], c[1], 0], [c[0] - rad, c[1], 0], INK, 1, 1.8, 9);
      pen.arrow([c[0], c[1], 0], [c[0] + rad, c[1], 0], INK, 1, 1.8, 9);
      pen.text('size', `<b>${this.dA.toFixed(1)} Å</b> across`, c, 'num', { dy: -14 });
      pen.text('fast', `They meet at <b>${int(this.cr)} m/s</b>`, [0, -4.3, 0], 'big');
    }
    if (this.show.angle && !lab && (after || (this.miss && this.t > 0))) {
      const O: P3 = [0, oy, 0],
        L = 5.4,
        c = Math.cos(this.chi),
        s = Math.sin(this.chi),
        d1: V2 = [c * ex + s * px, c * ey + s * py];
      pen.dash([-L * ex, oy - L * ey, 0], [L * ex, oy + L * ey, 0], LINE, 0.9, 1.4);
      pen.dash([-L * d1[0], oy - L * d1[1], 0], [L * d1[0], oy + L * d1[1], 0], INK, 0.9, 1.4);
      const r = 1.7,
        arc: P3[] = [];
      for (let i = 0; i <= 28; i++) {
        const x = (this.chi * i) / 28;
        arc.push([
          O[0] + r * (Math.cos(x) * ex + Math.sin(x) * px),
          O[1] + r * (Math.cos(x) * ey + Math.sin(x) * py),
          0.05,
        ]);
      }
      pen.path(arc, INK, 1, 2.4);
      const x = this.chi / 2;
      pen.text(
        'chi',
        `<b>turned by ${int((Math.abs(this.chi) * 180) / Math.PI)}°</b>${this.app.level.value === 1 ? '' : ` ${tex('\\chi')}`}`,
        [
          O[0] + (r + 0.3) * (Math.cos(x) * ex + Math.sin(x) * px),
          O[1] + (r + 0.3) * (Math.cos(x) * ey + Math.sin(x) * py),
          0.05,
        ],
        'num',
        { align: 'l', dx: 4, dy: -6 },
      );
    }
    if (this.show.bars) this.drawBars(after, far);
    if (this.show.mom) this.drawMomentum(after);
    this.setBadge(
      this.model === 'VSS' && this.after.chi > 0
        ? '**Two atoms, drawn to scale.** The outgoing direction follows the VSS law, not the contact of the spheres.'
        : '**Two atoms, drawn to scale.** 1 Å is 10⁻¹⁰ m.',
    );
  }
  /** The disc around B through which the centre of A must aim, with the marks of earlier tries. */
  private drawTarget(p1: V2, p2: V2, after: boolean): void {
    const pen = this.pen,
      [ex, ey] = this.gh,
      [px, py] = this.ph2,
      R = this.dA * U,
      b = this.b * R,
      at = (y: number, z: number): P3 => [p2[0] + y * px, p2[1] + y * py, z];
    this.disc.position.set(p2[0], p2[1], 0);
    this.disc.scale.setScalar(R);
    this.disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(ex, ey, 0));
    const ring: P3[] = [];
    for (let i = 0; i <= 72; i++) ring.push(at(R * Math.cos((i / 72) * 6.2832), R * Math.sin((i / 72) * 6.2832)));
    pen.path(ring, INK, 0.9, 1.8, pen.lines);
    const cross = (p: P3, c: number[], al: number, s = 0.16) => {
      pen.line([p[0], p[1] - s, p[2] - s], [p[0], p[1] + s, p[2] + s], c, al, 2.4);
      pen.line([p[0], p[1] - s, p[2] + s], [p[0], p[1] + s, p[2] - s], c, al, 2.4);
    };
    for (const q of this.marks) cross(at(q.b * R, 0), q.hit ? cA : [0.6, 0.68, 0.78], 0.75);
    if (!after) {
      // where the centre of A is aimed at
      const goal = at(b, 0);
      if (this.t <= 0) pen.dash([p1[0], p1[1], 0], goal, cA, 0.9, 1.6);
      cross(goal, cA, 1, 0.2);
      pen.text('aim', `<b>${this.miss ? 'passes outside: a miss' : 'inside: a hit'}</b>`, goal, '', {
        align: 'l',
        dx: this.app.narrow ? 52 : 74,
        dy: 0,
      });
    }
    pen.text('disc', this.name('the target', '\\sigma_T=\\pi d^2'), at(-R, 0), '', { dy: 16 });
  }
  /** Who has which part of the kinetic energy, before and after. */
  private drawBars(after: boolean, far: number): void {
    const pen = this.pen,
      E = (v: Vec3, m: number) => m * (v[0] ** 2 + v[1] ** 2),
      e1 = E(this.v1, this.m1),
      e2 = E(this.v2, this.m2),
      s = e1 / (e1 + e2),
      s1 = E(this.after.v1, this.m1) / (e1 + e2),
      grown = after ? Math.min(1, this.t / Math.max(0.05, this.rate) / 0.5) : 0,
      x0 = -4.6,
      L = 9.6,
      few = this.app.narrow ? 0.2 : 0.11,
      bar = (k: string, y: number, q: number, al: number) => {
        const u = x0 + L * q;
        if (q > 0.002) pen.line([x0, y, 0], [u, y, 0], cA, al, 20);
        if (q < 0.998) pen.line([u, y, 0], [x0 + L, y, 0], cB, al, 20);
        if (q > few) pen.text(`${k}a`, `A ${int(100 * q)} %`, [x0 + (L * q) / 2, y, 0], 'dark b');
        if (q < 1 - few) pen.text(`${k}b`, `B ${int(100 * (1 - q))} %`, [u + (L * (1 - q)) / 2, y, 0], 'dark b');
      };
    void far;
    pen.text('e0', '<b>Energy before</b>', [x0, -2.05, 0], '', { align: 'l', dy: -4 });
    bar('b0', -2.75, s, 0.95);
    pen.text('e1', '<b>Energy after</b>', [x0, -3.65, 0], '', { align: 'l', dy: -4 });
    if (grown) bar('b1', -4.35, s + (s1 - s) * grown, 0.95);
    else pen.rect(x0, -4.6, x0 + L, -4.1, 0, LINE, 0.6, 1.2);
  }
  /** Momentum arrows head to tail: two ways to the same point. */
  private drawMomentum(after: boolean): void {
    const pen = this.pen,
      p1: V2 = [this.m1 * this.v1[0], this.m1 * this.v1[1]],
      q1: V2 = [this.m1 * this.after.v1[0], this.m1 * this.after.v1[1]],
      sum: V2 = [p1[0] + this.m2 * this.v2[0], p1[1] + this.m2 * this.v2[1]],
      ys = [0, p1[1], sum[1], q1[1]],
      xs = [0, p1[0], sum[0], q1[0]],
      f = Math.min(
        2.9 / Math.max(1e-30, Math.max(...ys) - Math.min(...ys)),
        8 / Math.max(1e-30, Math.max(...xs) - Math.min(...xs)),
      ),
      ox = -((Math.max(...xs) + Math.min(...xs)) / 2) * f + 0.6,
      oy = -4.6 - Math.min(...ys) * f,
      P = (v: V2): P3 => [ox + v[0] * f, oy + v[1] * f, 0],
      O = P([0, 0]),
      E = P(sum),
      k = after ? 0.4 : 1;
    pen.arrow(O, P(p1), cA, k, 3, 13);
    pen.arrow(P(p1), E, cB, k, 3, 13);
    const m = (a: P3, b: P3): P3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0];
    if (after) {
      pen.arrow(O, P(q1), cA, 1, 3.6, 14);
      pen.arrow(P(q1), E, cB, 1, 3.6, 14);
      pen.text('ma1', 'A after', m(O, P(q1)), 'num', { dx: -6, dy: -12, align: 'r' });
      pen.text('mb1', 'B after', m(P(q1), E), 'num', { dx: 8, dy: -10, align: 'l' });
    }
    pen.text('ma', 'A before', m(O, P(p1)), after ? 'num dim' : 'num', { dy: 14 });
    pen.text('mb', 'B before', m(P(p1), E), after ? 'num dim' : 'num', { dx: 10, dy: 4, align: 'l' });
    pen.dash(O, E, INK, 0.9, 1.6);
    pen.ring([E[0], E[1], 0], 0.12, INK, 1, 3.2);
    pen.text('ms', '<b>the same sum</b>', E, '', { dx: 12, dy: -12, align: 'l' });
    pen.text('m0', 'start', O, 'dim', { dx: -9, align: 'r' });
  }
  private lastB = '';
  private setBadge(t: string, kind: 'molecule' | 'illustration' = 'molecule'): void {
    if (t !== this.lastB) {
      this.lastB = t;
      this.badge = { kind, text: t };
      this.app.setBadge(this.badge);
    }
  }
  private drawVelocity(dt: number): void {
    const w = this.app.world,
      pen = this.pen,
      F = 7.4 / Math.max(300, this.cr),
      M = this.m1 + this.m2,
      V = this.after.cm,
      O: P3 = [-V[0] * F, -V[1] * F, 0],
      a = this.after,
      r1 = (this.m2 / M) * this.cr * F,
      r2 = (this.m1 / M) * this.cr * F,
      [ex, ey] = this.gh,
      [px, py] = this.ph2,
      dir = (chi: number, eps: number): P3 => {
        const c = Math.cos(chi),
          s = Math.sin(chi),
          ce = Math.cos(eps),
          se = Math.sin(eps);
        return [c * ex + s * ce * px, c * ey + s * ce * py, s * se];
      };
    this.disc.visible = false;
    const ball = (r: number, c: ArrayLike<number>, al: number) => {
      for (let k = 0; k < 3; k++) {
        const p: P3[] = [];
        for (let i = 0; i <= 72; i++) {
          const s = (i / 72) * 6.2832,
            x = r * Math.cos(s),
            y = r * Math.sin(s);
          p.push(k === 0 ? [x, y, 0] : k === 1 ? [x, 0, y] : [0, x, y]);
        }
        pen.path(p, c, al, 1.2, pen.lines);
      }
    };
    const same = Math.abs(r1 - r2) < 0.05;
    ball(r1, same ? LINE : cA, 0.6);
    if (!same) ball(r2, cB, 0.6);
    const L = 4.75;
    pen.text('vx', 'flies right', [L, 0, 0], 'ax');
    pen.text('vX', 'flies left', [-L, 0, 0], 'ax');
    pen.text('vy', 'flies up', [0, 4.25, 0], 'ax');
    pen.text('vz', 'flies towards you', [0, 0, 4.4], 'ax', { dy: 8 });
    // before the collision
    const tipA: P3 = [O[0] + this.v1[0] * F, O[1] + this.v1[1] * F, 0],
      tipB: P3 = [O[0] + this.v2[0] * F, O[1] + this.v2[1] * F, 0];
    pen.arrow(O, tipA, cA, 0.95, 3, 14);
    pen.arrow(O, tipB, cB, 0.95, 3, 14);
    pen.text('ta', 'A before', tipA, 'num', { dy: 17, dx: -14 });
    pen.text('tb', 'B before', tipB, 'num', { dy: 17, dx: 14 });
    if (Math.hypot(V[0], V[1]) * F > 0.15) {
      pen.arrow(O, [0, 0, 0], cV, 1, 2.4, 11);
      pen.text('V', this.name('the middle', '\\mathbf V'), [0, 0, 0], '', { dy: 14 });
    }
    let u: P3 | null = null;
    if (this.turn) {
      // the outcome wanders over the sphere
      const at = (t: number) => dir(1.35 + 0.95 * Math.sin(0.62 * t), 0.5 + 0.8 * t);
      u = at(this.turn);
      const p: P3[] = [],
        q: P3[] = [];
      for (let i = 0; i <= 150; i++) {
        const t = this.turn - (150 - i) * 0.045;
        if (t < 0) continue;
        const d = at(t);
        p.push([r1 * d[0], r1 * d[1], r1 * d[2]]);
        q.push([-r2 * d[0], -r2 * d[1], -r2 * d[2]]);
      }
      pen.path(p, cA, 0.75, 1.8, pen.lines);
      pen.path(q, cB, 0.75, 1.8, pen.lines);
    } else if (this.app.topicId !== 'chance') {
      const g = Math.hypot(...a.gp);
      u = [a.gp[0] / g, a.gp[1] / g, 0];
    } else if (this.outs.length && this.outs.length < 26) {
      const o = this.outs[this.outs.length - 1];
      u = dir(o.chi, o.eps);
      if (this.dice && this.outs.length < 14) {
        const al = this.model === 'VSS' ? this.g.alpha : 1,
          deg = (q: number) => `${int((q * 180) / Math.PI)}°`,
          arc: P3[] = [];
        for (let i = 0; i <= 30; i++) {
          const d = dir((o.chi * i) / 30, o.eps);
          arc.push([r1 * d[0], r1 * d[1], r1 * d[2]]);
        }
        pen.path(arc, INK, 0.95, 2);
        pen.text(
          'r1',
          `First random number <b>${Math.pow((1 + Math.cos(o.chi)) / 2, al).toFixed(2)}</b>: turned by <b>${deg(o.chi)}</b>`,
          [0, -4.35, 0],
          'num',
        );
        pen.text(
          'r2',
          `Second random number <b>${(o.eps / (2 * Math.PI)).toFixed(2)}</b>: to the side at <b>${deg(o.eps)}</b>`,
          [0, -4.35, 0],
          'num',
          { dy: 20 },
        );
      }
    }
    if (u) {
      const eA: P3 = [r1 * u[0], r1 * u[1], r1 * u[2]],
        eB: P3 = [-r2 * u[0], -r2 * u[1], -r2 * u[2]];
      pen.arrow(O, eA, cA, 1, 3.6, 16);
      pen.arrow(O, eB, cB, 1, 3.6, 16);
      pen.text('ua', '<b>A after</b>', eA, 'num', { dy: -15 });
      pen.text('ub', '<b>B after</b>', eB, 'num', { dy: 16 });
    }
    let n = 0;
    const few = this.outs.length < 60 ? 0.09 : 0.055;
    for (const o of this.outs.slice(-5000)) {
      const d = dir(o.chi, o.eps);
      w.put(n, r1 * d[0], r1 * d[1], r1 * d[2], few);
      w.color(n++, cA, 1);
      w.put(n, -r2 * d[0], -r2 * d[1], -r2 * d[2], few);
      w.color(n++, cB, 1);
    }
    w.commit(dt, n);
    w.ghost.commit(0);
    this.setBadge(
      this.outs.length
        ? '**Each dot is the velocity of one atom after one random collision.** Directions here are directions of flight, not places.'
        : '**This is a map of velocities.** Arrows are velocities. The sphere holds every outcome that conserves momentum and energy.',
      'illustration',
    );
  }
  parameters() {
    return {
      gas: this.g.name,
      model: this.model,
      b_over_d: this.b,
      diameter_angstrom: this.dA,
      mass_ratio: this.ratio,
      v1_m_s: this.s1,
      v2_m_s: this.s2,
      angle_deg: (this.th * 180) / Math.PI,
      chi_deg: (this.chi * 180) / Math.PI,
      momentum_error: this.after.dP,
      energy_error: this.after.dE,
    };
  }
}
