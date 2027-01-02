"""Cylinder, Kn 0.25, 0.1 and 0.05 (argon, VHS omega = 0.81, Mach 10, wall 2.5 T_inf): DSMC as series 'dsmc' of cyl_vhs_kn025.json,
cyl_vhs_kn01.json and cyl_det_kn005.json.

    python cyl_dsmc_fixed.py DIR OUT [KN ...]
DIR holds
  Kn0.25_dsmc.npz                                            the run on its uniform 2 mm cells (x, y, fields [nx, ny], cut, volfrac) and its wall data
  Kn0.1_rows.npz                                             the two rows of 1 mm cells next to the axis (y < 0.014 R) and the wall data
  kn01_96x72/, kn005_64x48/                                  the run on the cells of the projection solutions, as cyl_proj_cases.py reads it
                                                             (fields_dsmc.npz, surface_dsmc.csv, stagline_dsmc.csv)
The averaging is that of make_benchmark_data.py (Kn 0.25), cyl_kn01_case.py and cyl_proj_cases.py (Kn 0.1 and 0.05); only the series 'dsmc' and the
note of a case are written, so this runs after them.

The runs (SPARTA, December 2026) continue the first ones on the same cells (306,250, 1,225,000 and 1,531,072), with the same particles (15, 48 and 35
million) and time steps.  The first runs had too few collisions in the thin gas behind the cylinder: SPARTA forgets the largest collision rate of a cell
and the fraction of a collision left over from the last step whenever a run is continued.  Here the collision rate starts from a hot mixture
(collide vss with a mixture at 1500 K) and nothing is carried over between steps (collide_modify remain no).  Averages over 200,000, 62,500 and 75,000
steps (field at Kn 0.25: 100,000).  Against the first runs the drag changes by at most 0.04 %, the total heat flux by at most 0.05 %, the pressure
at 160 to 180 degrees by +4.5, +4.6 and +2.6 %.
"""
import json, os, sys
import numpy as np
from scipy.interpolate import griddata

CASE = {"0.25": "cyl_vhs_kn025", "0.1": "cyl_vhs_kn01", "0.05": "cyl_det_kn005"}
RUN = {"0.1": "kn01_96x72", "0.05": "kn005_64x48"}
FIELD = {"rho": "n", "ux": "ux", "uy": "uy", "T": "T", "Txx": "Txx", "Tyy": "Tyy", "Tzz": "Tzz", "sxy": "sxy", "qx": "qx", "qy": "qy"}
LINE = ("rho", "ux", "T", "Txx", "Tyy", "qx")
NOTE = ("Since 1 January 2027 the DSMC solution is a run with corrected collision settings; the earlier one had too few collisions in the thin gas behind the "
        "cylinder.")


def r4(a):
    a = np.asarray(a, float)
    if a.ndim > 1:
        return [r4(r) for r in a]
    return [None if not np.isfinite(v) else float(f"{v:.4g}") for v in a]


def sxy(x, y):
    x, y = np.asarray(x, float), np.asarray(y, float)
    o = np.argsort(x)
    return [r4(x[o]), r4(y[o])]


def binned(phi, v, width=3.0):
    e = np.arange(0.0, 180.0 + 1e-9, width)
    k = np.clip(np.digitize(phi, e) - 1, 0, len(e) - 2)
    return [r4(0.5 * (e[1:] + e[:-1])), r4([v[k == i].mean() for i in range(len(e) - 1)])]


def cells_to_nodes(D, x, y):
    """DSMC cells averaged over the plotting cells centred on the nodes x, y (uncut, fully open cells only)."""
    ok = (np.array(D["cut"]) == 0) & (np.array(D["volfrac"]) > 0.99)
    for v, e in ((x, (-6.199343832020998, 5.183595800524934)), (y, (0.02, 4.543175853018372))):     # the nodes are rounded to 4 digits in the file
        assert np.abs(np.linspace(*e, len(v)) - v).max() < 6e-4
        v[:] = np.linspace(*e, len(v))
    ex = np.concatenate([[x[0] - (x[1] - x[0]) / 2], (x[1:] + x[:-1]) / 2, [x[-1] + (x[-1] - x[-2]) / 2]])
    ey = np.concatenate([[max(0, y[0] - (y[1] - y[0]) / 2)], (y[1:] + y[:-1]) / 2, [y[-1] + (y[-1] - y[-2]) / 2]])
    IX, IY = np.meshgrid(np.digitize(D["x"] + 1e-9, ex) - 1, np.digitize(D["y"], ey) - 1, indexing="ij")
    sel = ok & (IX >= 0) & (IX < len(x)) & (IY >= 0) & (IY < len(y))
    cell, N = IX[sel] * len(y) + IY[sel], len(x) * len(y)
    cnt = np.bincount(cell, minlength=N)
    Z = {q: np.array(D[k], float) for q, k in FIELD.items()}
    Z["aniso"] = Z["Txx"] - Z["Tyy"]
    return {q: np.where(cnt >= 4, np.bincount(cell, v[sel], N) / np.maximum(cnt, 1), np.nan).reshape(len(x), len(y)) for q, v in Z.items()}


