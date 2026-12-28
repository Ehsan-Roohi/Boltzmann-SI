import type * as THREE from 'three';
import { Chapter, type Region, type Topic, type TourStep } from '../app/chapter';
import { Pen } from '../app/pen';
import { SHARED } from '../engine/cloud';
import { group } from '../ui/controls';
import { clear, fmt, h } from '../ui/dom';
import { METHOD, type Problem } from './fluids/problem';
import { PlaneProblem, type PlaneAsk } from './fluids/plane';
import { ShockProblem, type ShockAsk } from './fluids/shock';
import { CavityProblem, type CavityAsk } from './fluids/cavity';
import {
  CreepProblem,
  ExpansionProblem,
  VaneProblem,
  type CreepAsk,
  type ExpansionAsk,
  type VaneAsk,
} from './fluids/open';

/** What a step of the explanation can ask of each flow. */
interface Asks {
  couette: PlaneAsk;
  fourier: PlaneAsk;
  shock: ShockAsk;
  cavity: CavityAsk;
  vacuum: ExpansionAsk;
  creep: CreepAsk;
  vane: VaneAsk;
}
type Id = keyof Asks;

/** Chapter 10: the same flows described by molecules, simulators, distributions, fields and networks. */
export class FluidsChapter extends Chapter {
  readonly id = 'molecules-to-fluids';
  readonly title = 'From molecules to fluid mechanics';
  readonly short = 'Flows';
  readonly blurb =
    'Seven classic flows, each described by several methods at once, with the origin of every curve stated.';
  readonly story = { 1: '', 2: '', 3: '' };
  frame3 = { w: 9, h: 7.7, dist: 16 };
  topics: Topic[] = [
    {
      id: 'couette',
      name: 'Sliding plates',
      title: 'One flow, many descriptions',
      steps: [
        {
          title: 'Every single atom',
          say: 'Argon between two plates. The upper plate slides to the right, the lower one to the left. Here every sphere is **one atom**. The computer moves all of them and works out each collision from their positions. Nothing is left out. This is **molecular dynamics**. The price: only a tiny piece of gas fits into the computer. This gap is 16 millionths of a millimetre wide.',
          more: 'The free path is half the gap, $\\mathrm{Kn}=0.5$. The plates move at $\\pm\\tfrac12\\sqrt{2RT_0}$.',
          deep: 'Molecular dynamics makes no assumption of molecular chaos. The atoms fill one per cent of the space, so that the gas is still nearly ideal.',
          do: () => this.ask('couette', { Kn: 0.5, box: 'md' }),
        },
        {
          title: 'A few stand for very many',
          say: 'On the right the same flow with the method of the last chapter. There each sphere stands for very many molecules, and chance decides who collides. The white arrows show the mean velocity of the gas at each height. Compare the two boxes: the arrows are the same, although the second method knows no real collisions. That makes flows of any size possible.',
          more: 'In the plot the white dots belong to the atoms and the blue ones to **DSMC**, the direct simulation Monte Carlo method.',
          do: () => this.ask('couette', { Kn: 0.5, box: 'both' }),
        },
        {
          title: 'A distribution instead of particles',
          say: 'The **Boltzmann equation** needs no particles at all. For every height it says how many molecules there are with each velocity. The mean velocity follows from that, and it is the [[#e2941c|amber]] line. The arrows of the simulators end on it. There is no noise any more, but the calculation is heavy: it has to deal with place and velocity at the same time.',
          more: 'The solution was computed beforehand with a fast spectral method for hard spheres, without simplifying the collision term. Switch on the kinetic model to see a simpler equation that runs in your browser.',
          deep: 'The kinetic model is that of Shakhov with $\\mathrm{Pr}=2/3$. From Newton to Boltzmann one gives up correlations between molecules: only binary collisions and molecular chaos remain.',
          do: () => this.ask('couette', { Kn: 0.5, lines: ['boltz'] }),
        },
        {
          title: 'Only mean values',
          say: 'Fluid mechanics, the equations of **Navier and Stokes**, knows only density, velocity and temperature. It assumes that every small volume is close to equilibrium, and in textbooks the gas sticks to the plates. The [[#a97bf0|violet]] line is its answer. In this thin gas it is wrong: beside the plate the real gas is much slower than the plate. It **slips**. The violet line also promises twice the friction.',
          more: 'With a slip condition at the walls the equations come closer. Switch on “with slip” to compare.',
          deep: 'Navier–Stokes follows from the Boltzmann equation to first order in the Knudsen number (Chapman–Enskog). At $\\mathrm{Kn}=0.5$ this expansion has no right to work.',
          do: () => this.ask('couette', { Kn: 0.5, lines: ['boltz', 'ns'], gap: true }),
        },
        {
          title: 'A network that has learned',
          say: 'The last description is a **neural network**. It has seen solutions of the Boltzmann equation at eight other Knudsen numbers, and from them it draws the [[#2fae78|green]] line for this one at once. It lies on the amber line. But the network knows no physics. Far away from what it has seen, nobody can say whether its answer is right.',
          more: 'It was trained at Kn = 0.08, 0.15, 0.3, 0.7, 1.4, 3, 7 and 14, and has about 1,300 parameters.',
          do: () => this.ask('couette', { Kn: 0.5, lines: ['boltz', 'ai'] }),
        },
        {
          title: 'From dense to thin',
          say: 'Now the gas gets thinner step by step. At first all lines are close together. Then the gas slips more and more, and the arrows shrink. The violet line hardly changes at all, because the free path does not appear in it. This is why thin gases, small channels and flight at great height need a kinetic description. Choose your own value on the right.',
          more: 'The Knudsen number goes from 0.1 to 10. The table at the end of the panel compares the friction of all methods.',
          do: () => this.ask('couette', { tries: [0.1, 0.2, 0.5, 1, 2, 5, 10], lines: ['boltz', 'ns'], gap: true }),
        },
      ],
    },
    {
      id: 'fourier',
      name: 'Heat',
      title: 'Heat between two plates',
      steps: [
        {
          title: 'Fast molecules carry the heat',
          say: 'The lower plate has 300 kelvin, the upper one 450. Molecules leave the hot plate fast ([[#ffb23e|amber]]) and the cold one slowly ([[#45bfe6|blue]]). In collisions they share out their energy. The curve in front of the gas shows the temperature at each height: the farther to the right, the hotter. In this fairly dense gas it runs nearly from plate to plate.',
          more: 'Kn = 0.1. White dots: mean values of the simulators. [[#e2941c|Amber]] line: the Boltzmann equation.',
          do: () => this.ask('fourier', { Kn: 0.1, lines: ['boltz'] }),
        },
        {
          title: 'The temperature jumps',
          say: 'Now the gas is thinner. Beside the hot plate it has only 409 kelvin, although the plate has 450. Half of the molecules there come from below, are slow, and have not met anybody on the way. So the temperature makes a **jump**. The [[#a97bf0|violet]] line is heat conduction as in the textbook. It knows no jump, and it promises three times as much heat as really flows.',
          more: 'Kn = 0.5. The heat flux of all methods is in the table at the end of the panel.',
          do: () => this.ask('fourier', { Kn: 0.5, lines: ['boltz', 'ns'], gap: true }),
        },
        {
          title: 'Everybody flies straight across',
          say: 'Here a free path is ten times as long as the gap. Fast molecules come down, slow ones go up, and at every height the mixture is the same. So the temperature is nearly the same everywhere. It is 367 kelvin, a little below the middle between the plates: slow molecules take longer to cross, so there are always more of them in the gap.',
          more: 'In free flight $$T=\\sqrt{T_c\\,T_h}$$ with the temperatures of the cold and the hot plate.',
          deep: 'The gas is then a superposition of two half-Maxwellians. Fourier’s law has lost its meaning long before: there is a heat flux, but no gradient that could drive it.',
          do: () => this.ask('fourier', { Kn: 10, lines: ['boltz', 'ns'], gap: true }),
        },
      ],
    },
    {
      id: 'shock',
      name: 'Shock wave',
      title: 'Inside a shock wave',
      steps: [
        {
          title: 'Fast in, slow and hot out',
          say: 'Gas comes in from the left at five times the speed of sound. It is cold, and all molecules move nearly alike. Then, within a few free paths, it is slowed down, squeezed and heated. This narrow zone is a **shock wave**, as in front of a supersonic aircraft. The curves below stand in line with the gas above them: it becomes slower, hotter and denser.',
          more: 'Look at the order. The temperature rises first, the density last: single fast molecules from behind run ahead against the stream.',
          deep: 'The end states follow from the conservation of mass, momentum and energy alone (Rankine–Hugoniot). The profile between them needs a theory of collisions.',
          do: () => this.ask('shock', { view: 'gas' }),
        },
        {
          title: 'How thick is a shock?',
          say: 'In most calculations a shock is a surface without thickness. In truth the density needs about two and a half free paths to rise. In ordinary air that would be a sixth of a thousandth of a millimetre. A molecule has only a handful of collisions on this way. There is no time for the gas to come to equilibrium.',
          more: 'Thickness means the rise of the density divided by its steepest slope, $$\\delta=\\frac{\\rho_2-\\rho_1}{(d\\rho/dx)_{max}}$$ White dots: the live simulation. Amber line: the Boltzmann equation.',
          do: () => this.ask('shock', { view: 'thick' }),
        },
        {
          title: 'Two crowds at the same place',
          say: 'The landscape counts the molecules. From left to right: the place. From front to back: the velocity along the flow. The height: how many there are. On the left stands one narrow ridge, the fast incoming gas. On the right one broad ridge, slow and hot. In between **both exist side by side**: those that have not collided yet, and those that have.',
          more: 'This is the distribution $f(x,v_x)$, summed over the two other directions of velocity.',
          do: () => this.ask('shock', { view: 'crowds' }),
        },
        {
          title: 'A cut through the landscape',
          say: 'The white line cuts the landscape and wanders through the shock. The plot shows the cut: how many molecules have which velocity. In front of the shock there is one peak, behind it another one. In the middle there are both, and the curve looks nothing like a Maxwell curve (dashed). Mean values cannot tell this. Use the slider to move the line yourself.',
          more: 'The dashed curve has the same density, mean velocity and temperature. Fluid mechanics would assume that the gas is close to it.',
          deep: 'Mott-Smith (1951) built a theory on exactly this picture: a mixture of the two end states whose shares change through the shock.',
          do: () => this.ask('shock', { view: 'cut' }),
        },
        {
          title: 'Where fluid mechanics fails',
          say: 'The [[#a97bf0|violet]] curve is Navier–Stokes. It assumes that the gas is never far from equilibrium, and inside a shock this is not true. So it makes the shock too thin, the more so the faster the gas comes in. The scene goes through several Mach numbers, and the plot collects the thickness. Outside the shock the same equations are right.',
          more: 'At Mach 2 Navier–Stokes gives about three quarters of the thickness, at Mach 10 only half.',
          do: () => this.ask('shock', { view: 'thick', ns: true, tries: [2, 3, 5, 8, 10] }),
        },
      ],
    },
    {
      id: 'cavity',
      name: 'Cavity',
      title: 'A box with a sliding lid',
      steps: [
        {
          title: 'The lid drags the gas along',
          say: 'A box, closed on all sides. Only its lid slides, always to the right. Molecules that touch the lid take some of its motion along and pass it on. The gas is pushed to the right under the lid, sinks at the right wall and returns below: a **vortex**. The white lines show this mean way. Every single molecule flies much faster, and in any direction.',
          more: 'The free path is nearly as long as the box, $\\mathrm{Kn}=0.89$. The lid moves with $U\\sin^2(\\pi x)$, so that nothing jumps in the corners.',
          do: () => this.ask('cavity', { id: 'cav_f1_hs', view: 'gas' }),
        },
        {
          title: 'A cold corner and a warm corner',
          say: 'The same box as a map of the temperature, now with a slow lid. All four walls have the same temperature, and yet the gas has not. At the upper left the lid pulls gas away: it expands and cools down. At the upper right the gas is squeezed into the corner and warms up. The difference is small, less than one degree, but it is there.',
          more: 'The walls have 300 kelvin. The lid moves at 18 m/s, and its friction hardly heats the gas.',
          do: () => this.ask('cavity', { id: 'cav_d1_hs', view: 'temp' }),
        },
        {
          title: 'Heat that runs from cold to warm',
          say: 'We learn that heat flows from warm to cold. The small arrows show where it really flows in this gas. **Red** arrows run from cold to warm, and that is most of the box. Tap on the map to mark a point: the blue arrow shows the way from warm to cold, the amber one the way of the heat. No law of nature is broken, for the lid keeps doing work on the gas.',
          more: 'Fourier’s law $\\mathbf q=-k\\nabla T$ knows only the temperature and would allow only the blue direction. In a thin gas the changes of the stress drive heat as well.',
          deep: 'That part appears at second order in the Knudsen number (Burnett). At low speed the temperature differences are small, and it wins. The paper by Akhlaghi, Roohi and Stefanov in the panel studies this flow.',
          do: () => this.ask('cavity', { id: 'cav_d1_hs', view: 'heat' }),
        },
        {
          title: 'Three ways to the same map',
          say: 'The map for the fast lid was made in three ways, and the scene shows them in turn. First the Boltzmann equation was solved directly. Then a neural network learned from this equation alone. The third is the simulation that runs on your device right now; it needs a while until its noise is gone. When methods that differ so much agree, we may trust the result.',
          more: 'The two plots compare all three along two lines through the box.',
          do: () => this.ask('cavity', { id: 'cav_f1_hs', view: 'temp', tries: ['ref', 'pinn', 'dsmc'] }),
        },
      ],
    },
    {
      id: 'vacuum',
      name: 'Into vacuum',
      title: 'When a wall disappears',
      steps: [
        {
          title: 'Into empty space',
          say: 'A gas fills the left quarter of a long box. The rest is empty. Then the wall is gone. Spheres that move to the right are [[#ffb23e|amber]], those that move to the left [[#45bfe6|blue]]. The gas rushes out, and behind the opening soon hardly anything moves to the left any more. The dots below stand in line with the box and show the density at each place.',
          more: 'Before the release the free path was 5 % of the width of the gas.',
          do: () => this.ask('vacuum', { Kn: 0.05 }),
        },
        {
          title: 'If nobody ever met',
          say: 'In this gas the molecules never collide. Each one flies straight on with the velocity that it happened to have when the wall vanished. The fast ones arrive early, the slow ones late. So the density can be worked out exactly from the Maxwell curve: the [[#e2941c|amber]] line. The dots follow it from the first moment to the last.',
          more: 'With $c=\\sqrt{RT_0}$ the density is $$\\frac{n}{n_0}=\\tfrac12\\left[\\mathrm{erf}\\frac{L_0-x}{\\sqrt2\\,ct}+\\mathrm{erf}\\frac{L_0+x}{\\sqrt2\\,ct}\\right]$$',
          do: () => this.ask('vacuum', { Kn: 1000, lines: ['free'] }),
        },
        {
          title: 'If they met all the time',
          say: 'Here collisions are frequent, and the gas moves as a whole. The news that the wall is gone runs back into the gas with the speed of sound. Left of the dashed line nobody has noticed anything yet, and the gas is still at rest. The [[#a97bf0|violet]] line is the exact solution for a gas with very many collisions. The dots follow it, except at the thin front.',
          more: 'It is the rarefaction wave of the Euler equations: $n/n_0=\\left(\\tfrac34-\\tfrac14\\,\\tfrac{x-L_0}{a_0t}\\right)^3$ with the speed of sound $a_0$. The run ends before the wave reaches the closed end.',
          do: () => this.ask('vacuum', { Kn: 0.02, lines: ['free', 'wave'], end: 0.75 }),
        },
        {
          title: 'One gas, two temperatures',
          say: 'The curves now show the temperature, measured in two directions. **Along** the box it falls quickly, because fast and slow molecules sort themselves out by distance: at each place all have nearly the same speed. **Across** the box nothing sorts them. Only collisions could even out the difference, and at the front there are none left. The gas has two temperatures at once.',
          more: 'Temperature measures the spread of the velocities in one direction, $kT_x=m\\langle(v_x-u)^2\\rangle$.',
          deep: 'The temperature across the flow freezes at the value it had when collisions became too rare. The same happens in the plume of a rocket in space and in molecular beams.',
          do: () => this.ask('vacuum', { Kn: 0.2, view: 'T' }),
        },
      ],
    },
    {
      id: 'creep',
      name: 'Two chambers',
      title: 'A pump without moving parts',
      steps: [
        {
          title: 'More come from the cold side',
          say: 'Two chambers, joined by a narrow slit. The left one is cold, the right one hot. At the start both have the same pressure. In ordinary air nothing would happen. But this gas is thin, and a molecule in the slit flies straight through. The arrows count who crosses: more come from the cold side. There the molecules are slower, but there are twice as many of them.',
          more: 'The stream through a small hole is $\\tfrac14 n\\bar c$. At equal pressure $n\\propto1/T$ and $\\bar c\\propto\\sqrt T$, so the stream goes as $1/\\sqrt T$: from the cold side 1.41 times as many.',
          do: () => this.ask('creep', { Kn: 10, from: 1, fresh: true }),
        },
        {
          title: 'It ends when the streams are equal',
          say: 'So the hot chamber fills up until as many molecules leave it as enter it. Then nothing changes any more. Look at the bars: the pressure on the hot side is now higher by more than a third. No piston, no valve, nothing that turns. The difference in temperature alone has pumped the gas from the cold side to the hot one, and holds it there.',
          more: 'Equal streams mean $n_1\\sqrt{T_1}=n_2\\sqrt{T_2}$, and so $$\\frac{p_1}{p_2}=\\sqrt{\\frac{T_1}{T_2}}=0.71$$',
          deep: 'The run ends near 0.73. The slit is a tenth of the wall, and molecules that have just come through it are still in the chamber. Osborne Reynolds found the effect in 1879 with porous plugs and named it thermal transpiration.',
          do: () => this.ask('creep', { Kn: 10, from: 0.735 }),
        },
        {
          title: 'In a denser gas it fades',
          say: 'Now the gas is denser, and molecules meet each other in the slit. As soon as the pressure on one side is higher, it pushes the gas through as a whole, and most of the difference is lost. The effect needs free flight through the opening. In very fine pores that holds even at normal pressure. So a porous plug with a hot and a cold side is a pump without moving parts.',
          more: 'The lower plot shows where long runs end, from dense to thin gas. A chain of such stages is called a Knudsen compressor.',
          do: () => this.ask('creep', { Kn: 0.3, from: 0.735, fresh: true }),
        },
      ],
    },
    {
      id: 'vane',
      name: 'Light mill',
      title: 'What turns the light mill?',
      steps: [
        {
          title: 'The warm side kicks harder',
          say: 'In the light mill of the first chapter small vanes turn in a glass bulb. Light warms their black sides. Here is one vane, seen from its edge: the [[#ffb23e|left face]] is hot, the [[#45bfe6|right one]] is cold. Molecules that touch the hot face leave it faster and kick back harder. So the pressure on the hot face is a little larger, and the vane is pushed away from it. It is not the light that pushes.',
          more: 'The numbers give the pressure in units of the pressure in the bulb. In free flight the difference is $\\tfrac12\\left(\\sqrt{T_h/T_c}-1\\right)=0.11$.',
          do: () => this.ask('vane', { Kn: 0.5, view: 'push' }),
        },
        {
          title: 'The gas creeps around the edges',
          say: 'The white arrows show the mean motion of the gas. Around the edges it creeps from the cold side to the hot one, just as it crept through the slit between the two chambers. The [[#ffb23e|amber]] arrows show where along its height the vane is pushed. In thin gas it is pushed everywhere alike. In denser gas the push fades, and first in the middle: there collisions even out the pressure. The edges hold out longer.',
          more: 'The scene changes between a thin gas, Kn = 3, and a denser one, Kn = 0.1. The arrows come from long runs of the same solver, because this motion is a hundred times slower than the molecules.',
          deep: 'The force has a part from the whole area, as Reynolds and Maxwell discussed in 1879, and one from a zone about a free path wide at the edges, which Einstein estimated in 1924.',
          do: () => this.ask('vane', { tries: [3, 0.1], view: 'flow' }),
        },
        {
          title: 'Not too thin, not too dense',
          say: 'When is the push strongest? In a dense gas the difference between the two faces evens out. In a very thin gas there are too few molecules to push. In between there is a best pressure, about a ten-thousandth of normal air. The scene goes from dense to thin, and the plot collects the force. That is why the mill stands still in open air, and in a perfect vacuum as well.',
          more: 'The plot is for a vane 1.5 cm high with the two temperatures of the scene. In a real mill the difference is much smaller, and so is the force.',
          do: () => this.ask('vane', { tries: [0.05, 0.1, 0.2, 0.5, 1, 3, 10], view: 'push' }),
        },
      ],
    },
  ];
  private pid: Id = 'couette';
  private p: Problem | null = null;
  private pen!: Pen;
  private root!: THREE.Group;
  private body!: HTMLElement;
  private tab!: HTMLElement;
  private playing = true;
  private tUI = 0;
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
      say: 'Two plates slide in opposite directions. On the left real atoms, computed one by one. On the right simulators, each standing for very many. The mean velocity of the gas comes out the same.',
      do: () => this.app.openTopic('couette', 1),
      time: 16,
    },
    {
      say: 'The amber line is the Boltzmann equation, the violet one ordinary fluid mechanics. In a thin gas the violet line is wrong, because the gas slips along the plates.',
      do: () => this.app.openTopic('couette', 3),
    },
    {
      say: 'The inside of a shock wave at Mach 5. The landscape counts molecules by place and velocity. In the middle there are two crowds at the same place, one fast and one slow.',
      do: () => this.app.openTopic('shock', 2),
      time: 16,
    },
    {
      say: 'A box with a sliding lid, seen as a map of the temperature. Red arrows show heat that runs from cold to warm. That happens in a thin gas.',
      do: () => this.app.openTopic('cavity', 2),
    },
    {
      say: 'A gas released into empty space. Left of the dashed line it is still at rest: the news travels back with the speed of sound.',
      do: () => this.app.openTopic('vacuum', 2),
      time: 16,
    },
    {
      say: 'Two chambers joined by a slit. More molecules come from the cold side, until the pressure on the hot side is higher by a third. A pump in which nothing moves.',
      do: () => this.app.openTopic('creep', 0),
      time: 18,
    },
    {
      say: 'And the vane of the little light mill from the opening room. Molecules leave the hot face faster and kick back harder. It is not the light that pushes.',
      do: () => this.app.openTopic('vane', 0),
    },
  ];
  /** Prepare the experiment that belongs to a step of an explanation. */
  private ask<T extends Id>(id: T, o: Asks[T]): void {
    if (this.pid !== id || !this.p) this.open(id);
    (this.p as unknown as Problem<Asks[T]>).ask(o);
    this.playing = true;
    this.aim();
    this.app.syncTransport();
  }
  /** Look at the present picture from where all of it can be seen. */
  private aim(relayout = false): void {
    if (!this.p) return;
    const q = this.p.shot(this.app.narrow);
    this.frame3.w = q.w;
    this.frame3.h = q.h;
    this.app.stage.rig.flyTo(
      { target: [q.at[0], q.at[1], q.at[2]], yaw: q.yaw, pitch: q.pitch, dist: this.frame3.dist },
      1.2,
    );
    if (relayout) this.app.layout();
  }
  private make(id: Id): Problem {
    const a = this.app,
      q = this.pen,
      r = () => {
        if (this.pid === id && this.p) {
          this.table();
          this.setBadgeOf();
        }
      },
      m = () => this.aim(true);
    const p =
      id === 'couette' || id === 'fourier'
        ? new PlaneProblem(a, q, r, m, id)
        : id === 'shock'
          ? new ShockProblem(a, q, r, m)
          : id === 'cavity'
            ? new CavityProblem(a, q, r, m)
            : id === 'vacuum'
              ? new ExpansionProblem(a, q, r, m)
              : id === 'creep'
                ? new CreepProblem(a, q, r, m)
                : new VaneProblem(a, q, r, m);
    return p as unknown as Problem;
  }
  enter(root: THREE.Group, panel: HTMLElement): void {
    this.root = root;
    this.pen = new Pen(this.app);
    this.p = null;
    const r = this.app.stage.rig;
    r.min = 5;
    r.max = 60;
    r.onTap = (x, y) => this.p?.tap(x, y);
    SHARED.uFog0.value = 30;
    this.body = h('div');
    panel.append(this.body);
  }
  exit(): void {
    this.p?.stop();
    this.p = null;
    this.pen.clear();
  }
  reset(): void {
    this.p?.reset();
    this.playing = true;
    this.table();
    this.setBadgeOf();
  }
  private setBadgeOf(): void {
    if (!this.p) return;
    this.badge = this.p.badge();
    this.app.setBadge(this.badge);
  }
  /** Change to another flow: its panel is built here, its scene by the request that follows. */
  private open(id: Id): void {
    this.p?.stop();
    for (const q of this.plots) q.dispose();
    this.pid = id;
    const p = (this.p = this.make(id));
    p.root = this.root;
    clear(this.body);
    this.tab = h('div', { class: 'meth' });
    this.key = '';
    this.body.append(...p.panel(), group('Where the numbers come from', this.tab));
    this.plots = p.plots;
  }
  private table(): void {
    if (!this.tab || !this.p) return;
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
    this.pen.begin();
    this.p.frame(dt, this.playing);
    this.pen.end();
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
    return this.p?.parameters() ?? {};
  }
}
