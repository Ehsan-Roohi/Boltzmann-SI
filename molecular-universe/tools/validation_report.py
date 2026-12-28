"""Write VALIDATION.md and docs/validation/*.png from the results in validation/.

Usage: npx tsx scripts/validate.ts              (about 25 minutes on one core; writes validation/parts/*.json)
       node tools/gpu_check.mjs                 (needs a build and Chrome; writes validation/parts/gpu.json)
       npx vitest run --reporter=json --outputFile=validation/tests.json
       python3 tools/validation_report.py
"""

import datetime, glob, json, os, re
import numpy as np
import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
os.makedirs('docs/validation', exist_ok=True)
P = {json.load(open(f))['name']: json.load(open(f)) for f in glob.glob('validation/parts/*.json')}
text = open('validation/tests.json').read().replace(os.getcwd() + '/', '')  # no paths of this computer
open('validation/tests.json', 'w').write(text)
TESTS = json.loads(text)
DSMC, BOLTZ, NS, AI, MD, INK, DIM = '#1f83b4', '#c9740c', '#7c4fd6', '#1c8a5f', '#33475f', '#1b2a3d', '#66758a'
plt.rcParams.update(
    {
        'font.family': 'DejaVu Sans',
        'font.size': 9,
        'axes.edgecolor': '#b9c4d0',
        'axes.labelcolor': INK,
        'text.color': INK,
        'xtick.color': DIM,
        'ytick.color': DIM,
        'axes.spines.top': False,
        'axes.spines.right': False,
        'axes.grid': True,
        'grid.color': '#e6ebf0',
        'grid.linewidth': 0.7,
        'axes.axisbelow': True,
        'legend.frameon': False,
        'legend.fontsize': 8,
        'lines.linewidth': 2,
        'axes.titlesize': 9.5,
        'axes.titleweight': 'bold',
        'axes.titlelocation': 'left',
        'savefig.dpi': 170,
        'figure.facecolor': 'white',
    }
)


def day(t):
    """The day of a run where it was made; the files hold universal time."""
    return datetime.datetime.fromisoformat(t.replace('Z', '+00:00')).astimezone().date().isoformat()


def fig(n, w=9.6, h=3.3):
    return plt.subplots(1, n, figsize=(w, h), constrained_layout=True)


def save(f, name):
    f.savefig(f'docs/validation/{name}.png')
    plt.close(f)


def dots(ax, x, y, c, label, e=None, m='o', s=5):
    ax.errorbar(x, y, yerr=e, fmt=m, ms=s, color=c, mec='white', mew=0.6, elinewidth=1, label=label, zorder=5)


# ---- figures ---------------------------------------------------------------------------------------------------
c = P['md']['curves']
f, a = fig(2)
x, y, m = map(np.array, (c['path']['x'], c['path']['y'], c['path']['mean']))
a[0].bar(x, y, width=x[1] - x[0], color=MD, alpha=0.35, label='molecular dynamics', edgecolor='white', linewidth=0.6)
a[0].plot(x, np.exp(-x / m) / m, color=INK, label='exponential law with the same mean')
a[0].set(title='Free paths of nitrogen in air', xlabel='Length of a free flight (nm)', ylabel='Probability per nm')
a[0].legend()
q = np.array(c['chaos'])
a[1].fill_between(
    q[:, 0],
    1 - 1 / np.sqrt(q[:, 0]),
    1 + 1 / np.sqrt(q[:, 0]),
    color='#dfe6ee',
    lw=0,
    label='one standard deviation of a random count',
)
a[1].plot(q[:, 0], q[:, 1], color=MD, label='molecular dynamics, 5,000 argon atoms')
a[1].axhline(1, color=INK, lw=1)
a[1].set(
    title='Collisions counted over molecular chaos',
    xlabel='Collisions so far',
    ylabel='Counted / predicted',
    ylim=(0.97, 1.04),
)
a[1].legend()
save(f, 'molecular-dynamics')

c = P['dsmc']['curves']
f, a = fig(2)
k = list(c['rate'])
v = [c['rate'][q] for q in k]
mk = {'NTC': ('o', DSMC), 'MFS': ('s', BOLTZ), 'SBT': ('^', AI)}
for s in ('NTC', 'MFS', 'SBT'):
    idx = [i for i, q in enumerate(k) if q.startswith(s)]
    dots(a[0], [0, 1, 2], [v[i] for i in idx], mk[s][1], s, m=mk[s][0], s=7)
