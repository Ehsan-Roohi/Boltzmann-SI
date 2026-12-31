/** Chapter 1. The air around you: a continuous zoom from a room to single molecules. */
import * as THREE from 'three';
import { Chapter, type Region, type Topic, type TourStep } from '../app/chapter';
import { Pen, INK } from '../app/pen';
import { GasBox } from '../app/gasbox';
import { Cloud, SHARED } from '../engine/cloud';
import { Room, ROOM } from '../engine/room';
import { REDUCED } from '../engine/rig';
import { C, SPEED, speciesRGB } from '../engine/colors';
import { button, buttons, group, only, readout, slider, toggle, type Control, type Readout } from '../ui/controls';
import { eng, fmt, h, int, sup } from '../ui/dom';
import { excludedVolume } from './excludedVolume';
import { rich } from '../ui/tex';
import { ATM, KB, meanSpacing } from '../physics/constants';
import { cMean } from '../physics/gases';
import type { LabelHandle } from '../engine/stage';
import type { App } from '../app/app';
import { Rng } from '../physics/rng';

const TOP = 0.49,
  BOTTOM = -9.32,
  NDOT = 4200; // log10 of the picture height in metres
const MARKS: [number, string][] = [
  [0.3, 'The room'],
  [-2, 'One centimetre'],
  [-4.35, 'A pollen grain, 30 µm'],
  [-6.27, 'Green light, 0.54 µm'],
  [-7.18, 'Mean free path, 66 nm'],
  [-8.46, 'Molecular spacing, 3.4 nm'],
  [-9.2, 'One molecule'],
];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const OBJ_V =
  'in vec3 position; in vec3 normal; uniform mat4 modelViewMatrix, projectionMatrix; uniform mat3 normalMatrix; out vec3 vN, vP; void main(){ vN = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.); vP = m.xyz; gl_Position = projectionMatrix * m; }';
const OBJ_F =
  'precision highp float; in vec3 vN, vP; uniform vec3 uCol, uSunC, uAmb; uniform float uA, uSoft; out vec4 o; void main(){ vec3 n = normalize(vN), v = normalize(-vP); if (dot(n, v) < 0.) n = -n; float d = max(dot(n, normalize(vec3(-.55, .62, .35))), 0.); float w = max(0., dot(n, normalize(vec3(-.55, .62, .35))) * .5 + .5); float rim = pow(1. - max(dot(n, v), 0.), 2.5); vec3 c = uCol * (uAmb * (.55 + .45 * n.y) + uSunC * mix(d, w * w, uSoft)) + uSunC * rim * .16; o = vec4(c, uA); }';

