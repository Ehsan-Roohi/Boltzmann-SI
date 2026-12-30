"""Field pictures of the radiometer page in Tecplot-like rainbow colours.

  python radiometer_fields.py DATA OUT [old]

DATA holds the unpacked result folders radiometer_sparta_conv, radiometer_rayspec, radiometer_nextgen and
radiometer_case_d_bands.json (contour bands of case D, taken from the vector figure sparta_flow.pdf, panel d, of the
manuscript: the only copy of case D at hand).
Writes OUT/*.webp and OUT/bars.json (CSS gradients for the colour bars of the page).
'old' draws with viridis/inferno, to compare the data with the earlier pictures."""
import glob, json, math, os, re, sys
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.tri as mtri
from matplotlib.colors import LinearSegmentedColormap, BoundaryNorm, ListedColormap, to_hex
from matplotlib.patches import Polygon, Circle
from scipy.interpolate import RectBivariateSpline, RegularGridInterpolator

DATA, OUT = sys.argv[1:3]; OLD = 'old' in sys.argv[3:]
os.makedirs(OUT, exist_ok=True)
RAINBOW = LinearSegmentedColormap.from_list('tec', [(0, '#0a1fd6'), (.125, '#0070ff'), (.27, '#00d2ff'), (.40, '#00e6a0'), (.50, '#27dc2f'),
                                                    (.62, '#b4ef00'), (.72, '#ffee00'), (.84, '#ff8a00'), (.95, '#f51400'), (1, '#d00000')])
UA = math.sqrt(8.314462618 * 299 / 0.039948)      # (k Tw / m)^(1/2) of argon, m/s
PX = 1080; RATIO = 39 / 17                        # bulb radius over vane width
bars = {}


def cmap(kind): return RAINBOW if not OLD else plt.get_cmap('viridis' if kind == 'u' else 'inferno')


def bands(levels, kind):
    n = len(levels) - 1
    c = [cmap(kind)((i + .5) / n if OLD else i / (n - 1)) for i in range(n)]
    m = ListedColormap(c); m.set_over(c[-1]); m.set_under(c[0]); return m, c


def bar(name, levels, kind):
    n = len(levels) - 1; c = bands(levels, kind)[1]
    bars[name] = 'linear-gradient(90deg,' + ','.join(f'{to_hex(x)} {100*i/n:.2f}% {100*(i+1)/n:.2f}%' for i, x in enumerate(c)) + ')'


def canvas(R):
    fig = plt.figure(figsize=(PX / 200, PX / 200), dpi=200); ax = fig.add_axes([0, 0, 1, 1]); L = R * 1.012
    ax.set(xlim=(-L, L), ylim=(-L, L), aspect='equal'); ax.axis('off'); return fig, ax


def finish(fig, ax, R, name, rt, half, star=None, rh=None):
    """glass, rotor (black side black, bare side white) and file"""
    ax.add_patch(Circle((0, 0), R, fill=False, ec='#111', lw=3.2, zorder=9))
    for k in range(4):
        a = k * math.pi / 2; M = np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])
        if star:
            tip, tip2, inn = np.array([rt, 0]), np.array([0, rt]), star * np.array([math.sqrt(.5)] * 2)
            for p, q, dark in ((tip, inn, 1), (inn, tip2, 0)):
                e = (q - p) / np.hypot(*(q - p)); n = np.array([-e[1], e[0]]) * half * 1.35          # into the star
                ax.add_patch(Polygon(np.array([p, q, q + n, p + n]) @ M, fc='#0c0c0c' if dark else 'w', ec='#0c0c0c', lw=1.3, zorder=8, joinstyle='round'))
        else:
            for s, dark in ((1, 1), (-1, 0)):
                ax.add_patch(Polygon(np.array([[0, 0], [rt, 0], [rt, s * half], [0, s * half]]) @ M, fc='#0c0c0c' if dark else 'w', ec='#0c0c0c', lw=1.3, zorder=8))
    if star:
        P = np.array([[r * math.cos(a), r * math.sin(a)] for i in range(4) for r, a in ((rt, i * math.pi / 2), (star, (i + .5) * math.pi / 2))])
        ax.add_patch(Polygon(P, fc='#c9cdd0', ec='none', zorder=7))
    else: ax.add_patch(Circle((0, 0), rh, fc='#c9cdd0', ec='#0c0c0c', lw=1.3, zorder=10))
    fig.savefig(f'{OUT}/{name}.png', dpi=200); plt.close(fig)
    from PIL import Image
    Image.open(f'{OUT}/{name}.png').convert('RGB').save(f'{OUT}/{name}.webp', quality=90, method=6)