a[0].axhline(1, color=INK, lw=1.2)
a[0].set(
    title='Collisions counted over theory, 300 particles per cell',
    xticks=[0, 1, 2],
    xticklabels=[q.split()[1] for q in k[:3]],
    ylim=(0.99, 1.01),
    xlim=(-0.5, 2.5),
    ylabel='Ratio',
)
a[0].legend(ncol=3, loc='upper center')
n = c['noise']
dots(a[1], n['M'], n['err'], DSMC, 'measured')
a[1].plot(n['M'], n['theory'], color=INK, lw=1.4, label=r'$\sqrt{2/(3N_cM)}$')
a[1].set(
    xscale='log',
    yscale='log',
    title='Scatter of the cell temperature',
    xlabel='Independent samples M',
    ylabel='Relative standard error',
)
a[1].legend()
save(f, 'dsmc')

c = P['relax']['curves']
f, a = fig(2)
a[0].plot(c['t'], c['boltzmann'], color=BOLTZ, label='Boltzmann equation, spectral method')
dots(a[0], c['t'][::3], c['dsmc'][::3], DSMC, 'DSMC, 360,000 simulators')
a[0].set(title='Two opposing streams lose their direction', xlabel='Time (mean collision times)', ylabel='$T_x/T$')
a[0].legend()
a[1].plot(c['t'], c['H'], color=BOLTZ)
a[1].axhline(-1.5 * np.log(2 * np.pi) - 1.5, color=INK, lw=1.2, ls=(0, (4, 3)), label='Maxwellian')
a[1].set(title="Boltzmann's H", xlabel='Time (mean collision times)', ylabel='H per molecule')
a[1].legend()
save(f, 'relaxation')

f, a = fig(3, 12.6, 3.6)
for j, (k, name) in enumerate(
    (('couette', 'Friction between sliding plates'), ('fourier', 'Heat flux between plates'))
):
    r = P['plates']['curves'][k]
    K = [q['Kn'] for q in r]
    col = lambda s: [q[s] / q['free'] for q in r]
    a[j].plot(K, col('ns'), color=NS, label='Navier–Stokes with slip')
    a[j].plot(K, col('model'), color=BOLTZ, ls=(0, (4, 3)), lw=1.6, label='Shakhov model')
    a[j].plot(K, col('boltzmann'), color=BOLTZ, label='Boltzmann equation')
    a[j].plot(K, col('network'), color=AI, lw=0, marker='x', ms=7, mew=1.8, label='network, unseen cases')
    dots(a[j], K, col('dsmc'), DSMC, 'DSMC')
    a[j].axhline(1, color=INK, lw=1, ls=(0, (1, 2)))
    a[j].set(xscale='log', title=name, xlabel='Knudsen number', ylabel='Relative to free flight')
    a[j].legend(loc='lower right')
r = P['plates']['curves']['couette'][2]
a[2].plot(np.array(r['y']), r['prof'], color=BOLTZ, label='Boltzmann equation')
dots(a[2], r['yD'][::3], r['profD'][::3], DSMC, 'DSMC', s=4)
if 'yN' in r:
    a[2].plot(r['yN'], r['profN'], color=AI, lw=1.2, label='network')
a[2].set(title='Velocity across the gap, Kn = 0.5', xlabel='y / L', ylabel='u / $v_0$')
a[2].legend()
save(f, 'plates')

