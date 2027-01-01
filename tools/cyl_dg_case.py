"""Cylinder: discontinuous Galerkin fast spectral solutions (DGFS, deterministic Boltzmann, VHS argon, Mach 10) as series 'dgfs' of the
cylinder cases.

    python cyl_dg_case.py DIR OUT KN [KN ...]      DIR/kn<KN> holds fields.npz (moments at the DG points), surface.npz, stagline.npz
Only the series 'dgfs' and the sentence about it in the note of a case are written; the other series stay as they are.
DG output is scaled with the free stream: u/U, stress /(rho U^2 / 2), heat flux /(rho U^3 / 2), wall Cp, Cf = p, tau /(rho U^2 / 2),
Ch = q /(rho U^3 / 2); it is converted here to the benchmark units (kT_inf/m)^1/2 and n_inf k T_inf, with U = 12.9106 (kT_inf/m)^1/2
(Mach 10, argon). The maps are the values at the grid nodes, by linear interpolation between the DG points.
"""
import json, os, sys
import numpy as np
from scipy.interpolate import griddata

U = 12.9106
P2, P3 = 0.5 * U * U, 0.5 * U ** 3
NAME = "Deterministic Boltzmann (VHS): discontinuous Galerkin fast spectral method (%s)"
# two nodes of the map grid lie at r = 1.0015 and 1.0061: the DSMC map is a cell average there (Kn 0.25), or interpolated from cells at r > 1.008 (Kn 0.1, 0.05)
WALL = "Two nodes of the grid lie almost on the wall (r < 1.01 R). "
AVER = WALL + ("There a DSMC value is the average over a grid cell in which the density changes by almost a factor of two, and the other solutions are "
               "values at the node. The largest differences in density, %s %% depending on the solver, are at these two nodes.")
INTP = WALL + ("They are closer to it than the DSMC cells used for the map, so the DSMC value there is interpolated from cells farther out. The largest "
               "differences in density, %s %% depending on the solver, are at these two nodes; elsewhere they are at most %s %%.")
# Kn: case, resolution (elements, order in space, velocity grid, directions in the collision integral), sentence for the note of the case
RUNS = {
    "0.25": ("cyl_vhs_kn025", "352 elements, order 2, 80³ velocities, 47 scattering directions",
             AVER % "24 to 33" + " Between 160° and 180°, where the heat flux is 0.01 % of its maximum, the heat flux of the discontinuous Galerkin "
             "solution is 31 % below DSMC; it is not converged there."),
    "0.1": ("cyl_vhs_kn01", "352 elements, order 2, 80³ velocities, 47 scattering directions", INTP % ("28 to 40", "2")),
    "0.05": ("cyl_det_kn005", "352 elements, order 2, 80³ velocities, 47 scattering directions", INTP % ("12 to 24", "1")),
    "0.01": ("cyl_det_kn001", "1760 elements, order 2, 80³ velocities, 24 scattering directions",
             "The discontinuous Galerkin solution has a larger domain (x/R from −6.2 to 5.2, y/R to 4.5) than this DSMC run and the fast "
             "spectral solution (x/R from −2.3 to 3.3, y/R to 2.6); its differences from DSMC in the wake and near y/R = 2.6 come mainly from "
             "that. Against a DSMC run on the larger domain it differs by +0.03 % in drag, +0.10 % in total heat flux and −0.04 % in the "
             "pressure on the rear of the cylinder."),
}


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


def add(D, out, kn):
    case, res, note = RUNS[kn]
    p = os.path.join(out, case + ".json")
    c = json.load(open(p, encoding="utf-8"))
    X, Y = np.meshgrid(np.array(c["grid"]["x"], float), np.array(c["grid"]["y"], float), indexing="ij")
    inside = np.hypot(X, Y) < 1.0
    F = np.load(os.path.join(D, "kn" + kn, "fields.npz"))
    x, y = np.asarray(F["x"]), np.asarray(F["y"])
    pts = np.concatenate([np.stack([x, y], -1), np.stack([x, -y], -1)])
    M = {}
    for q, k, f in (("rho", "n", 1), ("ux", "ux", U), ("uy", "uy", U), ("T", "T", 1), ("Txx", "Txx", 1), ("Tyy", "Tyy", 1), ("Tzz", "Tzz", 1),
                    ("sxy", "sxy", P2), ("qx", "qx", P3), ("qy", "qy", P3)):
        if q in c["maps"]["dsmc"]:
            v = np.asarray(F[k], float) * f
            s = -1.0 if q in ("uy", "sxy", "qy") else 1.0
            M[q] = np.where(inside, np.nan, griddata(pts, np.concatenate([v, s * v]), (X, Y), method="linear"))
    M["aniso"] = M["Txx"] - M["Tyy"]
    c["series"]["dgfs"] = NAME % res
    c["maps"]["dgfs"] = {q: r4(v.T) for q, v in M.items()}
    S = np.load(os.path.join(D, "kn" + kn, "surface.npz"))
    for q, k, f in (("p", "Cp", P2), ("tau", "Cf", P2), ("q", "Ch", P3)):
        c["lines"]["s:" + q]["data"]["dgfs"] = sxy(S["th"], np.asarray(S[k]) * f)
    L = np.load(os.path.join(D, "kn" + kn, "stagline.npz"))
    for q, k, f in (("rho", "n", 1), ("ux", "ux", U), ("T", "T", 1), ("Txx", "Txx", 1), ("Tyy", "Tyy", 1), ("qx", "qx", P3)):
        c["lines"]["l:" + q]["data"]["dgfs"] = sxy(L["x"], np.asarray(L["dg_" + k]) * f)
    if kn == "0.1":
        c["note"] = c["note"].replace("The fast spectral and conservative projection solutions are", "The fast spectral, discontinuous Galerkin fast spectral "
                                      "and conservative projection solutions are")
    if note and note not in (c.get("note") or ""):
        c["note"] = ((c.get("note") or "") + " " + note).strip()
    with open(p, "w") as fh:
        json.dump(c, fh, separators=(",", ":"))
    P = os.path.join(out, "index.json")
    I = json.load(open(P, encoding="utf-8"))
    for m in I:
        if m["id"] == case and "dgfs" not in m["refs"]:
            m["refs"].append("dgfs")
    with open(P, "w", encoding="utf-8") as fh:
        json.dump(I, fh, ensure_ascii=False, separators=(",", ":"))
    print(kn, case, "written")


if __name__ == "__main__":
    for kn in sys.argv[3:]:
        add(sys.argv[1], sys.argv[2], kn)