def lines(ax, levels): return dict(levels=levels[1:-1], colors='k', linewidths=.55, alpha=.55, linestyles='solid', zorder=3)


def stream(ax, R, f, density=1.25, still=0.):
    """no lines where the gas is slower than still times the largest speed: they would wind up into dots"""
    g = np.linspace(-R, R, 361); X, Y = np.meshgrid(g, g); u, v = f(X, Y); sp = np.ma.filled(np.ma.hypot(u, v), np.nan); off = (np.hypot(X, Y) > .985 * R) | (sp < still * np.nanmax(sp))
    ax.streamplot(g, g, np.ma.masked_where(off, np.ma.filled(np.ma.masked_invalid(u), np.nan)), np.ma.masked_where(off, np.ma.filled(np.ma.masked_invalid(v), np.nan)),
                  color='w' if OLD else 'k', density=density, linewidth=1.15, arrowsize=1.25, arrowstyle='-|>', zorder=5, broken_streamlines=True, minlength=.22)


# ---------- RaySpec: one quadrant, completed by three quarter turns ----------
def whole(X, tri, T, ux, uy, rt):
    """four turned copies joined into one mesh; nodes on the axes are shared beyond the vane tips, and stay double on the vanes"""
    P, S, A = [], [], []
    for k in range(4):
        c, s = round(math.cos(k * math.pi / 2)), round(math.sin(k * math.pi / 2))
        P.append(np.c_[c * X[:, 0] - s * X[:, 1], s * X[:, 0] + c * X[:, 1]]); S.append(tri + k * len(X)); A.append(np.c_[T, c * ux - s * uy, s * ux + c * uy])
    P, S, A = map(np.concatenate, (P, S, A)); r = np.hypot(*P.T); on = (np.abs(P).min(1) < 1e-9) & (r > rt - 1e-9)
    key = {}; to = np.arange(len(P)); w = np.ones(len(P))
    for i in np.where(on)[0]:
        k = tuple(np.round(P[i], 7) + 0.)
        if k in key: j = key[k]; to[i] = j; A[j] += A[i]; w[j] += 1
        else: key[k] = i
    A /= w[:, None]
    return mtri.Triangulation(P[:, 0], P[:, 1], to[S]), A


def polar(d, rt=1.05):
    z = np.load(d + '/fields.npz'); r, p = z['rn'], z['pn']; k = np.searchsorted(r, rt - 1e-9)
    assert abs(r[k] - rt) < 1e-6, (d, r)
    rf = np.r_[np.linspace(r[0], rt, 61)[:-1], np.linspace(rt, r[-1], 91)]; pf = np.linspace(0, math.pi / 2, 97)
    f = {}
    for q in ('T', 'ux', 'uy'):              # the solution has a kink at the tip radius: one spline on either side
        a = RectBivariateSpline(r[:k + 1], p, z[q][:k + 1], kx=3, ky=3)(rf[rf <= rt + 1e-12], pf); b = RectBivariateSpline(r[k:], p, z[q][k:], kx=3, ky=3)(rf[rf >= rt - 1e-12], pf)
        f[q] = np.r_[a, b[1:]].ravel()
    Rm, Pm = np.meshgrid(rf, pf, indexing='ij'); n = len(pf); i = (np.arange(len(rf) - 1)[:, None] * n + np.arange(n - 1)).ravel()
    tri = np.r_[np.c_[i, i + n, i + 1], np.c_[i + 1, i + n, i + n + 1]]
    return whole(np.c_[(Rm * np.cos(Pm)).ravel(), (Rm * np.sin(Pm)).ravel()], tri, f['T'], f['ux'], f['uy'], rt), z['T'].max()


def mesh(d, rt=1.05):
    z = np.load(d + '/fields.npz'); t = mtri.Triangulation(z['X'][:, 0], z['X'][:, 1], z['tri']); ref = mtri.UniformTriRefiner(t); f = {}
    for q in ('T', 'ux', 'uy'): tf, f[q] = ref.refine_field(z[q], triinterpolator=mtri.CubicTriInterpolator(t, z[q], kind='geom'), subdiv=2)
    return whole(np.c_[tf.x, tf.y], tf.triangles, f['T'], f['ux'], f['uy'], rt), z['T'].max(), (t, z['ux'], z['uy'])