f, a = plt.subplots(2, 3, figsize=(11.4, 5.6), constrained_layout=True, sharex=False)
for j, M in enumerate(('2', '5', '8')):
    c = P['shock']['curves'][M]
    m = float(M)
    r2 = 4 * m * m / (m * m + 3)
    T2 = (5 * m * m - 1) * (m * m + 3) / (16 * m * m)
    x, X = np.array(c['x']), np.array(c['X'])
    lim = (-8, 8) if j == 0 else (-7, 6)
    src = 'published DSMC' if j == 0 else 'published deterministic solution'
    for s, (l, h, co, nm) in {'rho': (1, r2, DSMC, 'density'), 'T': (1, T2, BOLTZ, 'temperature')}.items():
        a[0, j].plot(X, (np.array(c['pub'][s]) - l) / (h - l), color=INK, lw=1.2, label=src if s == 'rho' else None)
        dots(a[0, j], x[::2], (np.array(c[s])[::2] - l) / (h - l), co, f'{nm}, this project', s=4)
    for s, co, nm in (('sigma', NS, 'normal stress'), ('q', AI, 'heat flux')):
        a[1, j].plot(X, c['pub'][s], color=INK, lw=1.2, label=src if s == 'sigma' else None)
        dots(a[1, j], x[::2], np.array(c[s])[::2], co, f'{nm}, this project', s=4)
    a[0, j].set(title=f'Mach {M}', xlim=lim, ylabel='Scaled from 0 to 1' if j == 0 else '')
    a[1, j].set(xlim=lim, xlabel='x / λ₁', ylabel='Units of the open benchmark' if j == 0 else '')
    if j == 0:
        a[0, 0].legend(loc='lower right')
        a[1, 0].legend(loc='upper right', fontsize=7)
        a[1, 0].set_ylim(-0.08, 0.125)
save(f, 'shock')

f, a = fig(3, 11.4, 3.4)
x = (np.arange(40) + 0.5) / 40
for id_, co, nm in (('cav_f1_hs', DSMC, 'Mach 0.55'), ('cav_f2_hs', BOLTZ, 'Mach 1.1')):
    c = P['cavity']['curves'][id_]
    for j, (k, t, xl) in enumerate(
        (
            ('ux', 'Horizontal velocity, vertical centreline', 'y / L'),
            ('uy', 'Vertical velocity, horizontal centreline', 'x / L'),
            ('T', 'Temperature, horizontal centreline', 'x / L'),
        )
    ):
        a[j].plot(x, c[k]['pub'], color=INK, lw=1.2, label='published solution' if co == BOLTZ else None)
        dots(a[j], x, c[k]['dsmc'], co, f'{nm}, this project', s=4)
        a[j].set(title=t, xlabel=xl)
a[0].set_ylabel('u / U')
a[1].set_ylabel('v / U')
a[2].set_ylabel(r'$(T/T_0-1)\,\sqrt{RT_0}/U$')
a[0].legend(loc='upper left')
save(f, 'cavity')

c = P['steps']['curves']
f, a = fig(2)
th = c['theory']
for j, (k, t, xl) in enumerate(
    (
        ('dx', 'Cells that are too large', 'Cell size Δx / λ'),
        ('dt', 'Time steps that are too long', 'Time step Δt / τ'),
    )
):
    q = np.array(c[k])
    a[j].plot(th['d'], th[k], color=INK, lw=1.4, label='leading error of the viscosity, with slip')
    dots(a[j], q[:, 0], q[:, 1], DSMC, 'DSMC', q[:, 2])
    a[j].set(title=t, xlabel=xl, ylabel='Friction over that of a fine run', ylim=(0.9, 3), xlim=(0, 5.3))
    a[j].legend(loc='upper left')
save(f, 'cells-and-steps')

c = P['small']['curves']
f, a = fig(2)
v, r = c['vane'], c['creep']
dots(a[0], v['Kn'], v['force'], DSMC, 'DSMC', v['err'])
a[0].axhline(c['free'], color=INK, lw=1.2, label='free flight, exact')
a[0].set(
    xscale='log',
    title='Force on a heated vane',
    xlabel='Knudsen number',
    ylabel='Force / (p₀ × area)',
    ylim=(0, 0.13),
)
a[0].legend(loc='lower right')
dots(a[1], r['Kn'], r['ratio'], DSMC, 'DSMC', r['err'])
a[1].axhline(np.sqrt(r['T1'] / r['T2']), color=INK, lw=1.2, label=r'free flight, small opening: $\sqrt{T_1/T_2}$')
a[1].axhline(c['slitLimit'], color=INK, lw=1.2, ls=(0, (4, 3)), label='free flight, this opening')
a[1].set(
    xscale='log',
    title='Thermal transpiration through a slit',
    xlabel='Knudsen number',
    ylabel='Pressure, cold over hot side',
    ylim=(0.68, 1),
)
a[1].legend()
save(f, 'small-flows')