/** The explanations. Each step travels to its scale and switches on what it talks about. */
const TOPICS = (c: AirChapter): Topic[] => [
  {
    id: 'zoom',
    name: 'From the room to a molecule',
    title: 'The air around you',
    steps: [
      {
        title: 'An empty room?',
        say: 'The air of this room looks empty and still. It is neither. At **20 °C** and **1 atm**, this **90 m³** room holds about $2.25\\times10^{27}$ air molecules, all in motion. Press **Next** to zoom into the sunbeam. You can also scroll, pinch, or drag the scale beside the picture.',
        more: 'The **ideal gas law** gives the number of molecules per unit volume: $n=N/V=p/(k_{\\mathrm B}T)$, where $k_{\\mathrm B}$ is the Boltzmann constant and $T$ is the absolute temperature. At 293.15 K and 1 atm, $n\\approx2.50\\times10^{25}\\,\\mathrm{m}^{-3}$.',
        do: () => c.go(TOP, 3),
        pose: { yaw: 0.915, pitch: 0.104 },
      },
      {
        title: 'A grain of pollen',
        say: 'As you zoom into the sunbeam, the dust you see is illustrative. The specks are much larger than individual air molecules.\n\nThe picture is now a tenth of a millimetre high. The round grain is pollen, 30 micrometres across, less than half as wide as a hair. It looks like nothing, and yet the air that would fit into its place contains 350 billion molecules.',
        do: () => c.go(-4, 4),
      },
      {
        title: 'Air at the nanoscale',
        say: 'At this magnification, the full height of the field of view is **500 nm**, about one wavelength of green light. The green bar is 100 nm long. The large grey spheres are soot particles, about 30 nm in diameter, formed when fuel burns incompletely.\n\nAn ordinary light microscope cannot resolve individual air molecules. From here on, what you see is the result of **computer calculations**. Each tiny blue dot represents many air molecules. The dots are placed at random to show how the molecules are distributed in space. At this scale, each dot represents about 6,400 air molecules at 20 °C and 1 atm.',
        do: () => c.go(Math.log10(500e-9), 4),
      },
      {
        title: 'Every sphere is a molecule',
        say: 'In the previous view, each blue dot represented about 6,400 air molecules at 20 °C and 1 atm. Now we have zoomed in far enough for each sphere to represent just **one molecule**.\n\nBlue spheres represent [[#9db8f2|nitrogen]] molecules (N₂), pink spheres represent [[#f2868b|oxygen]] molecules (O₂), and green spheres represent [[#8fe0b0|argon]] atoms (Ar).\n\nThe computer tracks each molecule individually, using distances and speeds consistent with real air under these conditions. The molecules are drawn slightly larger than their actual size to make them easier to see.',
        more: 'This simulation uses the **hard-sphere model**. Real molecules have no sharply defined boundary, so the effective collision diameter is chosen to reproduce the measured viscosity of the gas.\n\nFor hard spheres, the effective collision diameter is given by$$d^2=\\frac{5}{16\\mu}\\sqrt{\\frac{m k_B T}{\\pi}}$$Here $d$ is the effective collision diameter, $m$ the mass of one molecule, $k_B$ the Boltzmann constant, $T$ the absolute temperature and $\\mu$ the dynamic viscosity of the gas.\n\nThe effective collision diameter depends on the collision model. Different models may require different diameters to reproduce the same viscosity.',
        advancedNote: {
          title: 'Event-driven molecular dynamics (EDMD)',
          text: 'The computer uses event-driven molecular dynamics to track the molecules. Between collisions, each molecule travels in a straight line at constant velocity. The computer calculates when the next collision will occur, then updates the velocities of the colliding molecules using conservation of momentum and energy.',
        },
        do: () => c.go(-7.12, 4),
      },
      {
        title: 'One molecule',
        say: 'A nitrogen molecule consists of two atoms about one tenth of a nanometre ($10^{-10}$ m) apart. As the molecule travels, it spins about a trillion times per second.\n\nFrom the room to this view, we have zoomed in by a factor of more than a billion. An orange magnified as much as this molecule would be about the size of the Earth.',
        more: 'We use van der Waals radii to draw the two atoms of each diatomic molecule. The computer randomly samples each molecule’s rotation speed from a distribution determined by the gas temperature and the molecule’s moment of inertia.\n\nFor collision calculations, the model treats each molecule as a smooth, hard sphere. The rotation you see is for display only and has no effect on the outcome of collisions. This simulation does not model energy exchange between translational and rotational degrees of freedom.',
        do: () => {
          c.view({ calm: true });
          c.go(-8.92, 4);
        },
      },
    ],
  },
  {
    id: 'empty',
    name: 'How empty?',
    title: 'How empty is a gas?',
    steps: [
      {
        title: 'How far apart are molecules?',
        say: 'The white lines show the distances from the centre of one molecule to the centres of up to five nearby molecules. These distances differ because the molecules are scattered irregularly through space.\n\nImagine dividing the gas volume into as many equal cubes as there are molecules. At 20 °C and 1 atm, each cube would have sides about **3.42 nm** long. We call this length the **characteristic intermolecular spacing**.\n\nThis is about nine times the effective collision diameter of a nitrogen molecule. Most of the gas volume is empty space.',
        more: 'The volume per molecule is $V/N$. Its cube root gives the characteristic spacing:$$\\delta=(V/N)^{1/3}=n^{-1/3}=\\left(\\frac{k_BT}{p}\\right)^{1/3}$$Here $V$ is the gas volume, $N$ the number of molecules and $n=N/V$ the number density. The last equality follows from the ideal gas law, $pV=Nk_BT$.\n\nIncreasing pressure at constant temperature reduces this spacing. Raising temperature at constant pressure increases it.\n\n**Note:** This characteristic length need not equal the actual distance to the nearest neighbour.',
        do: () => {
          c.view({ dist: true, calm: true });
          c.go(c.close, 3);
        },
      },
      {
        title: 'How much space do the molecules themselves occupy?',
        say: 'This cube represents a tiny sample of air from the **90 m³ room** at the start of the chapter. To see how much empty space lies between molecules, we have gathered them into one corner of the cube and packed them tightly together, like oranges.\n\nAt 20 °C and 1 atm, the molecules together occupy less than one thousandth of the gas volume. In other words, **more than 99.9% of the gas volume is empty space**.\n\nNow imagine packing all the air molecules in that same 90 m³ room the same way. They would all fit into a cube just **43 cm** on each side!',
        more: 'For a hard sphere of diameter $d$, the radius is $d/2$. Its volume is$$V_m=\\frac43\\pi\\left(\\frac d2\\right)^3=\\frac{\\pi d^3}{6}$$For $N$ identical spheres in volume $V$, divide their total volume by $V$ to find the occupied fraction:$$\\phi=\\frac{NV_m}{V}=\\frac{n\\pi d^3}{6}=\\frac{\\pi}{6}\\left(\\frac{d}{\\delta}\\right)^3$$The last step uses $n=\\delta^{-3}$. For air, the panel adds up the sphere volumes for each gas species. The occupied fraction counts only the spheres, excluding the gaps between them.',
        advancedNote: {
          title: 'What is excluded volume?',
          illustration: excludedVolume,
          text: 'The blue and orange spheres each have diameter $d$. Their centres cannot get closer than $d$. At contact, the orange centre lies on the boundary of the transparent sphere. Its interior is off limits to the **centre** of the orange sphere.\n\nThe forbidden region has twice the radius of one molecule, so its volume is eight times as large:$$V_{\\rm pair}=\\frac43\\pi d^3=8V_m$$Each pair must be counted only once. Sharing this contribution between two molecules gives$$b_1=\\frac12V_{\\rm pair}=4V_m$$For a dilute gas of identical hard spheres, the molar van der Waals parameter is $b=N_A b_1=4N_A V_m$, where $N_A$ is the Avogadro constant. The corresponding dilute-gas fraction is $nb_1=4\\phi$.',
        },
        do: () => c.view({ pack: true }),
      },
      {
        title: 'Effect of pressure and temperature on molecular behaviour',
        say: '**Higher pressure at constant temperature**\n\nMore molecules occupy each unit of volume, so their characteristic spacing decreases. They travel shorter distances between collisions and collide more often. Their mean speed stays the same.\n\n**Higher temperature at constant pressure**\n\nMolecules move faster, but there are fewer of them per unit volume. With more space between them, they travel farther between collisions. In this model, the collision frequency per molecule decreases.\n\nThe pressure and temperature sliders update the gas properties and the molecular motion together.',
        more: 'At constant temperature, increasing the pressure puts more collision partners in the path of each nitrogen molecule. The molecules collide more often even though their mean speed stays the same.\n\nAt constant pressure, heating the air reduces the number of molecules per unit volume. The effective collision diameters also decrease, so a nitrogen molecule is less likely to hit another molecule over a given distance. Its mean free path grows faster than its mean speed, so it collides less often.',
        do: () => c.go(-7.4, 2.5),
      },
    ],
  },
  {
    id: 'motion',
    name: 'Motion',
    title: 'They never rest',
    steps: [
      {
        title: 'How fast do they fly?',
        say: 'The tails show the velocities: [[#45bfe6|slow]], [[#f4f1e8|average]] and [[#ffb23e|fast]]. The mean speed of nitrogen is 470 metres per second, faster than sound. You see it in extreme slow motion: the scale below tells how little time passes in one second of the film.',
        more: 'The mean speed is $\\bar c=\\sqrt{8kT/\\pi m}$. Heavy molecules are slower than light ones at the same temperature.',
        do: () => {
          c.view({ v: true, calm: true });
          c.go(-7.55, 3);
        },
      },
      {
        title: 'They collide all the time',
        say: 'Each flash is a collision. A single molecule has about seven billion of them per second. That is why a smell does not cross a room at once, although its molecules are faster than a jet plane: every collision sends them in a new direction.',
        do: () => c.go(-7.3, 2.5),
      },
      {
        title: 'Three lengths',
        say: 'At 20 °C and 1 atm, the effective collision diameter of nitrogen is about 0.37 nm. The characteristic intermolecular spacing is 3.42 nm, about nine times that diameter. Between collisions a molecule travels about 66 nm on average. This average distance is called the **mean free path**. Much of what follows depends on it.',
        more: 'Because the three are so different, two molecules meet now and then, and three hardly ever. This is what makes a gas a gas.',
        deep: 'For hard spheres $\\lambda=1/(\\sqrt2\\,\\pi d^2n)$. The mean free path is inversely proportional to the density. At constant density it does not depend on temperature.',
        do: () => {
          c.view({ rule: true, calm: true });
          c.go(c.across(66e-9), 2.5);
        },
      },
    ],
  },
  {
    id: 'mix',
    name: 'Three gases',
    title: 'Three gases in one box',
    steps: [
      {
        title: 'Each gas has the whole box',
        say: 'The same molecules at the same instant, but each gas is drawn in a box of its own: [[#9db8f2|nitrogen]] 78 %, [[#f2868b|oxygen]] 21 %, [[#8fe0b0|argon]] 1 %. Each gas fills the whole box as if the others were not there, and each adds its share to the pressure.',
        more: 'This is Dalton’s law, $p=\\sum_i p_i$ with $p_i=n_ikT$. Water vapour, carbon dioxide (0.04 %) and other traces are left out.',
        do: () => c.view({ apart: true }),
      },
    ],
  },
];
/** What a step switches on; everything else is off. */
interface AirView {
  v?: boolean;
  dist?: boolean;
  pack?: boolean;
  rule?: boolean;
  apart?: boolean;
  /** no flashes at the collisions */
  calm?: boolean;
}

/** Chapter 1: from a sunlit room to a single molecule in one uninterrupted zoom. */
export class AirChapter extends Chapter {
  readonly id = 'air';
  readonly immersed = true;
  readonly title = 'The air around you';
  readonly short = 'Air';
  readonly blurb =
    'Start in a quiet room and keep zooming, through dust and past the limit of light, until single molecules of nitrogen, oxygen and argon come into view.';
  readonly story = { 1: '', 2: '', 3: '' };
  topics = TOPICS(this);
  static room: Room | null = null;
  static loading: Promise<void> | null = null;
  static load(app: App, progress: (p: number) => void): Promise<void> {
    if (!AirChapter.loading) {
      const r = (AirChapter.room = new Room());
      const small = app.stage.quality.name === 'low' || app.stage.quality.name === 'medium';
      r.steps = small ? 16 : 32;
      r.scale = app.stage.quality.name === 'low' ? 0.7 : 1;
      AirChapter.loading = r.load('./room/', small, progress);
    }
    return AirChapter.loading;
  }

  lead = 150;
  z = TOP;
  private zt = TOP;
  private gas!: GasBox;
  private T = 293.15;
  private p = ATM;
  private k = 0;
  private factor = 1;
  private playing = true;
  private dots!: Cloud;
  private sample!: LabelHandle;
  private scaleBar!: LabelHandle;
  private dotSeed!: Float32Array;
  private micro = new THREE.Group();
  private objs: {
    o: THREE.Object3D;
    at: THREE.Vector3;
    size: number;
    label: LabelHandle;
    mats: THREE.RawShaderMaterial[];
    dy: number;
  }[] = [];
  private images: THREE.Mesh[] = [];
  private axis!: Float32Array;
  private spin!: Float32Array;
  private seen!: Uint32Array;
  private R: Record<string, Readout> = {};
  private ruler!: HTMLElement;
  private knob!: HTMLElement;
  private now!: HTMLElement;
  private show = { N2: true, O2: true, Ar: true, v: false, dist: false, hit: true };
  private layers: Partial<Record<string, { set: (v: boolean, silent?: boolean) => void }>> = {};
  /** the three lengths of the gas drawn to scale */
  private rule = false;
  private pen!: Pen;
  private pack = 0;
  private packing = false;
  private packPos!: Float32Array;
  private packInfo = { side: 0, frac: 0, solid: 0 };
  private labels: Record<string, LabelHandle> = {};
  private frameN = 0;
  private intro: { t: number; T: number; done: () => void } | null = null;
  private stood = 1;
  private lastBadge = '';
  private cT!: Control;
  private cP!: Control;
  private flash: { i: number; j: number; t: number }[] = [];
  private rng = new Rng(9);
  private gatherControls!: HTMLElement;
  private nitrogenPanel!: HTMLElement;
  private packBtn!: HTMLButtonElement;
  private drag = false;

