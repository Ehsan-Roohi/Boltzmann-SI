"""Cylinder, Kn 0.01 (argon, VHS omega = 0.81, Mach 10, wall 2.5 T_inf): DSMC on the larger domain as series 'dsmc' of cyl_det_kn001.json.

    python cyl_dsmc_kn001.py FIELD LINES OUT [FIG]
FIELD  npz of the DSMC cells averaged over polar cells (radial edges rb, 256 angles): centroids x_b, y_b, particles num_b and cnt_b, area_b and
       the moments n_b, ux_b, uy_b, T_b, Txx_b, Tyy_b, Tzz_b, sxy_b, qx_b, qy_b (half plane y > 0)
LINES  vhs001_n1_vs_dsmc_domain.npz: the same DSMC run on the cells of the fast spectral solution (see cyl_fsm_cases.py), for the stagnation line
       and the wall
FIG    directory of kn001-*.svg (projection method against DSMC): only the DSMC curves are drawn again, in the scale of the figure

The run (SPARTA, December 2026): x/R from -2.31 to 5.20, y/R to 4.50, 6,037,906 cells (0.0625 mm at the wall), 74.4 million particles, time step
4e-8 s, started from the discontinuous Galerkin solution; 120,000 steps before sampling, wall averaged over 90,000 steps and field over 15,000.
Run after cyl_fsm_cases.py. It replaces the first run (x/R to 3.27, y/R to 2.62), whose wake had not settled: drag 1.3584 -> 1.3575, total heat flux 185.1 -> 185.6,
pressure on the rear (120 to 180 degrees) 6.5 % higher. The other series of the case stay as they are.
"""
import json, os, re, sys
import numpy as np
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay

CASE = "cyl_det_kn001"
Q = {"rho": "n", "ux": "ux", "uy": "uy", "T": "T", "Txx": "Txx", "Tyy": "Tyy", "Tzz": "Tzz", "sxy": "sxy", "qx": "qx", "qy": "qy"}
ODD = ("uy", "sxy", "qy")
RW = 1.5            # up to here four neighbouring rays are averaged (2.8 degrees instead of 0.7): the cells near the wall are small and hold few particles
NOTE = ("Kn 0.01: deterministic solutions and DSMC only (no PINN). Velocities in (kT∞/m)^½. The DSMC run (x/R from −2.3) and the discontinuous "
        "Galerkin solution (from −6.2) extend to x/R = 5.2 and y/R = 4.5, the fast spectral solution (from −2.3) only to 3.3 and 2.6. The smaller "
        "domain lowers the pressure behind the cylinder: on its rear (120° to 180°) the fast spectral solution is about 3.5 % below DSMC, and so is a "
        "DSMC run on the smaller domain. The differences between the fast spectral solution and DSMC in the wake and near y/R = 2.6 come mainly from "
        "that. The discontinuous Galerkin solution differs from DSMC by +0.03 % in drag, +0.10 % in total heat flux and −0.1 % in the pressure on the "
        "rear (standard error of DSMC there: 0.2 %); its largest differences, except in density, are in the bow shock above y/R = 3, where its elements (0.3 to 0.5 R) are wider than the "
        "shock (about 0.2 R).")
SVG = {"pressure": ("s:p", "s:p"), "shear": ("s:tau", "s:tau"), "heat": ("s:q", "s:q"), "density-speed": ("l:rho", "l:ux"),
       "thermal": ("l:T", "l:qx"), "directional": ("l:Txx", "l:Tyy")}


def r4(a):
    a = np.asarray(a, float)
    if a.ndim > 1:
        return [r4(r) for r in a]
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in a]