c = P['networks']['curves']
f, a = fig(2)
V = [
    'initial state built in',
    'initial state built in, with conservation',
    'initial state as a penalty',
    'penalty, with conservation',
]
for k, co in zip(V, (AI, DSMC, BOLTZ, NS)):
    q = np.array(c[k]['H'])
    a[0].plot(q[:, 0], 100 * q[:, 2], color=co, lw=1.6, ls='-' if 'penalty' not in k else (0, (4, 2)), label=k)
a[0].set(
    title='Error against the exact solution',
    xlabel='Training steps',
    ylabel='Per cent, L2 over all times',
    yscale='log',
    ylim=(0.2, 400),
)
a[0].legend(loc='upper right', fontsize=7.5)
a[1].barh(range(4), [100 * c[k]['e'] for k in V], height=0.36, color=AI, label='error of f, L2')
a[1].barh(
    [i + 0.4 for i in range(4)],
    [100 * c[k]['dm'] for k in V],
    height=0.36,
    color=DSMC,
    label='mass that appeared or vanished',
)
a[1].set(
    yticks=[i + 0.2 for i in range(4)],
    yticklabels=V,
    xscale='log',
    xlabel='Per cent',
    title='Price of leaving out what is known',
)
a[1].set_ylim(4.6, -0.4)
a[1].legend(loc='lower center', ncol=2, fontsize=7.5)
a[1].grid(axis='y', visible=False)
save(f, 'networks')

if 'gpu' in P:
    c = P['gpu']['curves']
    f, a = fig(3, 11.8, 3.4)
    q = np.array(c['relax'])
    a[0].plot(q[:, 0], q[:, 2], color=INK, lw=1.4, label='exp(−νt), exact')
    dots(a[0], q[:, 0], q[:, 1], DSMC, 'graphics card')
    a[0].set(title='A temperature difference decays', xlabel='νt', ylabel='Relative to the start')
    a[0].legend()
    q = np.array(c['free'])
    a[1].plot(q[:, 0], q[:, 2], color=INK, lw=1.4, label='exact integral')
    dots(a[1], q[::2, 0], q[::2, 1], DSMC, 'graphics card', s=4)
    a[1].set(
        title='Density ahead of a cylinder, no collisions', xlabel='Distance from the centre (radii)', ylabel='n / n∞'
    )
    a[1].legend()
    q = np.array(c['bow'])
    a[2].plot(q[:, 0], q[:, 1], color=DSMC, label='density')
    a[2].plot(q[:, 0], q[:, 3], color=BOLTZ, label='temperature')
    for v_, t in ((3.571, 'density jump'), (8.68, 'temperature jump'), (9.333, 'total temperature')):
        a[2].axhline(v_, color=INK, lw=1, ls=(0, (4, 3)))
        a[2].text(q[0, 0], v_ + 0.12, t, fontsize=7.5, color=DIM)
    a[2].set(
        title='Bow shock at Mach 5, Kn = 0.05',
        xlabel='Distance from the centre (radii)',
        ylabel='Relative to the free stream',
        ylim=(0, 12),
    )
    a[2].legend(loc='center left')
    save(f, 'graphics-card')

# ---- text ------------------------------------------------------------------------------------------------------
ORDER = ['md', 'dsmc', 'relax', 'deterministic', 'plates', 'shock', 'cavity', 'steps', 'small', 'networks', 'gpu']
ORDER = [k for k in ORDER if k in P]
ALL = [q for k in ORDER for q in P[k]['checks']]
ok = sum(q['pass'] for q in ALL)
esc = lambda s: str(s).replace('|', '\\|')


def table(k):
    return '| Check | Result | Reference | Tolerance | |\n|---|---|---|---|---|\n' + '\n'.join(
        f"| {esc(q['what'])} | {esc(q['got'])} | {esc(q['ref'])} | {esc(q['limit'])} | {'pass' if q['pass'] else '**fail**'} |"
        for q in P[k]['checks']
    )


def img(n, alt):
    return f'![{alt}](docs/validation/{n}.png)'


