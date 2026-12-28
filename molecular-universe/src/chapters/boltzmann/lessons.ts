/** The explanations of chapter 5. Each step names the view of the scene that belongs to it. */
import type { Topic } from '../../app/chapter';

export type SceneName = 'layer' | 'phase' | 'encounter' | 'streams' | 'chaos';
export type TermName = 'rate' | 'stream' | 'force' | 'gain' | 'loss';
export interface Lesson extends Topic {
  steps: (Topic['steps'][0] & { view: [SceneName, string]; terms?: TermName[] })[];
}

export const LESSONS: Lesson[] = [
  {
    id: 'equation',
    name: 'The equation',
    title: 'What the equation says',
    steps: [
      {
        title: 'A count, not a list',
        view: ['layer', 'hill'],
        say: 'A gas has far too many molecules to follow one by one. Boltzmann asked something simpler: **how many molecules are here and fly this way?** That number is called $f$. The equation above says how $f$ changes.',
        more: '$f(\\mathbf x,\\mathbf v,t)$ depends on the place $\\mathbf x$, the velocity $\\mathbf v$ and the time $t$. Density, temperature, friction and the flow of heat all follow from it.',
        deep: 'The equation holds for a dilute gas, in which molecules meet in pairs. It does not need small gradients. That is why it also covers shock waves, microchannels and the upper atmosphere, where the equations of fluid mechanics fail.',
      },
      {
        title: 'Read it from left to right',
        view: ['layer', 'hill'],
        terms: ['rate', 'stream', 'force', 'gain', 'loss'],
        say: 'On the left of the equals sign molecules **move**: they fly on, and forces push them. On the right they **collide**. Some collisions bring molecules to the velocity you look at: that is the **+gain**. Others take molecules away from it: that is the **-loss**. Touch any term of the equation to see it at work.',
        more: 'Every term is a number of molecules per second, for one place and one velocity. The first term is the balance of all the others.',
        deep: '$\\mathbf v_1$ is the velocity of the partner, $f_1=f(\\mathbf v_1)$. A dash marks the two velocities that a collision turns into $\\mathbf v$ and $\\mathbf v_1$. $c_r=|\\mathbf v-\\mathbf v_1|$ is the relative speed, $\\sigma$ the differential cross-section and $\\Omega$ the direction of the relative velocity after the collision. The integrals run over all partners and all directions.',
      },
    ],
  },
  {
    id: 'f',
    name: 'Distribution f',
    title: 'The distribution function f',
    steps: [
      {
        title: 'Take a small volume of gas',
        view: ['layer', 'volume'],
        say: 'Argon fills the space between two walls. The upper wall is hot and slides to the right, the lower one is cold and slides to the left. The white box marks a small volume. Below, the same volume is enlarged. Every molecule has its own speed and direction: the arrows show both.',
        more: 'The volume has to be small compared with the distance between the walls and still hold a very large number of molecules.',
      },
      {
        title: 'Draw every velocity from one point',
        view: ['layer', 'origin'],
        say: 'Now all arrows slide until they start at the same point. Where a molecule **is** no longer matters, only how it **flies**. A tip on the right means flying right, a tip above means flying up, a tip far from the centre means fast. Each molecule has become one point.',
        more: 'This plane is called **velocity space**. A point in it is a velocity, $\\mathbf v=(v_x,v_y)$. The third component, $v_z$, points out of the screen.',
      },
      {
        title: 'Count the points: that is f',
        view: ['layer', 'hill'],
        say: 'Where many points lie close together, draw a high surface. Where there are few, draw a low one. This hill is the **distribution function** $f$. Its height tells you how many molecules have that velocity. Most of them are near the middle, and very fast ones are rare.',
        more: '$f(\\mathbf x,\\mathbf v,t)\\,d\\mathbf x\\,d\\mathbf v$ is the number of molecules in the small volume $d\\mathbf x$ whose velocities lie in the small range $d\\mathbf v$. The surface is summed over $v_z$.',
        deep: 'The surface is a histogram over many time steps, so it estimates $f$ averaged over the small volume. The gas is the same everywhere along the walls. Therefore all simulators at this height are counted, not only those in the box.',
      },
      {
        title: 'Another place, another hill',
        view: ['layer', 'move'],
        say: 'The volume now travels from wall to wall. Near the cold wall the hill is high and narrow. Near the hot wall it is low and wide, because the velocities are spread out more. Its top moves left and right, because the walls drag the gas along. So $f$ also depends on **where** you look.',
        more: 'Place, velocity and time make seven variables, $f(x,y,z,v_x,v_y,v_z,t)$. That is what makes the equation so hard to solve.',
        deep: 'Close to a wall $f$ has two halves: molecules that arrive from the gas and molecules that have just left the wall. A Maxwellian cannot represent that. The dashed curve in the plot shows the difference.',
      },
    ],
  },
  {
    id: 'phase',
    name: 'Phase space',
    title: 'Phase space',
    steps: [
      {
        title: 'One molecule, two pictures',
        view: ['phase', 'one'],
        say: 'Above, a molecule flies through a box. Below, the same molecule is a point in a diagram. **Sideways** is its position, so the point always stays right under the molecule. **Up and down** is its velocity. In the upper half it flies to the right, in the lower half to the left, and on the middle line it stands still. This diagram is called **phase space**.',
        more: 'The two axes are $x$ and $v_x$. A complete description needs six: $x,y,z$ and $v_x,v_y,v_z$. We draw the two that matter here.',
        deep: 'One point of phase space is the complete state of one molecule. If the forces are known, its path is fixed until the next collision.',
      },
      {
        title: 'Flying moves the point sideways',
        view: ['phase', 'fly'],
        say: 'Nothing pushes these three molecules, so each keeps its velocity and its point slides along a level line. The fast one lies high and slides quickly. The slow one lies near the middle and creeps. The third lies below the middle line and slides to the **left**, because it flies to the left. At a wall a molecule turns round, and its point changes to the other half.',
        more: 'The point moves with $\\dot x=v_x$: the higher it lies, the faster it goes.',
      },
      {
        title: 'A collision makes the point jump',
        view: ['phase', 'hit'],
        say: 'When A and B hit each other they are at the same place. In that instant their velocities change, but their positions do not. So both points **jump** straight up or down. This is the difference between the two sides of the equation: flying moves a point smoothly, a collision makes it jump.',
        more: 'Flight carries $f$ along smoothly, so it appears as a derivative, $\\mathbf v\\cdot\\nabla_{\\mathbf x}f$. A collision connects two distant velocities, so it appears as an integral.',
      },
      {
        title: 'All molecules at once',
        view: ['phase', 'all'],
        say: 'A cloud of argon is set free in the middle of the box. Every molecule gives one point. Where the points are dense, many molecules are at that place **and** have that velocity. The density of the points is $f$ again. The cloud leans over because the fast molecules run ahead, and collisions blur it.',
        deep: 'Without collisions the flow in phase space is incompressible (Liouville): $\\nabla_{\\mathbf x}\\cdot\\mathbf v+\\nabla_{\\mathbf v}\\cdot\\mathbf a=0$. The density of points stays the same along every path.',
      },
    ],
  },
  {
    id: 'rate',
    name: 'Change in time',
    title: 'The change in time',
    steps: [
      {
        title: 'Mark one cell',
        view: ['phase', 'cell'],
        terms: ['rate'],
        say: 'Choose a narrow range of positions and a narrow range of velocities: the white frame below. Above, it is a slice of the box. Molecules that are in this slice **and** fly at this speed are white in both pictures. The number beside the frame counts them. Tap the lower picture to move the frame.',
        more: 'Divided by the size of the frame, this number is $f$ at that place and velocity.',
      },
      {
        title: 'Watch the number change',
        view: ['phase', 'slope'],
        terms: ['rate'],
        say: 'The gas starts in the middle. At first the frame is almost empty. Then the molecules arrive and the number rises, and later it falls back and settles. The plot shows this curve. The first term of the equation, $\\partial f/\\partial t$, is its **slope**: large while the number changes quickly, zero when it stays the same.',
        deep: 'The small jumps are counting noise. A count of $N$ simulators scatters by about $\\sqrt N$.',
      },
      {
        title: 'Three ways in, three ways out',
        view: ['phase', 'budget'],
        terms: ['rate'],
        say: 'Why does the number change? Molecules **fly** in on the left and out on the right. A **force** pushes them in from below and out at the top. **Collisions** throw them in and out, from and to any velocity. The bars count all three, and their sum is the change. This sentence is the Boltzmann equation.',
        more: 'Wait until the gas has settled. All three bars are still there, but their sum is close to zero. A steady state is a balance, not a rest.',
        deep: 'The bars are measured in the simulation. Each time step consists of a push, a flight and a round of collisions, and after each of them the change of the count is noted. Solving the equation in such separate parts is the idea of DSMC.',
      },
    ],
  },
  {
    id: 'stream',
    name: 'Streaming',
    title: 'Streaming: the molecules fly',
    steps: [
      {
        title: 'Same place, different velocities',
        view: ['phase', 'five'],
        terms: ['stream'],
        say: 'Five molecules start at the same place. Two fly to the right, two to the left, one stands still. A moment later they are at five different places. In the lower picture the points above the middle line go right and those below go left, so the upright row turns into a slanted one. Nothing pulls it apart. **Each molecule only keeps its own velocity.**',
      },
      {
        title: 'The whole cloud leans over',
        view: ['phase', 'shear'],
        terms: ['stream'],
        say: 'The same with thousands of molecules and without collisions. The upper layers of the picture slide to the right, the lower layers to the left. The farther a layer is from the middle line, the faster it slides, like a pack of cards that is pushed at the top.',
        more: 'Each layer is shifted by the way it has flown: $f(\\mathbf x,\\mathbf v,t)=f_0(\\mathbf x-\\mathbf vt,\\mathbf v)$. The area of the pattern does not change.',
        deep: 'The streaks become ever thinner and never disappear. The density still becomes uniform, because it is a sum over all velocities. This is phase mixing, not relaxation: $H$ stays constant.',
      },
      {
        title: 'What the term counts',
        view: ['phase', 'row'],
        terms: ['stream'],
        say: 'Look at one velocity only, the row between the two lines. The white curve shows how many molecules with this velocity are at each place. It moves to the right and keeps its shape. In front of the hill the number **+rises**, because more molecules arrive than leave. Behind the hill it **-falls**.',
        more: 'The change per second is the velocity times the slope of the curve: $-v_x\\,\\partial f/\\partial x$. Where the curve is level, as many arrive as leave.',
      },
    ],
  },
  {
    id: 'force',
    name: 'Force',
    title: 'Force: the molecules are pushed',
    steps: [
      {
        title: 'A push changes the velocity',
        view: ['phase', 'push1'],
        terms: ['force'],
        say: 'A constant force acts to the right. This molecule first flies to the left. The force slows it down, turns it round and speeds it up. In the lower picture its point **rises** steadily, because the force adds the same amount of velocity every second. As the molecule also flies, the path is a curve.',
        more: '$\\dot v_x=a$ and $\\dot x=v_x$ together give a parabola.',
      },
      {
        title: 'All points rise together',
        view: ['phase', 'push'],
        terms: ['force'],
        say: 'Here flight is switched off for a moment, so that you see the force alone. Every molecule gains the same velocity per second. The whole cloud moves up and keeps its shape. Streaming moves molecules through **space**, a force moves them through **velocity**. Switch flight on again to see both.',
        more: 'The change per second at a fixed velocity is $-a\\,\\partial f/\\partial v_x$, the same form as streaming with $v$ in place of $x$.',
        deep: 'For gravity $\\mathbf a=\\mathbf g$, the same for all molecules. The velocity gained over one mean free path in air is a few parts in $10^{12}$ of the thermal speed. Therefore the term is often left out.',
      },
      {
        title: 'Force against flight',
        view: ['phase', 'settle'],
        terms: ['stream', 'force'],
        say: 'With flight and collisions back on, the force presses the gas against the right wall, and the molecules keep flying back. After a while both balance: the gas is dense on the right and thin on the left. Our atmosphere is held by the same balance, dense at the ground and thin above.',
        more: 'In equilibrium $n\\propto e^{\\,m a x/kT}$, the barometric law. It is the dashed curve in the plot.',
      },
    ],
  },
  {
    id: 'collide',
    name: 'Collisions',
    title: 'Collisions',
    steps: [
      {
        title: 'One collision, two pictures',
        view: ['encounter', 'two'],
        terms: ['gain', 'loss'],
        say: 'Above, two molecules meet. Below is the map of velocities: right means flying right, up means flying up. Before the collision A flies to the right and B to the left. When they touch, both leave in new directions, and **both points jump at the same moment**. A collision always changes two velocities.',
      },
      {
        title: 'Where can they land?',
        view: ['encounter', 'circle'],
        terms: ['gain', 'loss'],
        say: 'The same two molecules, hit a little differently each time. The new points always lie on the same **circle**. Its centre is the mean velocity of the two, its width is their relative speed. No collision can change these two. Every point of the circle is possible.',
        more: 'Momentum fixes the centre and energy fixes the radius. In three dimensions the circle is a sphere. Its points are the directions $\\Omega$ of the integral.',
        deep: 'For hard spheres all points of the sphere are equally likely, $\\sigma=d^2/4$.',
      },
      {
        title: 'Two streams make two hills',
        view: ['streams', 'hills'],
        terms: ['gain', 'loss'],
        say: 'Now thousands of molecules. Half of them fly to the right (amber), half to the left (blue). Above, they are mixed in the same space. On the map of velocities they form **two hills**. The hills are not places in the gas. The right hill means: many molecules fly to the right at about this speed.',
        more: 'The surface is $f(v_x,v_y)$, summed over $v_z$. It is the same everywhere in the box.',
      },
      {
        title: 'Collisions fill the gap',
        view: ['streams', 'fill'],
        terms: ['rate', 'gain', 'loss'],
        say: 'Time runs. Molecules from the two hills meet and are thrown anywhere onto the circle between them. The two hills sink and the gap fills up. After about three collisions per molecule only one round hill is left.',
        more: 'Space is uniform here and there is no force. So the whole change comes from the right-hand side: $\\partial f/\\partial t=Q(f,f)$.',
        deep: 'The surface solves the full equation for hard spheres with a spectral method on a grid of $32^3$ velocities. Above, DSMC solves the same problem with particles. Time is counted in mean collision times.',
      },
    ],
  },
  {
    id: 'gain',
    name: 'Gain and loss',
    title: 'Gain and loss',
    steps: [
      {
        title: 'Loss: one leaves',
        view: ['encounter', 'leave'],
        terms: ['loss'],
        say: 'Watch one velocity, the white frame on the map. Five molecules have it now. One of them, A, is hit. It still exists, but it flies differently, so its point is no longer in the frame. Five become four. This is the **-loss**: a collision takes a molecule away from this velocity.',
        more: 'The loss is counted by $f f_1$: how often do molecules with the velocity $\\mathbf v$ meet partners with $\\mathbf v_1$?',
      },
      {
        title: 'Gain: one arrives',
        view: ['encounter', 'arrive'],
        terms: ['gain'],
        say: 'Now neither A nor B has the velocity of the frame. They collide, and A leaves with exactly this velocity. Five become six. This is the **+gain**: a collision brings a molecule to this velocity.',
        more: 'The gain is counted by $f^{\\prime}f_1^{\\prime}$: how often do two molecules meet whose collision leads to $\\mathbf v$?',
        deep: 'Every collision has an inverse that is just as likely, with the same $c_r$, $\\sigma$ and $d\\Omega$. That is why both terms can be written under the same integral.',
      },
      {
        title: 'Count both',
        view: ['streams', 'count'],
        terms: ['gain', 'loss'],
        say: 'The two streams again, with a frame on the right one. **-Red** arrows are molecules that leave the frame in a collision, **+green** ones arrive. In a stream more leave than arrive, so the number falls. Put the frame in the middle: there more arrive than leave, and the number rises.',
        more: 'The curves are the two integrals of the equation, summed over the frame. The dots are collisions counted in the simulation.',
      },
      {
        title: 'Loss at every velocity',
        view: ['streams', 'loss'],
        terms: ['loss'],
        say: 'Now this count is made for **every** velocity and drawn as a height. **-Red** shows how many molecules each velocity loses per second. A velocity can only lose molecules that it has. So the loss is high where many molecules are, and it has two peaks, one for each stream.',
        more: 'The partner can have any velocity, so the integral becomes a collision frequency times $f$: the loss is $\\nu(\\mathbf v)\\,f(\\mathbf v)$.',
        deep: '$\\nu(\\mathbf v)=\\int\\sigma_T\\,c_r\\,f_1\\,d\\mathbf v_1$ grows with speed for hard spheres: a fast molecule meets more partners per second.',
      },
      {
        title: 'Gain at every velocity',
        view: ['streams', 'gain'],
        terms: ['gain'],
        say: '**+Green** shows how many molecules each velocity receives per second. Two molecules from opposite streams land anywhere on the circle between the streams. So the gain is spread out over the whole middle, even where there are no molecules yet. Both surfaces lie above the plane because both are counts, and a count is never negative. What matters is that they are high at **different** places.',
        more: 'The two low bumps at the sides come from gentle collisions within one stream. The gain is an average over spheres in velocity space, so it is smooth even where $f$ is not.',
        deep: 'Gain and loss have the same total, one per molecule and collision time. Only their distribution over the velocities differs.',
      },
      {
        title: 'Gain minus loss',
        view: ['streams', 'net'],
        terms: ['gain', 'loss'],
        say: 'Now subtract red from green. Where the surface rises above the plane, more molecules arrive than leave, and $f$ **+grows**. Where it dips below, $f$ **-shrinks**. Press “Let time run”: the landscape flattens until gain and loss are equal everywhere. From then on nothing changes.',
        more: 'The difference is the collision term, $Q(f,f)$, the whole right-hand side of the equation.',
      },
    ],
  },
  {
    id: 'equil',
    name: 'Equilibrium',
    title: 'Equilibrium',
    steps: [
      {
        title: 'Until gain equals loss',
        view: ['streams', 'settle'],
        terms: ['gain', 'loss'],
        say: 'The height is again the number of molecules, $f$. The colour tells you what happens to it: **+green** grows, **-red** shrinks. As time goes on the colour fades. At the end every velocity receives as many molecules as it loses.',
      },
      {
        title: 'Nothing changes, but nothing rests',
        view: ['streams', 'balance'],
        terms: ['gain', 'loss'],
        say: 'This gas is in equilibrium. Look at the frame: molecules keep leaving it and others keep arriving, as often as before. On average both numbers are the same, so the count stays. Equilibrium is a balance of collisions, not their end.',
        deep: 'The balance even holds for every pair of collision and inverse collision, $f^{\\prime}f_1^{\\prime}=f f_1$. This is called detailed balance.',
      },
      {
        title: 'Always the same shape',
        view: ['streams', 'shape'],
        terms: ['gain', 'loss'],
        say: 'Whatever the start, collisions lead to this one hill: **Maxwell’s distribution**. It is round, its top lies at the mean velocity, and its width is the temperature. Density, mean velocity and temperature are all that is left of the beginning.',
        more: '$$f=n\\left(\\frac{m}{2\\pi kT}\\right)^{3/2}e^{-m|\\mathbf v-\\mathbf u|^2/2kT}$$ On the way there Boltzmann’s $H=\\int f\\ln f\\,d\\mathbf v$ can only fall, as the plot shows.',
        deep: '$Q(f,f)=0$ exactly when $\\ln f$ is a sum of collision invariants, $\\ln f=a+\\mathbf b\\cdot\\mathbf v+cv^2$. That is a Maxwellian.',
      },
    ],
  },
  {
    id: 'moments',
    name: 'Moments',
    title: 'Moments: from molecules to a fluid',
    steps: [
      {
        title: 'Density: count the points',
        view: ['layer', 'n'],
        say: 'Below are the velocities of the molecules in the white box. How many are there? Every point counts the same: **one**. Divided by the size of the box, this is the **density**. It is the simplest sum over $f$. Such sums are called **moments**.',
        more: '$n=\\int f\\,d\\mathbf v$, the volume under the hill of $f$.',
      },
      {
        title: 'Flow velocity: take the mean',
        view: ['layer', 'u'],
        say: 'Add up all velocities and divide by their number. The result is the short white arrow: the **flow velocity**, the wind. Points on the right count as plus, points on the left as minus. Single molecules fly much faster than the wind, in all directions.',
        more: '$n\\mathbf u=\\int\\mathbf v f\\,d\\mathbf v$.',
      },
      {
        title: 'Temperature: how wide is the cloud?',
        view: ['layer', 'T'],
        say: 'Measure how far each point lies from the white cross, the mean velocity. Bright points are far away and count most. The mean of the squared distance is the **temperature**. Move the box to the hot wall: the cloud grows wider.',
        more: '$\\tfrac32 nkT=\\int\\tfrac m2 c^2 f\\,d\\mathbf v$ with the random velocity $\\mathbf c=\\mathbf v-\\mathbf u$.',
      },
      {
        title: 'Shear stress: motion that is handed on',
        view: ['layer', 'P'],
        say: 'Molecules carry their sideways motion up and down. **+Green**: motion to the right is carried up, or motion to the left down. **-Red**: the opposite. In a gas at rest both cancel. Here there is more red: motion to the right travels **down**, from the fast upper layers to the slow lower ones. This is friction.',
        more: '$P_{xy}=m\\int c_xc_y f\\,d\\mathbf v$. For a Maxwellian the four quarters cancel exactly. Stress is a sign that $f$ is not a Maxwellian.',
        deep: 'Navier–Stokes replaces this integral by $-\\mu\\,\\partial u/\\partial y$. In a rarefied gas that replacement fails, and one has to go back to $f$.',
      },
      {
        title: 'Heat flux: energy on its way',
        view: ['layer', 'q'],
        say: 'Molecules also carry energy, and fast ones carry most. **+Green** points take their energy up, **-red** ones down. There is a little more red: heat flows from the hot wall down to the cold one. The two sides almost cancel. What is left of them is the whole **heat flux**.',
        more: '$q_y=\\int\\tfrac m2c^2c_y f\\,d\\mathbf v$.',
        deep: 'Because it is a small difference of large sums, the heat flux needs many samples. This is the reason why DSMC calculations of slow flows take so long.',
      },
    ],
  },
  {
    id: 'invariants',
    name: 'Invariants',
    title: 'What collisions cannot change',
    steps: [
      {
        title: 'Before and after',
        view: ['encounter', 'sums'],
        terms: ['gain', 'loss'],
        say: 'Two molecules collide, each time in a new way. Three things never change: the **number** of molecules, their total **momentum** and their total **energy**. Compare the two columns of the table. On the map the cross stays where it is, and the distance between the points stays the same.',
        more: 'These quantities are the **collision invariants**: $\\psi=1,\\ \\mathbf v,\\ v^2$.',
      },
      {
        title: 'All gains and losses together',
        view: ['streams', 'cancel'],
        terms: ['gain', 'loss'],
        say: 'What one velocity loses, another one gains. So the **+green** volume above the plane is exactly as large as the **-red** volume below it. Added up over all velocities, collisions change nothing. The table shows the sums for molecules, momentum and energy.',
        more: '$$\\int\\psi\\,Q(f,f)\\,d\\mathbf v=0\\quad\\text{for}\\quad\\psi=1,\\ \\mathbf v,\\ v^2$$',
        deep: 'The spectral method keeps the number of molecules exactly and momentum and energy up to a small error. A projection after each step removes it.',
      },
      {
        title: 'Here fluid mechanics begins',
        view: ['streams', 'fluid'],
        terms: ['rate', 'stream', 'force'],
        say: 'Multiply the Boltzmann equation by 1, by the velocity or by its square, and add up all velocities. The right-hand side disappears. What remains are the laws for mass, momentum and energy: the **equations of fluid mechanics**.',
        more: 'They contain the stress and the heat flux, and these are not protected. The last line of the table is an example: its sum is not zero, collisions wear it down.',
        deep: 'Finding stress and heat flux without solving for $f$ is the closure problem. Chapman and Enskog solved it for small gradients and obtained Navier–Stokes.',
      },
    ],
  },
  {
    id: 'chaos',
    name: 'Molecular chaos',
    title: 'Molecular chaos',
    steps: [
      {
        title: 'What Boltzmann assumed',
        view: ['chaos', 'assume'],
        terms: ['gain', 'loss'],
        say: 'How often do two velocities meet? Boltzmann simply multiplied their numbers: $f$ times $f_1$. That is right only if two molecules that are about to collide **know nothing of each other**. He called this molecular chaos. Is it true? Here real paths are computed without this assumption.',
        more: 'With the product, one unknown function is enough. Without it, the equation for $f$ would contain a function of pairs, that one a function of triples, and so on.',
      },
      {
        title: 'Let us count',
        view: ['chaos', 'count'],
        terms: ['gain', 'loss'],
        say: 'Each point below is one collision of the gas above. Sideways is the velocity of one molecule, upwards that of its partner. We count all collisions and compare with the number that the product predicts. Wait for a few thousand: the ratio comes close to **1**.',
        more: 'The cloud is stretched a little along the falling diagonal. Molecules that fly against each other meet more often. The factor $c_r$ in the equation contains this. It predicts a correlation of $-1/7$.',
        deep: 'At this density the finite size of the spheres adds 0.2 % to the count (Enskog).',
      },
      {
        title: 'Where time gets its direction',
        view: ['chaos', 'time'],
        terms: ['gain', 'loss'],
        say: 'Before a collision the two are strangers. After it, each carries a trace of the other. The laws of mechanics work just as well backwards, but Boltzmann’s assumption is made only for the velocities **before** a collision. At this one point past and future differ, and that is why the gas always moves towards equilibrium.',
        deep: 'In a dilute gas the traces are carried away before the two meet again. Lanford proved in 1975 that the Boltzmann equation follows rigorously for hard spheres in the dilute limit, for a short time.',
      },
    ],
  },
];
/** How the list among the instruments is grouped. */
export const GROUPS: [string, string[]][] = [
  ['The unknown', ['equation', 'f', 'phase']],
  ['Left side: molecules move', ['rate', 'stream', 'force']],
  ['Right side: molecules collide', ['collide', 'gain']],
  ['What follows', ['equil', 'moments', 'invariants', 'chaos']],
];