def rayspec(sol, name, lT, lu, streams, star=None):
    (t, A), top = sol[:2]; Rb = 39 / 17; sp = np.hypot(A[:, 1], A[:, 2]) * UA; dT = (A[:, 0] - 1) * 299
    print(f'{name}: T-Tw {dT.min():.1f}..{dT.max():.1f} K (nodes {299*(top-1):.1f}), speed max {sp.max():.3f} m/s', flush=True)
    for q, v, lv, kind in ((T_, V_, L_, K_) for T_, V_, L_, K_ in (('temperature', dT, lT, 't'), ('speed', sp, lu, 'u'))):
        fig, ax = canvas(Rb); m, _ = bands(lv, kind)
        ax.tricontourf(t, np.clip(v, lv[0] + 1e-9, None), levels=lv, cmap=m, norm=BoundaryNorm(lv, len(lv) - 1), extend='max')
        if not OLD: ax.tricontour(t, v, **lines(ax, lv))
        if q == 'speed' and streams:
            q0, a, b = sol[2]; U, V = mtri.LinearTriInterpolator(q0, a), mtri.LinearTriInterpolator(q0, b)
            def uv(x, y):                    # turn the point into the computed quadrant and the velocity back
                k = np.floor(np.arctan2(y, x) / (math.pi / 2)).astype(int) % 4; c, s_ = np.array([1, 0, -1, 0])[k], np.array([0, 1, 0, -1])[k]
                u, v = U(c * x + s_ * y, -s_ * x + c * y), V(c * x + s_ * y, -s_ * x + c * y); return c * u - s_ * v, s_ * u + c * v
            stream(ax, Rb, uv, still=.07 if star else 0.)
        finish(fig, ax, Rb, name + '-' + q, 1.05, .042, star, .06)


# ---------- SPARTA, case A: three seeds, the layers next to the middle plane and the four quadrants averaged ----------
def sparta(runs):
    acc = 0
    for f in runs:
        a = np.loadtxt(f, skiprows=9); zs = np.unique(np.round(a[:, 3], 8)); a = a[np.abs(a[:, 3]) < np.abs(zs).min() * 1.01]
        x = np.unique(np.round(a[:, 1], 8)); n = len(x); i, j = np.searchsorted(x, np.round(a[:, 1], 8)), np.searchsorted(x, np.round(a[:, 2], 8))
        w = a[:, 5]; F = np.zeros((5, n, n))
        for k, v in enumerate((w, w * a[:, 6], w * a[:, 7], w * (3 * a[:, 9] + 2 * a[:, 10]) / 5, w * a[:, 9])): np.add.at(F[k], (i, j), v)
        acc = acc + F
    N, U, V, T, Tt = acc; s = [np.zeros_like(N) for _ in range(5)]
    for k in range(4):                       # turn by k quarter turns: (x, y) -> (-y, x)
        g = [np.rot90(q, k) for q in (N, U, V, T, Tt)]; c, d = round(math.cos(k * math.pi / 2)), round(math.sin(k * math.pi / 2))
        for q, v in zip(s, (g[0], c * g[1] - d * g[2], d * g[1] + c * g[2], g[3], g[4])): q += v
    N = s[0]; ok = N > .25 * np.median(N[N > 0])
    with np.errstate(all='ignore'): U, V, T, Tt = (np.where(ok, q / N, np.nan) for q in s[1:])
    # half the anisotropy between the quadrants would show a wrong turn: compare one turned copy with the mean
    return x * 1e3, U, V, T, Tt, ok


def fill(q, ok):
    from scipy.ndimage import distance_transform_edt
    i = distance_transform_edt(~ok, return_distances=False, return_indices=True); return q[tuple(i)]


def smooth(q, ok, s):
    """Gaussian mean that does not reach across the vanes (each quadrant by itself, mirror at its axes beyond the tips is not used)"""
    from scipy.ndimage import gaussian_filter
    n = len(q) // 2; h = np.zeros_like(q); a = np.where(ok, q, 0.)
    for sx in (slice(0, n), slice(n, None)):
        for sy in (slice(0, n), slice(n, None)): h[sx, sy] = gaussian_filter(a[sx, sy], s, mode='nearest') / np.maximum(gaussian_filter(ok[sx, sy] * 1., s, mode='nearest'), 1e-9)
    full = gaussian_filter(a, s) / np.maximum(gaussian_filter(ok * 1., s), 1e-9)
    g = np.arange(len(q)) - len(q) / 2 + .5; X, Y = np.meshgrid(g, g, indexing='ij'); beyond = np.maximum(np.abs(X), np.abs(Y)) > 18.5 / .9875
    return np.where(beyond, full, h)