S = {
    'md': (
        'Molecular dynamics',
        'Chapters 1, 2, 3 and 6, the test of molecular chaos in chapter 5 and the atoms between sliding plates in chapter 10 use event-driven hard-sphere dynamics. Between collisions the motion is exact, so there is no time step and no integration error. The run below has 6,500 molecules of air at 20 °C and 1 atm in a periodic box.',
        'molecular-dynamics',
        'Free paths and collision counts of the molecular dynamics',
        'The measured mean free path and collision rate agree with theory within the statistical error. The lengths of free flights follow an exponential law only approximately: a fast molecule has a longer mean free path than a slow one.',
    ),
    'dsmc': (
        'The collision step of DSMC',
        'Three schemes (NTC, MFS and SBT) are combined with three collision models (HS, VHS, VSS). Each count is compared with the rate that kinetic theory gives for the same density and temperature.',
        'dsmc',
        'Collision rates of nine combinations, and statistical noise',
        'The scatter of a cell temperature falls with the square root of the number of independent samples, as it must. That noise is present in every live DSMC view, and longer averaging is the only cure.',
    ),
    'relax': (
        'Relaxation of two streams: DSMC against the full Boltzmann equation',
        'Two streams of hard spheres run against each other in uniform space. One curve is the solution of the full equation with this project’s spectral method, the other a DSMC run from the same start. Nothing is adjusted.',
        'relaxation',
        'Anisotropy and H of two opposing streams',
        '',
    ),
    'deterministic': (
        'Deterministic solvers and gas data',
        'The spectral collision operator is compared with the exact solution of Bobylev, Krook and Wu for Maxwell molecules. The discrete-velocity solver between plates is compared with the slip and jump coefficients of the BGK model and with free flight.',
        None,
        None,
        '',
    ),
    'plates': (
        'Couette flow and heat transfer from Kn = 0.1 to 10',
        'Five methods for the same two problems, as chapter 10 shows them. The full Boltzmann equation was solved beforehand for hard spheres (plates that move at ±0.5 $v_0$ in the first case, plates at $T_0$ and 1.5 $T_0$ in the second). The network was trained at other Knudsen numbers than those shown.',
        'plates',
        'Friction and heat flux against the Knudsen number',
        'DSMC and the Boltzmann equation agree within 1 %. The Shakhov model lies 0.5 to 3 % below them. Navier–Stokes with slip is good at Kn = 0.1 and fails beyond; that it passes near the right friction around Kn = 1 is a coincidence, because its velocity profile is wrong there.',
    ),
    'shock': (
        'Normal shock waves',
        'The live solver of chapter 10 against published profiles of the open Boltzmann-SI benchmark, for hard spheres. The stress and the heat flux are given in the benchmark’s units.',
        'shock',
        'Shock profiles at Mach 2, 5 and 8',
        '',
    ),
    'cavity': (
        'Lid-driven cavity',
        'The live solver against the published solution of the same benchmark at Kn = 0.89. The error is taken over all 1,600 cells, corners included. “Of which noise” is half the difference between two halves of the run.',
        'cavity',
        'Velocities and temperature on the centrelines of the cavity',
        'After the noise is taken out, 2 to 3 % remain in the velocity. Most of that sits in the two corners where the moving lid meets a wall at rest and the solution is singular.',
    ),
    'steps': (
        'Errors of cell size and time step',
        'The laboratory of chapter 9 lets the reader choose cells and steps that are too large. Friction then rises. The curves are the leading errors of the viscosity of hard spheres (Alexander, Garcia and Alder 1998, with their 2000 erratum; Hadjiconstantinou 2000), turned into friction with slip at both walls.',
        'cells-and-steps',
        'Friction for large cells and long time steps',
        'For cells the formula holds up to about one and a half mean free paths; beyond that the measured error stays below it. For time steps it holds up to about four mean collision times. The first two points of each series are compared in the table.\n\nThe last two rows concern sampling. If the flow is sampled only after the collisions, stress and heat flux come out low by a term that is linear in the time step. This project samples alternately before and after the collisions, which removes the term.',
    ),
    'small': (
        'Two weak effects',
        'The force on a heated vane and thermal transpiration are too weak to read off a short live run. The curves were computed beforehand with the same DSMC code and are shown next to the live run.',
        'small-flows',
        'Vane force and transpiration against the Knudsen number',
        'A slit whose height is a tenth of the chamber lets a few molecules through that remember the other side, so the ratio ends near 0.73 and not at 0.707.',
    ),
    'networks': (
        'Neural networks',
        'The physics-informed network of chapter 11 is trained in the browser on the BGK equation, whose solution is known exactly. Four versions differ in what they are told. The learned collision operator and the two surrogate networks were trained beforehand on solutions of the Boltzmann equation and are tested on cases outside the training set.',
        'networks',
        'Networks with and without built-in knowledge',
        'A network that gets its initial state only as a penalty ends with an error of 10 to 16 % and, without a conservation term, loses a sixth of its mass. Building the initial state into the network brings the error below 1 %. The interface shows both.',
    ),
    'gpu': (
        'The solver on the graphics card',
        'Chapter 11 moves up to four million simulators on the graphics card. The collision model is BGK, not the Boltzmann operator. This check ran the same shaders on a software renderer.',
        'graphics-card',
        'Three tests of the solver on the graphics card',
        'At Kn = 0.05 the shock is thick and the wall is cold. The density still has a short shoulder at the jump value before it rises towards the wall, and the temperature peaks between the jump and the total temperature. This check found an error in an earlier version: the density of the free stream was counted near the inlet, where at large Knudsen numbers molecules arrive that come back from the cylinder. It now follows from the number of simulators that enter.',
    ),
}
REQ = [
    (
        'Conservation of mass',
        'molecular dynamics, all nine DSMC schemes, closed box, full Boltzmann operator, learned operator',
    ),
    (
        'Conservation of momentum',
        'molecular dynamics, all nine DSMC schemes, binary collisions, full Boltzmann operator',
    ),
    (
        'Conservation of energy',
        'molecular dynamics, all nine DSMC schemes, binary collisions, elastic walls, full Boltzmann operator, learned operator',
    ),
    (
        'Maxwellian equilibrium',
        'molecular dynamics from one common speed, DSMC from two streams, reciprocity of four wall models, zero of the collision operator',
    ),
    ('Speed statistics', 'mean, mean square and maximum of the distribution; textbook speeds of nitrogen; samplers'),
    ('Mean free path', 'theory for air, molecular dynamics, DSMC'),
    ('Collision frequency', 'molecular dynamics, all nine DSMC schemes, isotropic Boltzmann equation'),
    ('Statistical convergence', 'noise of the cell temperature against the number of samples'),
]
o = [
    '# Validation',
    '',
    f'This report says how well the solvers of The Molecular Universe reproduce results that are known independently: exact solutions, kinetic theory, published data, and other methods. The equations are in [SCIENTIFIC_FOUNDATIONS.md](SCIENTIFIC_FOUNDATIONS.md), the sources in [REFERENCES.md](REFERENCES.md).',
    '',
    f'**{ok} of {len(ALL)} checks pass. {TESTS["numPassedTests"]} of {TESTS["numTotalTests"]} automated tests pass.** The file is written by `tools/validation_report.py` from the output of the runs; no number in the tables was typed by hand. Last run: {max(day(P[k]["date"]) for k in ORDER)}.',
    '',
    '| Solver | Used in chapters | Compared with | Largest difference |',
    '|---|---|---|---|',
]