def polar_to_nodes(F, xg, yg):
    """cell values of the projection grid -> plotting nodes (linear, with the cells mirrored about y = 0); only cells fully covered by DSMC"""
    m = np.asarray(F["clean"]).ravel().astype(bool)
    x, y = np.asarray(F["x"]).ravel()[m], np.asarray(F["y"]).ravel()[m]
    pts = np.concatenate([np.stack([x, y], -1), np.stack([x, -y], -1)])
    X, Y = np.meshgrid(xg, yg, indexing="ij")
    out = {}
    for q in ("rho", "ux", "uy", "T", "Txx", "Tyy", "Tzz", "qx", "qy"):
        v = np.asarray(F[FIELD[q]], float).ravel()[m]
        out[q] = griddata(pts, np.concatenate([v, (-1.0 if q in ("uy", "qy") else 1.0) * v]), (X, Y), method="linear")
    out["aniso"] = out["Txx"] - out["Tyy"]
    return out


def series(D, kn, xg, yg):
    """maps and lines of the DSMC run"""
    lines = {}
    if kn in RUN:
        d = os.path.join(D, RUN[kn])
        S, L = (np.genfromtxt(os.path.join(d, f), delimiter=",", names=True) for f in ("surface_dsmc.csv", "stagline_dsmc.csv"))
        maps = polar_to_nodes(np.load(os.path.join(d, "fields_dsmc.npz")), xg, yg)
        lines = {"s:" + q: sxy(S["phi_deg"], S[q + "_ref"]) for q in ("p", "tau", "q")}
        lines.update({"l:" + q: sxy(L["x"], L[FIELD[q]]) for q in LINE})
    if kn in ("0.25", "0.1"):
        Z = np.load(os.path.join(D, "Kn0.25_dsmc.npz" if kn == "0.25" else "Kn0.1_rows.npz"))
        row, x = np.asarray(Z["y"]) < 0.014, np.asarray(Z["x"])
        ok = x < -1.0
        if kn == "0.25":
            maps = cells_to_nodes(Z, xg.copy(), yg.copy())
            ok &= (np.asarray(Z["cut"])[:, row] == 0).all(1)
        lines.update({"l:" + q: sxy(x[ok][::4], np.asarray(Z[FIELD[q]])[:, row].mean(1)[ok][::4]) for q in (LINE if kn == "0.25" else ("rho", "ux", "T"))})
        lines.update({"s:" + q: binned(np.asarray(Z["s_phi"]), np.asarray(Z["s_" + q])) for q in (("p", "tau", "q") if kn == "0.25" else ("p", "q"))})
    X, Y = np.meshgrid(xg, yg, indexing="ij")
    return {q: r4(np.where(np.hypot(X, Y) < 1.0, np.nan, v).T) for q, v in maps.items()}, lines


def main(D, out, kns):
    for kn in kns or CASE:
        path = os.path.join(out, CASE[kn] + ".json")
        c = json.load(open(path, encoding="utf-8"))
        maps, lines = series(D, kn, np.array(c["grid"]["x"], float), np.array(c["grid"]["y"], float))
        assert set(maps) == set(c["maps"]["dsmc"]) and set(lines) == {k for k, v in c["lines"].items() if "dsmc" in v["data"]}
        c["maps"]["dsmc"] = {q: maps[q] for q in c["maps"]["dsmc"]}
        for k, v in lines.items():
            assert len(v[0]) == len(c["lines"][k]["data"]["dsmc"][0]), k
            c["lines"][k]["data"]["dsmc"] = v
        if NOTE not in (c.get("note") or ""):
            c["note"] = ((c.get("note") or "") + " " + NOTE).strip()
        with open(path, "w") as fh:
            json.dump(c, fh, separators=(",", ":"))
        print(kn, CASE[kn], "written")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