  private get showSpeed(): boolean {
    return this.z < -6.55 && this.pack === 0;
  }
  transport = {
    showRate: () => this.showSpeed,
    playing: () => this.playing,
    toggle: () => {
      this.playing = !this.playing;
    },
    rate: {
      min: 0.1,
      max: 10,
      get: () => this.factor,
      set: (v: number) => {
        this.factor = v;
      },
      label: () => {
        const amount = String(Number(this.ps().toPrecision(3)));
        return `1 second on screen = ${amount} ${Number(amount) === 1 ? 'picosecond' : 'picoseconds'} of molecular motion`;
      },
    },
  };
  tour: TourStep[] = [
    {
      say: 'A room of ninety cubic metres, at 20 degrees Celsius and normal pressure. It holds about 2 × 10²⁷ molecules of air. We go down into the sunbeam.',
      do: () => this.app.openTopic('zoom', 0),
      pose: { yaw: 0.915, pitch: 0.104 },
    },
    {
      say: 'A pollen grain, thirty micrometres across. The room behind it is out of focus, as it would be under a microscope.',
      do: () => this.app.openTopic('zoom', 1),
    },
    {
      say: 'The large grey spheres are soot. The small blue dots represent the surrounding air. The ring marks one example.',
      do: () => this.app.openTopic('zoom', 2),
    },
    {
      say: 'Every sphere is now one molecule, at the true density of air. There are more than six thousand in a cube 64 nanometres wide.',
      do: () => this.app.openTopic('zoom', 3),
    },
    {
      say: 'The characteristic spacing is about nine molecular diameters. In between there is nothing at all.',
      do: () => this.app.openTopic('empty', 0),
    },
    {
      say: 'If we gather all of them into one corner, they fill less than a thousandth of the box. The rest is empty space.',
      do: () => this.app.openTopic('empty', 1),
    },
  ];

  async enter(root: THREE.Group, panel: HTMLElement): Promise<void> {
    await AirChapter.load(this.app, () => undefined);
    const st = this.app.stage,
      r = st.rig,
      narrow = st.upright;
    st.camera.near = 0.05;
    st.lens(narrow ? 60 : 40);
    r.min = r.max = 10 / (2 * Math.tan((st.camera.fov * Math.PI) / 360));
    r.set({ target: [0, 0, 0], yaw: 0.915, pitch: 0.104, dist: r.min });
    r.pan = false;
    r.pitchMin = -0.9;
    r.pitchMax = 1.1;
    r.onZoom = (l) => {
      this.zt = Math.max(BOTTOM, Math.min(TOP, this.zt + l * 0.62));
      this.intro = null;
      return true;
    };
    st.onRender = (g) => this.draw(g);
    this.pen = new Pen(this.app);
    this.sample = st.label('', new THREE.Vector3(), 'air-sample');
    this.scaleBar = st.label('100 nm', new THREE.Vector3(), 'air-scale');
    this.sample.show = this.scaleBar.show = false;
    this.dots = new Cloud(NDOT * 3, { minPx: 1.15, flat: 1 });
    root.add(this.dots.mesh, this.micro);
    this.dotSeed = new Float32Array(NDOT * 3);
    for (let i = 0; i < NDOT * 3; i++) this.dotSeed[i] = this.rng.next() - 0.5;
    this.buildMicro();
    this.rebuild();
    this.buildImages(root);
    const R = (this.R = {
      n: readout('Number density', '', { sym: 'n' }),
      sp: readout('Characteristic intermolecular spacing', '', { sym: '\\delta' }),
      d: readout('Effective collision diameter of nitrogen', 'nm', { sym: 'd' }),
      l: readout('Mean free path', '', { sym: '\\lambda' }),
      nu: readout('Collision frequency', 's⁻¹', { sym: '\\nu' }),
      v: readout('Mean molecular speed', 'm/s', { sym: '\\bar c' }),
      room: readout('Molecules in this room (90 m³)'),
      phi: readout('Molecular volume fraction', '', { sym: '\\phi' }),
      pk: readout('Packed cube side (90 m³ room)'),
      ex: readout('Excluded volume fraction'),
    });

    this.cT = slider({
      label: 'Temperature',
      sym: 'T',
      min: 100,
      max: 1500,
      value: this.T,
      step: 1,
      format: (v) => `${int(v)} K, ${int(v - 273.15)} °C`,
      live: false,
      on: (v) => {
        this.T = v;
        this.rebuild();
        this.facts();
      },
    });
    this.cP = slider({
      label: 'Pressure',
      sym: 'p',
      min: 1e-2,
      max: 30,
      value: 1,
      log: true,
      format: (v) => `${fmt(v, 2)} atm`,
      live: false,
      on: (v) => {
        this.p = v * ATM;
        this.rebuild();
        this.facts();
      },
    });
    this.packBtn = button('Gather the molecules', () => this.gather(!this.packing), 'main');
    const layer = (label: string, k: keyof typeof this.show, color?: string) => {
      const t = toggle({
        label,
        color,
        value: this.show[k],
        on: (v) => {
          this.show[k] = v;
        },
      });
      this.layers[k] = t;
      return t.el;
    };
    const line = (text: string) => h('p', { html: rich(text) });
    const formulas = h(
      'details',
      { class: 'gas-formulas air-results' },
      h('summary', null, 'How are these values calculated?'),
      line(
        '**Number density** $n=p/(k_BT)$. Use pressure in pascals and temperature in kelvin. For species $j$ with mole fraction $x_j$, $n_j=x_j n$.',
      ),
      line('**Characteristic spacing** $\\delta=n^{-1/3}$.'),
      only('zoom', line('**Molecules in the room** $N=nV$, with $V=90\\,\\mathrm{m}^3$.')),
      line('**Effective collision diameter** for species $i$ of molecular mass $m_i$'),
      line('$d_i=\\left[\\frac{5}{16\\mu_i(T)}\\sqrt{\\frac{m_i k_BT}{\\pi}}\\right]^{1/2}$'),
      line(
        'Viscosity follows $\\mu_i(T)=\\mu_{i,0}(T/T_0)^{\\omega_i}$, with $T_0=273\\,\\mathrm K$. The reference viscosity and exponent depend on the species.',
      ),
      only(
        'empty',
        h(
          'div',
          null,
          line(
            '**Molecular volume fraction** $\\phi=\\sum_j N_j\\pi d_j^3/(6V_{\\rm box})$. Here $N_j$ counts the molecules of species $j$ in the simulated box of volume $V_{\\rm box}$.',
          ),
          line(
            '**Packed cube** $L=(\\phi V/0.7405)^{1/3}$ for the $90\\,\\mathrm{m}^3$ room. Spheres fill about 74% of the cube.',
          ),
          line('**Excluded volume fraction** is estimated as $4\\phi$. Multiply fractions by 100 for percentages.'),
        ),
      ),
      line('**Nitrogen in air** · Here $i$ is nitrogen. The collision partners $j$ are nitrogen, oxygen and argon.'),
      line('**Mean speed** $\\bar c_i=\\sqrt{8k_BT/(\\pi m_i)}$.'),
      line('**Collision frequency** per nitrogen molecule'),
      line('$\\nu_i=\\sum_j n_j\\pi d_{ij}^2\\sqrt{\\frac{8k_BT}{\\pi m_{ij}}}$'),
      line(
        'For each partner, multiply its number density by the collision cross section and the mean relative speed. Add the three rates.',
      ),
      line('Pair diameter $d_{ij}=(d_i+d_j)/2$.'),
      line('Reduced mass $m_{ij}=m_i m_j/(m_i+m_j)$.'),
      line('**Mean free path** $\\lambda_i=\\bar c_i/\\nu_i$.'),
    );
    this.gatherControls = buttons(this.packBtn);
    this.nitrogenPanel = group('Nitrogen in air', R.v.el, R.nu.el);
    panel.append(
      only(
        'empty',
        group('How empty?', R.phi.el, R.pk.el, R.ex.el, h('h3', null, 'Nitrogen in air'), this.gatherControls),
      ),
      only(
        'zoom empty motion',
        group('The gas', this.cT.el, this.cP.el, R.n.el, R.sp.el, R.d.el, R.l.el, only('zoom', R.room.el)),
      ),
      only('motion', this.nitrogenPanel),
      only('zoom empty motion', formulas),
      group(
        'Show',
        layer('Nitrogen', 'N2', C.N2),
        layer('Oxygen', 'O2', C.O2),
        layer('Argon', 'Ar', C.Ar),
        layer('Velocities', 'v'),
        layer('Distances to neighbours', 'dist'),
        layer('Flash at every collision', 'hit'),
      ),
    );
    this.buildRuler();
    this.facts();
    this.lastBadge = '';
    this.badge = { kind: 'room', text: '' };
    SHARED.uShaft.value = 0.6;
  }
  /** Switch on what a step talks about and everything else off. */
  view(v: AirView): void {
    this.show.v = !!v.v;
    this.show.dist = !!v.dist;
    this.layers.v?.set(!!v.v, true);
    this.layers.dist?.set(!!v.dist, true);
    this.rule = !!v.rule;
    this.show.hit = !v.calm;
    this.layers.hit?.set(!v.calm, true);
    if (v.apart) this.app.tool.pullTo(1);
    if (!!v.pack !== this.packing) this.gather(!!v.pack);
  }
  onTopic(id: string): void {
    const { v, nu } = this.R;
    if (id === 'empty') this.gatherControls.before(v.el, nu.el);
    else this.nitrogenPanel.append(v.el, nu.el);
    this.view({});
  }
  exit(): void {
    this.pen.clear();
    this.rule = false;
    this.apart = this.apartS = 0;
    this.lead = 150;
    this.app.root.classList.remove('apart');
    this.dots.dispose();
    this.intro = null;
    this.images = [];
    this.app.stage.camera.near = 0.02;
  }
  reset(): void {
    this.apart = 0;
    this.packing = false;
    this.packBtn.textContent = 'Gather the molecules';
    this.cT.set(293.15, true);
    this.cP.set(1, true);
    this.T = 293.15;
    this.p = ATM;
    this.factor = 1;
    this.app.syncRate();
    this.rebuild();
    this.facts();
    this.go(TOP, 3);
  }
  private ps(): number {
    return this.factor * Math.pow(10, Math.min(1.7, Math.max(-0.15, 1.55 + (this.z + 7) * 0.78)));
  }
  /** Travel to a scale in the given time. */
  go(z: number, seconds = 3): void {
    if (REDUCED) seconds = 0.01;
    const a = this.z;
    this.zt = z;
    this.intro = { t: 0, T: seconds, done: () => undefined };
    this.fromZ = a;
  }
  private fromZ = TOP;
  /** The opening: from one molecule outwards to the whole room. */
  opening(done: () => void): void {
    this.z = this.zt = -9.12;
    this.fromZ = -9.12;
    this.zt = TOP;
    this.intro = { t: -0.8, T: REDUCED ? 0.02 : 11, done };
  }