def sxy(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    m = np.isfinite(x) & np.isfinite(y)
    o = np.argsort(x[m])
    return [r4(x[m][o]), r4(y[m][o])]


def merge(P, k):
    """means over k neighbouring rays: density, stress and heat flux by area, velocity and temperature by particle number"""
    A, C = P["area_b"], P["cnt_b"]
    sh = (A.shape[0], A.shape[1] // k, k)
    m = lambda v, w: (np.nan_to_num(v) * w).reshape(sh).sum(2) / np.maximum(w.reshape(sh).sum(2), 1e-300)
    o = {q: m(P[n + "_b"], A if q in ("rho", "sxy", "qx", "qy") else C) for q, n in Q.items()}
    return dict(o, x=m(P["x_b"], A), y=m(P["y_b"], A), num=P["num_b"].reshape(sh).sum(2))


def maps(P, xg, yg):
    rb = P["rb"]
    split = rb[np.argmin(abs(rb - RW))]
    near, far = merge(P, 4), merge(P, 1)
    parts = [(o, (o["num"] >= 3) & w[:, None]) for o, w in ((near, rb[1:] <= split + 1e-9), (far, rb[:-1] >= split - 1e-9))]
    get = lambda q: np.concatenate([o[q][w] for o, w in parts])
    x, y = get("x"), get("y")
    tri = Delaunay(np.concatenate([np.stack([x, y], -1), np.stack([x, -y], -1)]))
    X, Y = np.meshgrid(xg, yg, indexing="ij")
    inside = np.hypot(X, Y) < 1.0
    M = {}
    for q in Q:
        v = get(q)
        M[q] = np.where(inside, np.nan, LinearNDInterpolator(tri, np.concatenate([v, (-1.0 if q in ODD else 1.0) * v]))(X, Y))
    M["aniso"] = M["Txx"] - M["Tyy"]
    return {q: r4(v.T) for q, v in M.items()}


def redraw(path, old, new, keys):
    s = open(path, encoding="utf-8").read()
    parts = list(re.finditer(r'(<path[^>]*stroke="#096d77"[^>]*\sd=")([^"]+)(")', s))[1:]      # the first one is the legend
    assert len(parts) == len(keys), path
    num = lambda v: re.sub(r"\.?0+$", "", "%.2f" % v)
    for m, k in reversed(list(zip(parts, keys))):
        p = np.array([[float(t) for t in q.split()] for q in re.split("[ML]", m.group(2)) if q.strip()])
        x, y = map(np.array, old[k])
        a, b = np.polyfit(x, p[:, 0], 1), np.polyfit(y, p[:, 1], 1)                            # scale of the figure, from the present curve
        assert len(p) == len(x) and max(abs(np.polyval(a, x) - p[:, 0]).max(), abs(np.polyval(b, y) - p[:, 1]).max()) < 0.02, (path, k)
        u, v = map(np.array, new[k])
        d = "M" + "L".join(num(i) + " " + num(j) for i, j in zip(np.polyval(a, u), np.polyval(b, v)))
        s = s[:m.start(2)] + d + s[m.end(2):]
    open(path, "w", encoding="utf-8", newline="\n").write(s)


def main(field, lines, out, fig=None):
    path = os.path.join(out, CASE + ".json")
    c = json.load(open(path, encoding="utf-8"))
    F = np.load(lines)
    c["maps"]["dsmc"] = maps(np.load(field), np.array(c["grid"]["x"], float), np.array(c["grid"]["y"], float))
    act = F["act"][:, -1] > 0
    new = {"l:" + q: sxy(-F["rc"][act], F["ref_" + Q[q]][:, -1][act]) for q in ("rho", "ux", "T", "Txx", "Tyy", "qx")}
    new.update({"s:" + q: sxy(F["s_phi"], F["s_" + q + "_ref"]) for q in ("p", "tau", "q")})
    old = {k: c["lines"][k]["data"]["dsmc"] for k in new}
    if fig:
        for name, keys in SVG.items():
            redraw(os.path.join(fig, "kn001-" + name + ".svg"), old, new, keys)
    for k, v in new.items():
        c["lines"][k]["data"]["dsmc"] = v
    c["note"] = NOTE
    with open(path, "w") as fh:
        json.dump(c, fh, separators=(",", ":"))
    print(CASE, "written")


if __name__ == "__main__":
    main(*sys.argv[1:])