def worst(k, pat, f=lambda s: s):
    return max(
        (float(re.match(r'[-\d.]+', q['got']).group()) for q in P[k]['checks'] if re.search(pat, q['what'])),
        default=0,
    )


pl = P['plates']['curves']
dm = max(abs(q['dsmc'] / q['boltzmann'] - 1) for k in pl for q in pl[k])
sm = max(abs(q['model'] / q['boltzmann'] - 1) for k in pl for q in pl[k])
nm = max(abs(q['network'] / q['boltzmann'] - 1) for k in pl for q in pl[k])
R = P['dsmc']['curves']['rate']


def rels(k):
    return [
        abs(float(q['got'].split()[0]) / float(q['ref'].split()[0]) - 1)
        for q in P[k]['checks']
        if re.fullmatch(r'[\d.]+', q['ref'].split()[0])
        and float(q['ref'].split()[0]) > 0
        and re.match(r'[\d.]+(\s|$)', q['got'])
    ]


bk = {int(a): e for a, e in P['deterministic']['curves']['bkw']}
mant, expo = f'{bk[32]:.1e}'.split('e')
o += [
    f'| Molecular dynamics | 1, 2, 3, 6, 10 | kinetic theory: collision rate, free path, molecular chaos | {100 * max(rels("md")):.1f} % |',
    f'| DSMC, collision step | 5, 7, 9, 10 | kinetic theory: collision rate | {100 * max(abs(v - 1) for v in R.values()):.1f} % |',
    f'| DSMC, flows between plates | 7, 9, 10 | this project’s Boltzmann solutions | {100 * dm:.1f} % in friction and heat flux |',
    f'| DSMC, shock waves | 10 | published profiles | {worst("shock", "density|temperature"):.1f} % in density and temperature, {worst("shock", "stress|flux"):.1f} % in stress and heat flux |',
    f'| DSMC, cavity | 10 | published solution | {worst("cavity", "velocity"):.1f} % in velocity, noise included |',
    f'| Spectral solver of the Boltzmann equation | 5, 10, 11 | exact solution | ${mant}\\times10^{{{int(expo)}}}$ with 32³ velocities |',
    f'| Kinetic model (Shakhov) | 5, 7, 9, 10 | this project’s Boltzmann solutions | {100 * sm:.1f} %, the error of the model |',
    f'| Surrogate networks | 10, 11 | Boltzmann solutions they were not trained on | {worst("networks", "Surrogate"):.1f} % in friction and heat flux |',
    '',
]
# the same table for the page "What you are looking at" of the program
rows = [[c.strip() for c in l.strip('|').split('|')] for l in o if l.startswith('| ')][1:]
plain = lambda t: re.sub(
    r'\$([\d.]+)\\times10\^\{(-?\d+)\}\$',
    lambda m: m.group(1) + ' × 10' + m.group(2).translate(str.maketrans('-0123456789', '⁻⁰¹²³⁴⁵⁶⁷⁸⁹')),
    t,
)
json.dump(
    {
        'checks': [ok, len(ALL)],
        'tests': [TESTS['numPassedTests'], TESTS['numTotalTests']],
        'rows': [[r[0], plain(r[2]), plain(r[3])] for r in rows],
    },
    open('src/data/validation-summary.json', 'w'),
    ensure_ascii=False,
    indent=1,
)
o += [
    '## What this report does not show',
    '',
    '- The solvers are written for teaching and run in seconds. They are not a replacement for a production code, and none of the live results should be cited.',
    '- Molecules are smooth spheres in all live solvers. Rotation, vibration and chemistry are left out, so air behaves as a monatomic gas in the collisions.',
    '- Agreement with another solution of the same equation shows that the equation was solved correctly. It does not show how well the hard-sphere model describes a real gas.',
    '- The published shock and cavity data come from Dr. Roohi’s own open benchmark. The comparison with this project’s independent Boltzmann solutions and with exact results does not depend on it.',
    '- The graphics-card solver uses the BGK model with Prandtl number 1. For a given viscosity the model conducts a third less heat than a real monatomic gas.',
    '',
]
o += (
    [
        '## Automated tests',
        '',
        'They run in about a minute with `npm test`.',
        '',
        '| Property | Tested in |',
        '|---|---|',
    ]
    + [f'| {a} | {b} |' for a, b in REQ]
    + ['', '<details><summary>All tests</summary>', '']
)
for q in sorted(TESTS['testResults'], key=lambda q: q['name']):
    o += (
        [f"**{os.path.basename(q['name'])}**", '']
        + [
            f"- {'pass' if t['status'] == 'passed' else t['status']}: {t['ancestorTitles'][0] + ': ' if t.get('ancestorTitles') else ''}{t['title']}"
            for t in q['assertionResults']
        ]
        + ['']
    )
o += ['</details>', '']
for i, k in enumerate(ORDER):
    t, a, im, alt, z = S[k]
    o += [f'## {i + 1}. {t}', '', a, '', table(k), ''] + ([img(im, alt), ''] if im else []) + ([z, ''] if z else [])
o += [
    '## Run it again',
    '',
    '```',
    'npm install',
    'npm test                          # automated tests, one minute',
    'npm run validate                  # all comparisons, about 25 minutes on one core',
    'npm run validate -- shock plates  # or only some of them',
    'npm run build && node tools/gpu_check.mjs',
    'python3 tools/validation_report.py',
    '```',
    '',
    'The names of the sections are `md`, `dsmc`, `relax`, `deterministic`, `plates`, `shock`, `cavity`, `steps`, `small` and `networks`.',
    '',
]
open('VALIDATION.md', 'w').write('\n'.join(o))
print(ok, 'of', len(ALL), 'checks,', TESTS['numPassedTests'], 'tests; wrote VALIDATION.md')