  private buildRuler(): void {
    const el = this.app.addExtra(
      h('div', {
        class: 'ruler',
        role: 'slider',
        tabindex: 0,
        'aria-label': 'Scale of the picture',
        'aria-valuemin': BOTTOM,
        'aria-valuemax': TOP,
      }),
    );
    this.ruler = el;
    const bar = h('div', { class: 'bar' }),
      y = (z: number) => `${((TOP - z) / (TOP - BOTTOM)) * 100}%`;
    el.append(bar);
    for (let e = 0; e >= -9; e--)
      bar.append(h('i', { class: 'tick', style: `top:${y(e)};width:${e % 3 === 0 ? 11 : 6}px` }));
    for (const [z, n] of MARKS)
      el.append(
        h(
          'button',
          {
            class: 'mk',
            type: 'button',
            style: `top:${y(z)}`,
            onclick: () => this.go(z, 1.4 + Math.abs(z - this.z) * 0.45),
          },
          n,
        ),
      );
    this.knob = h('i', { class: 'knob' });
    this.now = h('strong', null);
    this.app.addExtra(
      h('div', { class: 'air-height', 'aria-hidden': 'true' }, h('span', null, 'Full height', this.now)),
    );
    bar.append(this.knob);
    const at = (e: PointerEvent) => {
      const b = bar.getBoundingClientRect();
      this.intro = null;
      this.zt = Math.max(BOTTOM, Math.min(TOP, TOP - ((e.clientY - b.top) / b.height) * (TOP - BOTTOM)));
    };
    bar.addEventListener('pointerdown', (e) => {
      this.drag = true;
      bar.setPointerCapture(e.pointerId);
      at(e);
    });
    bar.addEventListener('pointermove', (e) => {
      if (this.drag) at(e);
    });
    bar.addEventListener('pointerup', () => {
      this.drag = false;
    });
    el.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowDown' ? -0.25 : e.key === 'ArrowUp' ? 0.25 : 0;
      if (d) {
        e.preventDefault();
        e.stopPropagation();
        this.intro = null;
        this.zt = Math.max(BOTTOM, Math.min(TOP, this.zt + d));
      }
    });
  }
  private obj(
    geo: THREE.BufferGeometry | THREE.Object3D,
    at: [number, number, number],
    size: number,
    name: string,
    col: [number, number, number],
    soft = 0.3,
    dy = 0.62,
  ): void {
    const mats: THREE.RawShaderMaterial[] = [],
      mk = () => {
        const m = new THREE.RawShaderMaterial({
          glslVersion: THREE.GLSL3,
          vertexShader: OBJ_V,
          fragmentShader: OBJ_F,
          transparent: true,
          side: THREE.DoubleSide,
          uniforms: {
            uCol: { value: new THREE.Vector3(...col) },
            uSunC: { value: new THREE.Vector3(1.25, 1.1, 0.88) },
            uAmb: { value: new THREE.Vector3(0.5, 0.56, 0.66) },
            uA: { value: 1 },
            uSoft: { value: soft },
          },
        });
        mats.push(m);
        return m;
      };
    let o: THREE.Object3D;
    if (geo instanceof THREE.BufferGeometry) o = new THREE.Mesh(geo, mk());
    else {
      o = geo;
      const m = mk();
      geo.traverse((q) => {
        if ((q as THREE.Mesh).isMesh) (q as THREE.Mesh).material = m;
      });
    }
    o.traverse((q) => {
      q.frustumCulled = false;
      q.renderOrder = 2;
    });
    const g = new THREE.Group();
    g.add(o);
    this.micro.add(g);
    this.objs.push({
      o: g,
      at: new THREE.Vector3(...at),
      size,
      label: this.app.stage.label(name, new THREE.Vector3()),
      mats,
      dy,
    });
  }
  /** Things of known size on the way down. Shapes are illustrative; sizes are real. All geometry has unit size. */
  private buildMicro(): void {
    this.objs = [];
    this.micro.clear();
    const r = this.rng,
      noise = (g: THREE.BufferGeometry, a: number, f: number) => {
        const p = g.getAttribute('position') as THREE.BufferAttribute,
          v = new THREE.Vector3(),
          s = Array.from({ length: 5 }, () =>
            new THREE.Vector3(r.normal(), r.normal(), r.normal()).multiplyScalar(f),
          );
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i);
          let q = 0;
          for (const w of s) q += Math.sin(v.dot(w) * 2 + w.x * 9);
          v.multiplyScalar(1 + (a * q) / 5);
          p.setXYZ(i, v.x, v.y, v.z);
        }
        g.computeVertexNormals();
        return g;
      };
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14 - 0.5;
      pts.push(new THREE.Vector3(t, 0.1 * Math.sin(t * 5.2) + 0.02 * r.normal(), 0.08 * Math.cos(t * 4)));
    }
    this.obj(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.0105, 12),
      [0.34e-3, -0.2e-3, -0.35e-3],
      1.5e-3,
      'Cotton fibre, 15 µm thick',
      [0.8, 0.78, 0.74],
      0.8,
      0.16,
    );
    const pol = new THREE.Group(),
      core = new THREE.Mesh(noise(new THREE.IcosahedronGeometry(0.42, 24), 0.012, 9));
    pol.add(core);
    for (let i = 0; i < 170; i++) {
      const t = Math.acos(1 - (2 * (i + 0.5)) / 170),
        f = i * 2.39996,
        d = new THREE.Vector3(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)),
        c = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.085, 9));
      c.position.copy(d).multiplyScalar(0.455);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      pol.add(c);
    }
    this.obj(pol, [-19e-6, 7e-6, -14e-6], 30e-6, 'Pollen grain, 30 µm', [0.86, 0.66, 0.34], 0.75);
    this.obj(
      noise(noise(noise(new THREE.IcosahedronGeometry(0.5, 44), 0.34, 2.2), 0.09, 8), 0.035, 22),
      [1.9e-6, -0.9e-6, -1.4e-6],
      2.4e-6,
      'Mineral dust, 2.4 µm',
      [0.62, 0.53, 0.44],
      0.35,
    );
    const bac = new THREE.CapsuleGeometry(0.19, 0.62, 12, 28);
    bac.rotateZ(0.7);
    noise(bac, 0.05, 3.4);
    this.obj(bac, [-1.45e-6, 0.55e-6, -0.4e-6], 1.9e-6, 'Airborne bacterium, 2 µm', [0.6, 0.7, 0.55], 0.85);
    const soot = new THREE.Group(),
      P: THREE.Vector3[] = [new THREE.Vector3()];
    while (P.length < 34) {
      const a = P[Math.floor(Math.pow(r.next(), 0.55) * P.length)],
        d = new THREE.Vector3(r.normal(), r.normal(), r.normal()).normalize(),
        q = a.clone().addScaledVector(d, 0.105);
      if (P.every((w) => w.distanceTo(q) > 0.1)) P.push(q);
    }
    const cen = P.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / P.length);
    for (const q of P) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055, 4));
      m.position.copy(q).sub(cen);
      soot.add(m);
    }
    this.obj(soot, [0.115e-6, 0.035e-6, -0.06e-6], 0.3e-6, 'Soot, spherules of 30 nm', [0.3, 0.33, 0.38], 0.2);
  }
  private rebuild(): void {
    this.gas = GasBox.air(this.T, this.p, this.app.stage.quality.molecules, 21);
    this.gas.S = 1;
    const md = this.gas.md,
      N = md.n;
    this.axis = new Float32Array(N * 3);
    this.spin = new Float32Array(N * 4);
    this.seen = new Uint32Array(N).fill(0xffffffff);
    let b = 0,
      best = 1e9;
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(md.x[i] - this.gas.L[0] / 2, md.y[i] - this.gas.L[1] / 2, md.z[i] - this.gas.L[2] / 2);
      if (md.sp[i] === 0 && d < best) {
        best = d;
        b = i;
      }
    }
    this.k = b;
    this.flash = [];
    md.onCollision = (i, j, t) => {
      this.flash.push({ i, j, t });
      if (this.flash.length > 260) this.flash.shift();
    };
    // face-centred cubic packing of N spheres in one corner, ordered from the corner outwards
    const d = this.gas.d[0],
      a = d * Math.SQRT2,
      m = Math.ceil(Math.cbrt(N / 4)) + 1,
      L: { x: number; y: number; z: number; k: number }[] = [];
    for (let x = 0; x < m; x++)
      for (let y = 0; y < m; y++)
        for (let z = 0; z < m; z++)
          for (const [u, v, w] of [
            [0, 0, 0],
            [0.5, 0.5, 0],
            [0.5, 0, 0.5],
            [0, 0.5, 0.5],
          ]) {
            const X = (x + u) * a + d / 2,
              Y = (y + v) * a + d / 2,
              Z = (z + w) * a + d / 2;
            L.push({ x: X, y: Y, z: Z, k: Math.max(X, Y, Z) + 1e-3 * (X + Y + Z) });
          }
    L.sort((p, q) => p.k - q.k);
    const id = Array.from({ length: N }, (_, i) => i).sort(
      (p, q) => md.x[p] + md.y[p] + md.z[p] - md.x[q] - md.y[q] - md.z[q],
    );
    this.packPos = new Float32Array(N * 3);
    let mx = 0;
    for (let i = 0; i < N; i++) {
      const o = 3 * id[i],
        q = L[i];
      this.packPos[o] = q.x;
      this.packPos[o + 1] = q.y;
      this.packPos[o + 2] = q.z;
      mx = Math.max(mx, q.x, q.y, q.z);
    }
    let v = 0;
    for (let i = 0; i < N; i++) v += (4 / 3) * Math.PI * md.r[i] ** 3;
    const V = this.gas.L[0] ** 3;
    this.packInfo = { side: mx + d / 2, solid: v / V, frac: v / V / 0.7405 };
  }
  private buildImages(root: THREE.Group): void {
    this.images = [];
    if (!this.app.stage.quality.images) return;
    const w = this.app.world.cloud;
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++)
          if (x || y || z) {
            const m = new THREE.Mesh(w.geo, w.mat);
            m.frustumCulled = false;
            m.renderOrder = 1;
            m.userData.o = [x, y, z];
            m.visible = false;
            m.matrixAutoUpdate = true;
            root.add(m);
            this.images.push(m);
          }
    root.addEventListener('removed', () => undefined);
  }
  private facts(): void {
    const n = this.p / (KB * this.T),
      g = this.gas,
      R = this.R,
      side = Math.cbrt(this.packInfo.frac * ROOM.volume);
    R.n.set(`${fmt(n)} m⁻³`);
    R.sp.set(eng(meanSpacing(n), 'm'));
    R.d.set(fmt(g.d[0]), 'the hard-sphere size that reproduces its viscosity');
    R.l.set(eng(g.mfp(0) * 1e-9, 'm'), `${int(g.mfp(0) / g.d[0])} diameters`);
    R.nu.set(fmt(g.rate(0) * 1e12, 2));
    R.v.set(int(cMean(g.comps[0].gas.m, this.T)));
    R.room.set(fmt(n * ROOM.volume, 3));
    R.phi.set(
      this.packInfo.solid < 0.01
        ? `${fmt(this.packInfo.solid * 100, 2)} %`
        : `${fmt(this.packInfo.solid * 100, 2)} %`,
    );
    R.pk.set(`${fmt(side * 100, 2)} cm`);
    R.ex.set(`${fmt(this.packInfo.solid * 400, 2)} %`);
  }
  private gather(on: boolean): void {
    this.packing = on;
    this.packBtn.textContent = on ? 'Let them go' : 'Gather the molecules';
    if (!on) return;
    // the whole box has to fit into the picture
    const st = this.app.stage,
      z = Math.max(-7.02, Math.log10((15.5 * this.gas.L[0] * 1e-9 * (st.height / 10)) / (st.width - st.inset.right)));
    if (this.z > z + 0.12 || this.z < z - 0.38) this.go(z, 2.2);
  }

  region(): Region | null {
    if (this.z > -6.5) return null;
    const S = 1e-8 / Math.pow(10, this.z),
      h = Math.min(9, (this.gas.L[0] / 2) * S);
    return {
      min: [-h, -h, -h],
      max: [h, h, h],
      unit: { per: 1 / S, name: 'nm' },
      pull: 'Draw the three gases apart',
    };
  }
  private apart = 0;
  private apartS = 0;
  /** Every molecule keeps its place in the box, but each gas gets a box of its own: partial densities side by side. */
  onPull(v: number): boolean {
    this.app.root.classList.toggle('apart', v > 0.01);
    if (v > 0 !== this.apart > 0) {
      this.lead = v > 0 ? 372 : 150;
      this.app.layout();
    }
    if (v > 0 && this.apart === 0) {
      const st = this.app.stage,
        i = st.inset,
        wide = (10 * (st.width - i.left - i.right)) / st.height;
      if (this.packing) this.gather(false);
      this.go(Math.log10((10 * (st.upright ? 3.9 : 3.45) * this.gas.L[0] * 1e-9) / wide), 1.6);
      st.rig.flyTo({ target: [0, st.upright ? 0.45 : 0, 0], yaw: 0.16, pitch: 0.14 }, 1.6);
    } else if (v === 0 && this.apart > 0) this.app.stage.rig.flyTo({ target: [0, 0, 0] }, 1.2);
    this.apart = v;
    return true;
  }
  frame(dt: number): void {
    this.apartS += (this.apart - this.apartS) * (1 - Math.exp(-dt / 0.35));
    if (Math.abs(this.apart - this.apartS) < 0.002) this.apartS = this.apart;
    const st = this.app.stage;
    const speedWasVisible = this.showSpeed,
      previousZoom = this.z;
    this.frameN++;
    if (this.intro) {
      const q = this.intro;
      q.t += dt;
      const u = Math.min(1, Math.max(0, q.t / q.T)),
        e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      this.z = this.fromZ + (this.zt - this.fromZ) * e;
      if (u >= 1) {
        this.intro = null;
        q.done();
      }
    } else this.z += (this.zt - this.z) * (1 - Math.exp(-dt / 0.2));
    if (AirChapter.room?.ready) AirChapter.room.update(dt);
    this.pack += ((this.packing ? 1 : 0) - this.pack) * (1 - Math.exp(-dt / 0.55));
    if (!this.packing && this.pack < 0.002) this.pack = 0;
    if (speedWasVisible !== this.showSpeed) this.app.syncTransport();
    else if (this.showSpeed && previousZoom !== this.z) this.app.syncRate();
    if (this.playing && this.pack === 0 && this.z < -5.6) this.gas.advance(this.ps() * dt, 8);
    if (st.rig.mode === 'fly' && this.z < -6.55 && this.pack === 0 && this.apartS === 0) {
      const q = (this.gas.L[0] * 1e-8) / Math.pow(10, this.z),
        p = st.rig.flyPos;
      p.x -= q * Math.round(p.x / q);
      p.y -= q * Math.round(p.y / q);
      p.z -= q * Math.round(p.z / q);
    }
    const W = Math.pow(10, this.z),
      U = 10 / W;
    this.molecules(dt, U * 1e-9, W);
    this.dotsLayer(U * 1e-9, W);
    this.objects(U, W);
    this.hud(W);
    SHARED.uFog0.value = 10;
    SHARED.uFogD.value = 0.05 + 0.02 * smooth(-7.6, -7, this.z);
    void st;
  }
  private molecules(dt: number, S: number, W: number): void {
    const w = this.app.world,
      g = this.gas,
      md = g.md,
      N = md.n,
      L = g.L[0],
      AP = this.apartS,
      vis = AP > 0.01 || this.pack > 0.01 ? 1 : 1 - smooth(-6.95, -6.55, this.z);
    this.pen.begin();
    if (this.rule && this.pack < 0.02 && AP < 0.01) this.lengths(S);
    for (const k in this.labels) this.labels[k].show = false;
    if (vis <= 0.001) {
      w.commit(dt, 0);
      this.pen.end();
      w.ghost.commit(0);
      for (const m of this.images) m.visible = false;
      return;
    }
    const t = md.time,
      foc = smooth(-7.35, -7.75, this.z) * (1 - this.pack) * (1 - AP),
      o = md.positionOf(this.k),
      c = [L / 2 + (o[0] - L / 2) * foc, L / 2 + (o[1] - L / 2) * foc, L / 2 + (o[2] - L / 2) * foc],
      wrap = this.pack === 0,
      two = W < 60e-9 || this.app.stage.quality.name !== 'low',
      P = this.pack,
      e = P * P * (3 - 2 * P),
      sh = [this.show.N2, this.show.O2, this.show.Ar],
      col = ['N2', 'O2', 'Ar'].map((q) => speciesRGB(q));
    let n = 0;
    const shift = [-1.16 * L * AP, 0, 1.16 * L * AP];
    const speed = this.show.v;
    const mag = 1 + 0.9 * smooth(-8.0, -7.1, this.z) + 1.6 * AP,
      cap = w.cap - 2;
    for (let i = 0; i < N && n < cap; i++) {
      const s = md.sp[i];
      if (!sh[s]) continue;
      const q = t - md.tl[i];
      let x = md.x[i] + md.vx[i] * q,
        y = md.y[i] + md.vy[i] * q,
        z = md.z[i] + md.vz[i] * q;
      if (e > 0) {
        x += (this.packPos[3 * i] - x) * e;
        y += (this.packPos[3 * i + 1] - y) * e;
        z += (this.packPos[3 * i + 2] - z) * e;
      }
      x -= c[0];
      y -= c[1];
      z -= c[2];
      if (wrap) {
        x -= L * Math.round(x / L);
        y -= L * Math.round(y / L);
        z -= L * Math.round(z / L);
      }
      if (AP > 0) x += shift[s];
      const gas = g.comps[s].gas;
      let C = col[s];
      if (speed) C = SPEED.at(g.speed(i) / g.cbar[s]);
      if (gas.bond && two && e < 0.5) {
        // two atoms; the axis turns at a thermal rate that changes at collisions (for the eye only)
        const A = this.axis,
          B = this.spin;
        if (this.seen[i] !== md.nc[i]) {
          this.seen[i] = md.nc[i];
          const a = [this.rng.normal(), this.rng.normal(), this.rng.normal()],
            l = Math.hypot(a[0], a[1], a[2]);
          A[3 * i] = a[0] / l;
          A[3 * i + 1] = a[1] / l;
          A[3 * i + 2] = a[2] / l;
          const b = [this.rng.normal(), this.rng.normal(), this.rng.normal()],
            d = (b[0] * a[0] + b[1] * a[1] + b[2] * a[2]) / (l * l),
            v = [b[0] - d * a[0], b[1] - d * a[1], b[2] - d * a[2]],
            m = Math.hypot(v[0], v[1], v[2]);
          B[4 * i] = v[0] / m;
          B[4 * i + 1] = v[1] / m;
          B[4 * i + 2] = v[2] / m;
          const I = (gas.m / 4) * gas.bond * gas.bond;
          B[4 * i + 3] = Math.sqrt((2 * KB * this.T) / I) * 1e-12 * Math.sqrt(-Math.log(this.rng.open()));
        }
        const f = B[4 * i + 3] * (t % 1e4),
          cs = Math.cos(f),
          sn = Math.sin(f),
          h2 = (gas.bond / 2) * 1e9 * S * mag,
          ax = (A[3 * i] * cs + B[4 * i] * sn) * h2,
          ay = (A[3 * i + 1] * cs + B[4 * i + 1] * sn) * h2,
          az = (A[3 * i + 2] * cs + B[4 * i + 2] * sn) * h2,
          r = gas.rvdw * 1e9 * S * mag;
        w.put(n, x * S + ax, y * S + ay, z * S + az, r);
        w.color(n++, C, vis);
        w.put(n, x * S - ax, y * S - ay, z * S - az, r);
        w.color(n++, C, vis);
      } else {
        w.put(
          n,
          x * S,
          y * S,
          z * S,
          (e > 0.5 ? md.r[i] : gas.bond ? md.r[i] : gas.rvdw * 1e9) * S * (e > 0.5 ? 1 : mag),
        );
        w.color(n++, C, vis);
      }
      if (speed && W < 90e-9) {
        const f = 1.1 * S * 2.2;
        w.lines.add(
          x * S,
          y * S,
          z * S,
          x * S + md.vx[i] * f,
          y * S + md.vy[i] * f,
          z * S + md.vz[i] * f,
          C,
          0.9 * vis,
          0.05,
          2.4,
          0.6,
        );
      }
    }
    w.commit(dt, n);
    for (const m of this.images) {
      const [a, b, d] = m.userData.o as number[];
      m.position.set(a * L * S, b * L * S, d * L * S);
      m.visible = W > 14e-9 && this.pack === 0 && AP < 0.01;
    }
    if (AP > 0.01) {
      const h = (L / 2) * S,
        nm = ['Nitrogen', 'Oxygen', 'Argon'],
        k = [0, 0, 0];
      for (let i = 0; i < N; i++) k[md.sp[i]]++;
      for (let q = 0; q < 3; q++) {
        const X = shift[q] * S;
        w.lines.box(X - h, -h, -h, X + h, h, h, [0.66, 0.76, 0.86], 0.55 * AP, 1.1);
        this.lab(
          `ap${q}`,
          this.app.stage.upright
            ? `${nm[q]} ${((100 * k[q]) / N).toFixed(q === 2 ? 1 : 0)} %`
            : `${nm[q]}, ${((100 * k[q]) / N).toFixed(q === 2 ? 1 : 0)} %: ${int(k[q])} molecules`,
          X,
          h + 0.42,
          0,
          AP > 0.55 && sh[q],
        );
      }
    }
    if (this.show.hit && this.pack === 0 && AP < 0.01 && W < 160e-9) {
      this.flash = this.flash.filter((q) => t - q.t < this.ps() * 0.55);
      let m = 0;
      for (const q of this.flash) {
        if (m > 60) break;
        const a = md.positionOf(q.i),
          u = (t - q.t) / (this.ps() * 0.55);
        let x = a[0] - c[0],
          y = a[1] - c[1],
          z = a[2] - c[2];
        x -= L * Math.round(x / L);
        y -= L * Math.round(y / L);
        z -= L * Math.round(z / L);
        w.ghost.put(m, x * S, y * S, z * S, (0.5 + 1.6 * u) * S * mag);
        w.ghost.setColor(m++, [1, 0.96, 0.88], 1 - u);
      }
      w.ghost.commit(m);
    } else w.ghost.commit(0);
    if (this.pack > 0.02) {
      const a = (-L / 2) * S,
        b = a + this.packInfo.side * S;
      w.lines.box(a, a, a, a + L * S, a + L * S, a + L * S, [0.66, 0.76, 0.86], 0.7 * e, 1.2);
      w.lines.box(a, a, a, b, b, b, [1, 0.78, 0.4], e, 1.8);
      this.lab(
        'pk',
        `${int(N)} molecules, packed: ${fmt(this.packInfo.side)} nm wide`,
        (a + b) / 2,
        b + 0.35,
        b,
        e > 0.6,
      );
      this.lab('bx', `The box they came from: ${fmt(L, 3)} nm wide`, 0, a + L * S + 0.3, 0, e > 0.6, 'dim');
    }
    if (this.show.dist && this.pack === 0 && AP < 0.01 && W < 24e-9) {
      const near: { d: number; p: number[] }[] = [];
      for (let i = 0; i < N; i++) {
        if (i === this.k) continue;
        const a = md.positionOf(i);
        let x = a[0] - o[0],
          y = a[1] - o[1],
          z = a[2] - o[2];
        x -= L * Math.round(x / L);
        y -= L * Math.round(y / L);
        z -= L * Math.round(z / L);
        const d = Math.hypot(x, y, z);
        if (d < 6) near.push({ d, p: [x * S, y * S, z * S] });
      }
      near.sort((a, b) => a.d - b.d);
      near.slice(0, 5).forEach((q, i) => {
        w.lines.add(0, 0, 0, q.p[0], q.p[1], q.p[2], [0.93, 0.96, 0.98], 0.8, 0.8, 1.2);
        // nearer to the neighbour than to the middle, where the lines meet and the numbers would cover each other
        this.lab(`d${i}`, `${fmt(q.d, 2)} nm`, 0.68 * q.p[0], 0.68 * q.p[1], 0.68 * q.p[2], true, 'bk');
      });
    }
    if (W < 7e-9 && this.pack === 0)
      this.lab('one', W < 1.6e-9 ? 'Nitrogen, N₂. Atoms 0.11 nm apart' : 'N₂', 0, 0.3 * S + 0.35, 0, true);
    this.pen.end();
  }
  /** The part of the picture that nothing covers: left end, width and optical axis in pixels, and pixels per unit. */
  private free(): { left: number; width: number; axis: number; unit: number } {
    const st = this.app.stage,
      I = st.inset,
      nar = this.app.narrow,
      story = nar ? 0 : (this.app.root.querySelector<HTMLElement>('.story')?.offsetWidth ?? 0) + 34,
      left = 14 + story,
      right = st.width - I.right - (nar ? 66 : 150);
    return {
      left,
      width: Math.max(120, right - left),
      axis: (I.left + st.width - I.right) / 2,
      unit: st.height / 10,
    };
  }
  /** The scale at which the nearest neighbours fit into the picture, beside the scale on a phone too. */
  get close(): number {
    return this.app.narrow ? -7.82 : -8.05;
  }
  /** The scale at which a length, in metres, fills the free part of the picture. */
  across(length: number): number {
    const f = this.free();
    return Math.log10((length * 10 * f.unit) / f.width);
  }
  /** Diameter, distance to the neighbour and mean free path as bars of true length, parallel to the screen. */
  private lengths(S: number): void {
    const q = this.app.stage.camera.quaternion,
      a = new THREE.Vector3(1, 0, 0).applyQuaternion(q),
      b = new THREE.Vector3(0, 1, 0).applyQuaternion(q),
      g = this.gas,
      l = g.mfp(0) * S,
      f = this.free(),
      x0 = (f.left - f.axis) / f.unit,
      gap = this.app.narrow ? 0.85 : 1.2,
      at = (x: number, y: number): [number, number, number] => [
        a.x * x + b.x * y,
        a.y * x + b.y * y,
        a.z * x + b.z * y,
      ],
      bar = (k: string, len: number, y: number, name: string) => {
        this.pen.line(at(x0, y), at(x0 + Math.max(len, 0.03), y), INK, 1, 3.4);
        for (const x of [x0, x0 + Math.max(len, 0.03)]) this.pen.line(at(x, y - 0.09), at(x, y + 0.09), INK, 1, 2);
        this.pen.text(k, name, at(x0, y), 'pill', { align: 'l', dy: -18 });
      };
    bar('l3', l, -gap - 0.1, `${fmt(g.mfp(0), 2)} nm: flight between two collisions`);
    bar(
      'l2',
      Math.cbrt(1 / (g.n * 1e-27)) * S,
      -0.1,
      `${fmt(Math.cbrt(1 / (g.n * 1e-27)), 2)} nm: characteristic spacing`,
    );
    bar('l1', g.d[0] * S, gap - 0.1, `${fmt(g.d[0], 2)} nm: collision diameter`);
  }
  private lab(k: string, s: string, x: number, y: number, z: number, on: boolean, cls = ''): void {
    let l = this.labels[k];
    if (!l || !l.el.isConnected) l = this.labels[k] = this.app.stage.label('', new THREE.Vector3(), cls);
    l.show = on;
    l.at.set(x, y, z);
    if (l.el.textContent !== s) l.el.textContent = s;
  }
  /** Dots placed at random with a fixed number per octave of scale. Each stands for n V / N molecules. */
  private get guiding(): boolean {
    return this.app.topicId === 'zoom' && this.app.step === 2 && Math.abs(this.z - Math.log10(500e-9)) < 0.015;
  }
  private dotsLayer(S: number, W: number): void {
    this.sample.show = this.scaleBar.show = false;
    const guide = this.guiding;
    const D = this.dots,
      n = this.gas.n * 1e-27,
      f = Math.log2((W * 1e9) / 64) + 1.15;
    let c = 0;
    this.stood = 1;
    const on =
      smooth(-5.35, -5.9, this.z) *
      smooth(-7.35, -6.85, this.z) *
      (1 - Math.min(1, this.apartS * 4)) *
      (1 - Math.min(1, this.pack * 3));
    if (on < 0.004) {
      D.commit(0);
      return;
    }
    let best = 0;
    for (let q = Math.floor(f) - 1; q <= Math.floor(f) + 1; q++) {
      if (q < 0) continue;
      const w = guide ? Number(q === Math.round(f)) : Math.max(0, 1 - Math.abs(q - f) / 1.5) * on;
      if (w <= 0.01) continue;
      const L = 64 * Math.pow(2, q),
        ro = (q % 3) * NDOT * 0,
        th = q * 1.7,
        cs = Math.cos(th),
        sn = Math.sin(th);
      if (w > best) {
        best = w;
        this.stood = Math.max(1, (n * L ** 3) / NDOT);
      }
      for (let i = 0; i < NDOT; i++) {
        const a = this.dotSeed[3 * i + ro],
          y = this.dotSeed[3 * i + 1],
          b = this.dotSeed[3 * i + 2];
        D.put(c, (a * cs - b * sn) * L * S, y * L * S, (a * sn + b * cs) * L * S, guide ? 0.014 : 0.004);
        D.setColor(c++, guide ? [0.2, 0.69, 1] : [0.72, 0.83, 0.96], w);
      }
    }
    if (guide && c) this.markSample(S);
    D.commit(c);
  }
  private markSample(S: number): void {
    const st = this.app.stage,
      cam = st.camera,
      f = this.free();
    const top = st.inset.top,
      available = st.height - top - st.inset.bottom;
    const x = f.left + f.width * 0.23,
      y = top + available * 0.39;
    const v = new THREE.Vector3(),
      D = this.dots;
    let best = Infinity,
      at = -1;
    // Pick a real, foreground sample near the clear area beside the soot.
    for (let i = 0; i < NDOT; i++) {
      v.fromArray(D.pos, 4 * i);
      if (v.distanceToSquared(cam.position) > cam.position.lengthSq()) continue;
      const p = st.projectPoint(v);
      if (p.z < -1 || p.z > 1) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < best) {
        best = d;
        at = i;
      }
      if (d < 36) break;
    }
    if (at >= 0) {
      this.sample.at.fromArray(D.pos, 4 * at);
      this.sample.show = true;
      D.pos[at * 4 + 3] = 0.032;
      const caption = '1 dot ≈ ' + int(+this.stood.toPrecision(2)) + ' molecules';
      if (this.sample.el.dataset.caption !== caption) this.sample.el.dataset.caption = caption;
    }
    // Project 100 nm at the depth of the centre of the scene.
    const px = (st.height * cam.projectionMatrix.elements[5]) / (2 * cam.position.length());
    const width = 100 * S * px;
    this.scaleBar.show = true;
    this.scaleBar.el.style.width = width + 'px';
    this.scaleBar.dx = f.left + Math.max(width / 2 + 8, f.width * 0.28) - f.axis;
    this.scaleBar.dy = available * 0.23;
  }
  private objects(U: number, W: number): void {
    const night = smooth(-5.6, -6.6, this.z);
    for (const q of this.objs) {
      const s = q.size * U,
        far = q.at.length() * U,
        on = s > 0.1 && s < 60 && far < 32 && this.apartS < 0.01;
      q.o.visible = on;
      const vis = smooth(0.1, 0.35, s) * (1 - smooth(14, 40, s));
      q.label.show = on && s > 0.9 && s < 9;
      if (!on) continue;
      q.o.position.copy(q.at).multiplyScalar(U);
      q.o.scale.setScalar(s);
      q.o.rotation.y = this.app.stage.time * 0.05;
      for (const m of q.mats) {
        m.uniforms.uA.value = vis;
        (m.uniforms.uSunC.value as THREE.Vector3).set(1.25 - 0.35 * night, 1.1 - 0.12 * night, 0.88 + 0.12 * night);
        (m.uniforms.uAmb.value as THREE.Vector3).set(0.5 - 0.2 * night, 0.56 - 0.16 * night, 0.66);
      }
      q.label.at.copy(q.o.position);
      q.label.at.y -= s * q.dy + 0.25;
    }
    void W;
  }
  private hud(W: number): void {
    const p = ((TOP - this.z) / (TOP - BOTTOM)) * 100;
    this.knob.style.top = `${p}%`;
    const s = eng(W, 'm', 3);
    if (this.now.textContent !== s) {
      this.now.textContent = s;
      this.ruler.setAttribute('aria-valuenow', this.z.toFixed(2));
      this.ruler.setAttribute('aria-valuetext', 'Full field height: ' + s);
    }
    for (const m of this.ruler.querySelectorAll<HTMLElement>('.mk')) {
      const d = Math.abs(parseFloat(m.style.top) - p);
      m.style.opacity = d < 4.5 ? '0' : '1';
    }
    if (this.frameN % 8 !== 0 && this.app.topicId !== 'zoom') return;
    let k: typeof this.badge.kind = 'room',
      t: string;
    if (this.z > -2.2 || (this.app.topicId === 'zoom' && this.app.step >= 2)) t = '';
    else if (this.z > -5.75) {
      k = 'illustration';
      t = '**Shapes are illustrative, sizes are real.** Molecules are far too small and too many to show yet.';
    } else if (this.z > -6.85 && this.apart < 0.3) {
      k = 'dot';
      const e = Math.floor(Math.log10(this.stood));
      t =
        this.stood < 1.5
          ? '**Each dot is about one molecule**, placed at random.'
          : `**Each dot stands for about ${this.stood < 1e4 ? int(+this.stood.toPrecision(2)) : `${(this.stood / 10 ** e).toFixed(1)} × 10${sup(e)}`} molecules.** Dots are placed at random and show only how they fill space.`;
    } else {
      k = 'molecule';
      t =
        this.apart > 0.3
          ? `**Each sphere is one molecule.** The three gases of the air at the same instant, each drawn in a box of its own, 3.5 times its true size.`
          : this.pack > 0.3
            ? `**The same ${int(this.gas.N)} molecules, gathered by hand.** This move is an illustration, not a simulation.`
            : `**Each ${this.z < -7.2 ? 'pair of atoms' : 'sphere'} is one molecule** of ${int(this.gas.N)} computed one by one, at the true density${this.z > -7.9 ? '; drawn a little larger than life' : ''}.`;
    }
    if (t !== this.lastBadge) {
      this.lastBadge = t;
      this.badge = { kind: k, text: t };
      this.app.setBadge(this.badge);
      this.app.syncRate();
    }
  }
  private draw(r: THREE.WebGLRenderer): boolean {
    const room = AirChapter.room,
      st = this.app.stage,
      z = this.z,
      night = smooth(-5.3, -6.55, z);
    r.setRenderTarget(null);
    if (!room?.ready || night >= 1) {
      r.setClearColor(0x071226, 1);
      r.clear();
      st.renderBack(1);
      r.render(st.scene, st.camera);
      return true;
    }
    const W = Math.pow(10, z),
      cam = room.camera,
      v = st.camera;
    cam.fov = v.fov;
    cam.aspect = v.aspect;
    if (v.view?.enabled)
      cam.setViewOffset(
        v.view.fullWidth,
        v.view.fullHeight,
        v.view.offsetX,
        v.view.offsetY,
        v.view.width,
        v.view.height,
      );
    else cam.clearViewOffset();
    const dir = v.position.clone().normalize(),
      F = ROOM.focus;
    let D = Math.max(0.02, W / (2 * Math.tan((v.fov * Math.PI) / 360)));
    // stay inside the walls whatever the direction
    const lim = (f: number, d: number, a: number, b: number) =>
      d > 1e-4 ? (b - f) / d : d < -1e-4 ? (a - f) / d : 1e9;
    D = Math.min(D, lim(F.x, dir.x, 0.35, 5.72), lim(F.y, dir.y, 0.3, 2.72), lim(F.z, dir.z, -4.65, -0.34));
    if (st.rig.mode === 'fly') {
      const m = W / 10,
        c = (q: number, a: number, b: number) => Math.min(b, Math.max(a, q));
      cam.position.set(
        c(F.x + v.position.x * m, 0.35, 5.72),
        c(F.y + v.position.y * m, 0.12, 2.9),
        c(F.z + v.position.z * m, -4.75, -0.3),
      );
      st.rig.flyPos.set((cam.position.x - F.x) / m, (cam.position.y - F.y) / m, (cam.position.z - F.z) / m);
      D = Math.max(D, 0.8);
    } else cam.position.copy(F).addScaledVector(dir, D);
    cam.quaternion.copy(v.quaternion);
    cam.updateProjectionMatrix();
    const blur = Math.min(0.085, 0.085 * Math.pow(smooth(0.75, 0.004, D), 1.7));
    room.render(r, {
      blur,
      dim: 1 - 0.35 * smooth(-3, -5.5, z),
      night: smooth(-5.2, -6.0, z),
      refresh: z > -2.3 || this.frameN % 14 === 0 || this.frameN < 4,
    });
    if (night > 0) st.renderBack(night);
    r.clearDepth();
    r.render(st.scene, st.camera);
    return true;
  }
  parameters() {
    return {
      temperature_K: this.T,
      pressure_Pa: this.p,
      number_density_m3: this.p / (KB * this.T),
      picture_height_m: Math.pow(10, this.z),
      nitrogen_diameter_nm: this.gas.d[0],
      mean_free_path_nm: this.gas.mfp(0),
      volume_fraction: this.packInfo.solid,
    };
  }
}