def caseA():
    x, U, V, T, Tt, ok = sparta(sorted(glob.glob(f'{DATA}/radiometer_sparta_conv/runs/Ar[123]/mid_Ar?.260000.dat'))); R, RT, h = 39., 17.85, (x[1] - x[0]) / 2
    print(f'case A: T {np.nanmin(T):.1f}..{np.nanmax(T):.1f} K (translation {np.nanmax(Tt):.1f}), speed max {np.nanmax(np.hypot(U, V)):.3f} m/s', flush=True)
    g = np.linspace(-R, R, 901); X, Y = np.meshgrid(g, g)
    def at(q, s):
        q = smooth(q, ok, s); f = RegularGridInterpolator((x, x), fill(q, ok), bounds_error=False, fill_value=None)
        def ev(X, Y):                        # next to a vane take the value of the cell on this side of it
            Xc = np.where((np.abs(X) < h) & (np.abs(Y) < RT), np.where(X < 0, -h, h), X); Yc = np.where((np.abs(Y) < h) & (np.abs(X) < RT), np.where(Y < 0, -h, h), Y)
            return f(np.stack([Xc, Yc], -1))
        return ev
    fT, fu, fv = at(T, .7), at(U, 1.), at(V, 1.); C = Circle((0, 0), R, transform=None)
    for name, v, lv, kind in (('dsmc-speed', np.hypot(fu(X, Y), fv(X, Y)), np.arange(0, .5601, .04), 'u'), ('dsmc-temperature-a', fT(X, Y), np.arange(296, 336.1, 2.5), 't')):
        fig, ax = canvas(R); m, _ = bands(lv, kind); clip = Circle((0, 0), R, transform=ax.transData)
        ax.contourf(X, Y, v, levels=lv, cmap=m, norm=BoundaryNorm(lv, len(lv) - 1), extend='both').set_clip_path(clip)
        if not OLD:
            cs = ax.contour(X, Y, v, **lines(ax, lv)); cs.set_clip_path(clip)
            from matplotlib.path import Path          # leave out specks of sampling noise: lines shorter than 6 mm
            keep = [[p for p in q._iter_connected_components() if len(p.vertices) and np.hypot(*np.diff(p.vertices, axis=0).T).sum() > 6] for q in cs.get_paths()]
            cs.set_paths([Path.make_compound_path(*k) if k else Path(np.empty((0, 2))) for k in keep])
        if name == 'dsmc-speed': stream(ax, R, lambda a, b: (fu(a, b), fv(a, b)))
        finish(fig, ax, R, name, RT, .72, None, .8 * 1.3)


def caseD():
    """Case D: only the bands of panel d of the manuscript figure are at hand (vector paths, same levels as case A).
    Each band is found by its colour in the colour bar of that figure and filled again with the new colour; the shapes are untouched."""
    from matplotlib.path import Path
    from matplotlib.patches import PathPatch
    lv = np.arange(296, 336.1, 2.5); cols = bands(lv, 't')[1]; seen = []
    fig, ax = canvas(39.); clip = Circle((0, 0), 39., transform=ax.transData)
    for i, polys in json.load(open(f'{DATA}/radiometer_case_d_bands.json')):
        V = [p for l in polys for p in l]; C = [c for l in polys for c in [Path.MOVETO] + [Path.LINETO] * (len(l) - 1)]
        ax.add_patch(PathPatch(Path(V, C), fc=cols[i], ec=cols[i], lw=.4, zorder=1)).set_clip_path(clip)
        if not OLD: ax.add_patch(PathPatch(Path(V, C), fc='none', ec='k', lw=.55, alpha=.3, zorder=3)).set_clip_path(clip)
        seen.append(i)
    print('case D: bands', seen, flush=True); finish(fig, ax, 39., 'dsmc-temperature-d', 17.85, .72, None, 1.04)


if __name__ == '__main__':
    lv = np.arange(0, 60.1, 6), np.linspace(0, 1.25, 11)
    R = f'{DATA}/radiometer_rayspec/runs/'
    for a, d in (('1.1', 'sw2/A_d1'), ('3.3', 'sw2/A_d3'), ('11', 'c5_d10_L7')): rayspec(polar(R + d), 'section-' + a, *lv, False)
    N = f'{DATA}/radiometer_nextgen/rayspec/runs/rsv/'; lv2 = np.linspace(0, .28 * 299, 15), np.linspace(0, 22e-3 * UA, 12)
    rayspec(mesh(N + 'flat_d3_H'), 'shape-flat', *lv2, True); rayspec(mesh(N + 'tri-0p4-0p5_d3_H'), 'shape-star', *lv2, True, star=.42)
    caseA(); caseD()
    for k, l, c in (('section-t', lv[0], 't'), ('section-u', lv[1], 'u'), ('shape-t', lv2[0], 't'), ('shape-u', lv2[1], 'u'), ('dsmc-u', np.arange(0, .5601, .04), 'u'), ('dsmc-t', np.arange(296, 336.1, 2.5), 't')): bar(k, l, c)
    json.dump(bars, open(f'{OUT}/bars.json', 'w'), indent=1)
