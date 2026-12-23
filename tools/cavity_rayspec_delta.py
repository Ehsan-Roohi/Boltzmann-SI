"""Whole fourth moment Delta of RaySpec for the two fast-lid cavities (cav_f1_hs, cav_f2_hs) of the interactive benchmark.

The stored RaySpec Delta was its antisymmetric part in x, as in the slow-lid cases, while the PINN and the finite-volume solution
of these two cases hold the whole Delta. This script writes the whole Delta from the same RaySpec output (site.npz of the
production runs) and changes nothing else.

python tools/cavity_rayspec_delta.py RAYSPEC_RUNS docs/benchmark/data [--check]     (RAYSPEC_RUNS holds p_f1 and p_f2)
"""
import json
import os
import sys
import numpy as np

RUNS, OUT, CHECK = sys.argv[1], sys.argv[2], "--check" in sys.argv
arr = lambda m: np.array([[np.nan if v is None else v for v in r] for r in m], float)
l2 = lambda a, b: 100 * np.sqrt(np.nansum((a - b) ** 2) / np.nansum(b ** 2))
r4 = lambda a: [[None if not np.isfinite(v) else float(f"{v:.4g}") for v in r] for r in a]
for case, run, U in (("cav_f1_hs", "p_f1", 0.5 * 2 ** 0.5), ("cav_f2_hs", "p_f2", 2 ** 0.5)):
    f = os.path.join(OUT, case + ".json")
    s = open(f, "rb").read().decode("utf-8")
    c = json.loads(s)
    z = np.load(os.path.join(RUNS, run, "site.npz"))
    m = {k: arr(v) for k, v in c["maps"]["dcs"].items()}
    dev = {k: l2((z[k] - (1.0 if k in ("rho", "T") else 0.0)) / U, m[k]) for k in m if k != "Delta"}
    D = z["Delta"] / U
    ref, pinn = arr(c["maps"]["ref"]["Delta"]), arr(c["maps"]["pinn"]["Delta"])
    print(case, "other moments against the stored ones, largest L2 %.4f %%" % max(dev.values()),
          "| antisymmetric part against the stored Delta %.4f %%" % l2(0.5 * (D - D[:, ::-1]), m["Delta"]),
          "| stored Delta: RaySpec-DVM %.2f, PINN-RaySpec %.2f %%" % (l2(m["Delta"], ref), l2(pinn, m["Delta"])),
          "| whole Delta: RaySpec-DVM %.2f, PINN-RaySpec %.2f, PINN-DVM %.2f %%" % (l2(D, ref), l2(pinn, D), l2(pinn, ref)))
    assert max(dev.values()) < 0.02
    if not CHECK:
        old = json.dumps(c["maps"]["dcs"]["Delta"], separators=(",", ":"))
        assert s.count(old) == 1
        s = s.replace(old, json.dumps(r4(D), separators=(",", ":")))
        n = json.loads(s)
        n["maps"]["dcs"].pop("Delta"), c["maps"]["dcs"].pop("Delta")
        assert n == c
        open(f, "wb").write(s.encode("utf-8"))
        print("   written, everything else unchanged")
