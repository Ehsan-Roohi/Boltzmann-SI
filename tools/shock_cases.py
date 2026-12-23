"""Normal-shock cases of the Interactive Benchmark (imported by make_benchmark_data.py).

root is the folder that holds the shock projects:
  Boltzmann_Shock_PINN_20261118/runs/<run>/profiles.npz          hard-sphere Boltzmann PINN (raw units rho1 = T1 = R = 1, x in lambda_1)
  DSMC_HS_Shock_20261118/M<tag>/profiles.csv                      hard-sphere DSMC, same units, x = 0 at the density midpoint
  Boltzmann_Strong_Shock_Paper_20261130/manuscript/data_files/   DSMC, FSM, DGFS and projection profiles in units of u1 (README there)
  <proj>/<run>/profiles.csv                                        conservative projection method (our GPU code), raw units; <proj> given with --proj
  Monatomic_Shock_PINN_20261118/runs/<run>/results.npz, references/<run>.npz   BGK and Shakhov PINN and DVM (x in mu1/(rho1 sqrt(RT1)))
  Rykov_M2_PINN_20261117/runs/<run>/results.npz, dvm_local/M<m>/profiles.csv  nitrogen, Rykov model
  DSMC_HS_Shock_20261118/N2/M<m>/profiles.csv                     nitrogen DSMC (VHS omega = 0.74, Larsen-Borgnakke), same units
  FSM_HighMach_Shock_20261127/maxwell/runs/Mx8_N80_h0.05, DSMC_HS_Shock_20261118/maxwell/M8   Maxwell molecules, Mach 8
  FSM_HighMach_Shock_20261127/maxwell/{runs/Mx<M>_N80_h0.1, dsmc/post/mxL_M<M>}   Maxwell molecules, Mach 20 and 50
Every profile is shifted so that the density midpoint is at x = 0, cropped to the shock and its tails, and scaled with the
upstream state: rho/rho1, u/u1, T/T1, sigma/(rho1 u1^2), q and m/(rho1 u1^3), R and Delta/(rho1 u1^4).

On its own it writes the cases that are not hard spheres (BGK, Shakhov, nitrogen, Maxwell molecules) and their index entries:
  python tools/shock_cases.py PROJECTS docs/benchmark/data [--check]
"""
import os
import numpy as np

HSQ = [("rho", "Density ρ/ρ₁"), ("u", "Velocity u/u₁"), ("T", "Temperature T/T₁"), ("sigma", "Normal stress σ_xx/(ρ₁u₁²)"),
       ("q", "Heat flux q_x/(ρ₁u₁³)"), ("m", "Third moment m_xxx/(ρ₁u₁³)"), ("R", "Fourth moment R_xx/(ρ₁u₁⁴)"), ("Delta", "Fourth moment Δ/(ρ₁u₁⁴)")]
N2Q = [("rho", "Density ρ/ρ₁"), ("u", "Velocity u/u₁"), ("T", "Temperature T/T₁"), ("Tt", "Translational temperature T_tr/T₁"),
       ("Tr", "Rotational temperature T_rot/T₁"), ("sigma", "Normal stress σ_xx/(ρ₁u₁²)"), ("q", "Translational heat flux q_tr/(ρ₁u₁³)"),
       ("qr", "Rotational heat flux q_rot/(ρ₁u₁³)"), ("R", "Fourth moment R_xx/(ρ₁u₁⁴)"), ("Delta", "Fourth moment Δ/(ρ₁u₁⁴)")]
POWER = {"rho": 0, "u": 1, "T": 0, "Tt": 0, "Tr": 0, "sigma": 2, "q": 3, "qr": 3, "m": 3, "R": 4, "Delta": 4}
SER = {"pinn": "Boltzmann (hard-sphere) PINN", "dsmc": "DSMC (hard spheres)",
       "fsm": "Deterministic Boltzmann: fast spectral method", "dgfs": "Deterministic Boltzmann: discontinuous Galerkin fast spectral",
       "proj": "Deterministic Boltzmann: conservative projection method"}


FOURTH0 = "The fourth moments R_xx and Δ, carried by the few fast molecules ahead of the shock, are the least accurate moments of this PINN"
FOURTH = FOURTH0 + "; the Shocks page gives the figures."
BLIND = "Blind test: the PINN prediction was recorded before the reference was opened. "
MORE_L = ("Trained with a larger weight on the part of the distribution that enters only the fourth moments. The weight was changed after "
          "the blind test at Mach 50, so this case is not a blind test. ")
N2DSMC = (" The DSMC (variable hard spheres, Larsen–Borgnakke rotation) has the viscosity law and the rotational collision number of the "
          "Rykov model, so its difference from the DVM solution is the error of the model equation, not of the PINN.")
# (run, operator, Mach number, note); Shakhov above Mach 20 is left out: those networks are 4 to 18 % off in the heat flux
MONO_RUNS = ([(f"bgk_M{M}_m", "BGK", M, FOURTH0 + ".") for M in (5, 7, 8, 10, 12, 15)] + [("bgk_M20_m", "BGK", 20, FOURTH)]
             + [(f"bgk_alladder_M{M}_m", "BGK", M, MORE_L + FOURTH0 + ".") for M in (30, 40)]
             + [("bgk_ladder_M50_m", "BGK", 50, BLIND + FOURTH + " The networks at Mach 30, 40, 70 and 100 were trained later, with a larger weight on them.")]
             + [(f"bgk_alladder_M{M}_m", "BGK", M, MORE_L + FOURTH0 + ".") for M in (70, 100)]
             + [(f"shakhov_M{M}_m", "Shakhov", M, FOURTH0 + ".") for M in (5, 7, 8, 10, 12)]
             + [("shakhov_ladder_M15_m", "Shakhov", 15, FOURTH0 + "."), ("shakhov_ladder_M20_m", "Shakhov", 20, FOURTH)])


def midshift(x, rho):
    d = rho - 0.5 * (rho[0] + rho[-1])
    i = np.where(d[:-1] * d[1:] <= 0)[0][0]
    return x - (x[i] - d[i] * (x[i + 1] - x[i]) / (d[i + 1] - d[i]))


def scaled(x, cols, u1, raw=True, T1=1.0):
    """cols: dict of raw arrays (rho1 = R = T1 = 1) or of arrays in u1 units (raw=False)."""
    out = {}
    for k, v in cols.items():
        v = np.asarray(v, float)
        if raw:
            out[k] = v if k in ("rho", "T", "Tt", "Tr") else v / u1 ** POWER[k]
        else:
            out[k] = v * u1 ** 2 / T1 if k in ("T", "Tt", "Tr") else v
    return out


def window(x, rho, pad=0.15):
    n = (rho - rho[0]) / (rho[-1] - rho[0])
    lo, hi = x[np.argmax(n > 1e-4)], x[len(n) - 1 - np.argmax((n < 1 - 1e-4)[::-1])]
    w = hi - lo
    return lo - pad * w, hi + pad * w


def r6(a):
    a = np.asarray(a, float)
    return [None if not np.isfinite(v) else float(f"{v:.6g}") for v in a]


def series(x, Z, lo, hi, r4, nmax=1500):
    k = (x >= lo) & (x <= hi)
    idx = np.where(k)[0]
    if len(idx) > nmax:
        idx = idx[np.linspace(0, len(idx) - 1, nmax).round().astype(int)]
    return {q: [r6(x[idx]), r6(v[idx])] for q, v in Z.items()}


def csv(p):
    return np.genfromtxt(p, delimiter=",", names=True)


def build(root, r4, logg, proj=None, hard_spheres=True):
    J = lambda *a: os.path.join(root, *a)
    out = []
    g53 = np.sqrt(5 / 3)

    # ---- hard-sphere Boltzmann
    HS = {2: "M2_boltzmann_v100", 3: "M3_boltzmann_c", 5: "M5_boltzmann_split", 8: "G8_boltzmann", 10: "G10_boltzmann",
          15: "G15_boltzmann_final", 20: "G20_boltzmann_v2", 30: "G30_boltzmann", 40: None, 50: None, 100: None, "inf": None}
    DSMC = {2: "M2", 3: "M3", 5: "M5", 8: "M8", 10: "M10_fine", 15: "M15", 20: "M20", 30: "M30", 40: "M40"}
    PROJ_RAW = {30: "M30_B_h0.6889", 40: "M40_B_h0.9178_t19.25"} if proj else {}
    PAPER = J("Boltzmann_Strong_Shock_Paper_20261130", "manuscript", "data_files")
    for M, run in (HS.items() if hard_spheres else ()):
        inf = M == "inf"
        u1 = 1.0 if inf else M * g53
        T1 = u1 ** 2 if inf else 1.0  # at Mach infinity T is kept in units of u1^2/R
        ser = {}
        if run:
            p = np.load(J("Boltzmann_Shock_PINN_20261118", "runs", run, "profiles.npz"))
            ser["pinn"] = (midshift(p["x"], p["rho"]), scaled(None, {"rho": p["rho"], "u": p["u"], "T": p["T"], "sigma": p["sigma"], "q": p["q"],
                                                                    "m": p["mxxx"], "R": p["R"], "Delta": p["Delta"]}, u1))
        if M in DSMC and os.path.exists(J("DSMC_HS_Shock_20261118", DSMC[M], "profiles.csv")):
            a = csv(J("DSMC_HS_Shock_20261118", DSMC[M], "profiles.csv"))
            ser["dsmc"] = (midshift(a["x"], a["rho"]), scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "sigma": a["sigma"], "q": a["q"],
                                                                    "m": a["mxxx"], "R": a["Rclosure"], "Delta": a["Delta"]}, u1))
        elif os.path.exists(os.path.join(PAPER, f"profile_Ma{M}_DSMC.csv")):
            a = csv(os.path.join(PAPER, f"profile_Ma{M}_DSMC.csv"))
            ser["dsmc"] = (midshift(a["x"], a["rho"]), scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "sigma": a["sigma"], "q": a["q"],
                                                                    "m": a["m"], "R": a["R"], "Delta": a["Delta"]}, u1, raw=False, T1=T1))
        for key, meth in (("fsm", "FSM"), ("dgfs", "DGFS"), ("proj", "projection")):
            f = os.path.join(PAPER, f"profile_Ma{M}_{meth}.csv")
            if os.path.exists(f):
                a = csv(f)
                ser[key] = (midshift(a["x"], a["rho"]), scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "sigma": a["sigma"], "q": a["q"],
                                                                     "m": a["m"], "R": a["R"], "Delta": a["Delta"]}, u1, raw=False, T1=T1))
        if "proj" not in ser and M in PROJ_RAW:
            a = csv(os.path.join(proj, PROJ_RAW[M], "profiles.csv"))
            ser["proj"] = (midshift(a["x"], a["rho"]), scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "sigma": a["sigma"], "q": a["q"],
                                                                    "m": a["mxxx"], "R": a["Rclosure"], "Delta": a["Delta"]}, u1))
        first = ser.get("dsmc") or next(iter(ser.values()))
        lo, hi = window(first[0], first[1]["rho"])
        lo, hi = max(lo, -40.0), min(hi, 30.0)
        QL = HSQ
        note = None if run else "No PINN at this Mach number: the deterministic solutions are compared with DSMC."
        if inf:
            ser = {k: (x, {("Tu" if q == "T" else q): v for q, v in Z.items()}) for k, (x, Z) in ser.items()}
            QL = [("Tu", "Temperature RT/u₁²") if q == "T" else (q, l) for q, l in HSQ]
            note = ("Limit of infinite Mach number: the upstream temperature is zero, so the temperature is shown in units of u₁²/R; "
                    "x is in hard-sphere mean free paths, which do not depend on temperature. " + note)
        out.append(case(f"shk_hs_m{M}", ser, QL, lo, hi, r4, "x / λ₁ (upstream mean free path; x = 0 at the density midpoint)",
                        {"geo": "Normal shock", "mach": "∞" if inf else str(M), "kn": "not a parameter (shock structure)", "op": "Hard-sphere Boltzmann",
                         "sort": (0, 0, 1e9 if inf else M)}, SER, note))

    # ---- BGK and Shakhov
    MONO = J("Monatomic_Shock_PINN_20261118")
    for run, op, M, note in MONO_RUNS:
        u1 = M * g53
        d, e = np.load(os.path.join(MONO, "runs", run, "results.npz")), np.load(os.path.join(MONO, "references", run + ".npz"))
        ser = {"pinn": (midshift(d["x"], d["pinn_rho"]), scaled(None, {"rho": d["pinn_rho"], "u": d["pinn_u"], "T": d["pinn_T"], "sigma": d["pinn_sigma"],
                        "q": d["pinn_qt"], "m": d["pinn_mxxx"], "R": d["pinn_R"], "Delta": d["pinn_Delta"]}, u1)),
               "dvm": (midshift(e["x"], e["rho"]), scaled(None, {"rho": e["rho"], "u": e["u"], "T": e["Tt"], "sigma": e["sigma"], "q": e["qt"],
                       "m": e["mxxx"], "R": e["R"], "Delta": e["Delta"]}, u1))}
        lo, hi = window(*[ser["dvm"][0], ser["dvm"][1]["rho"]])
        lab = {"pinn": f"{op} PINN", "dvm": f"Deterministic {op}: discrete velocity method"}
        out.append(case(f"shk_{op.lower()}_m{M}", ser, HSQ, lo, hi, r4, "x / (μ₁/(ρ₁√(RT₁))); x = 0 at the density midpoint",
                        {"geo": "Normal shock", "mach": str(M), "kn": "not a parameter (shock structure)", "op": op,
                         "sort": (0, 1 if op == "BGK" else 2, M)}, lab, note))

    # ---- nitrogen, Rykov model
    RY = J("Rykov_M2_PINN_20261117")
    g75 = np.sqrt(7 / 5)
    for M, run in ((2, "M2_w32"), (5, "M5_w48m"), (7, "M7_w48m"), (8, "M8_w48m"), (10, "M10_w48m"), (12, "M12_w48m"), (15, "M15_w48m"), (20, "M20_w48mb"), (25, "M25_w48m"), (30, "M30_w48m")):
        u1 = M * g75
        ref = os.path.join(f"runs_M{M}", "base_dx0.05") if M in (2, 7) else f"M{M}"
        d, a = np.load(os.path.join(RY, "runs", run, "results.npz")), csv(os.path.join(RY, "dvm_local", ref, "profiles.csv"))
        ser = {"pinn": (midshift(d["x"], d["pinn_rho"]), scaled(None, {"rho": d["pinn_rho"], "u": d["pinn_u"], "T": d["pinn_T"], "Tt": d["pinn_Tt"],
                        "Tr": d["pinn_Tr"], "sigma": d["pinn_sigma"], "q": d["pinn_qt"], "qr": d["pinn_qr"], "R": d["pinn_R"], "Delta": d["pinn_Delta"]}, u1)),
               "dvm": (midshift(a["x"], a["rho"]), scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "Tt": a["Ttr"], "Tr": a["Trot"],
                       "sigma": a["sigma"], "q": a["qt"], "qr": a["qr"], "R": a["Rclosure"], "Delta": a["Delta"]}, u1))}
        ds = J("DSMC_HS_Shock_20261118", "N2", f"M{M}", "profiles.csv")
        if os.path.exists(ds):
            a = csv(ds)
            ser["dsmc"] = (midshift(a["x"], a["rho"]), scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "Tt": a["T_tr"], "Tr": a["T_rot"],
                           "sigma": a["sigma"], "q": a["q_tr"], "qr": a["q_rot"], "R": a["R_xx"], "Delta": a["Delta"]}, u1))
        lo, hi = window(ser["dvm"][0], ser["dvm"][1]["rho"])
        out.append(case(f"shk_n2_m{M}", ser, N2Q, lo, hi, r4, "x / (μ₁/(ρ₁√(RT₁))); x = 0 at the density midpoint",
                        {"geo": "Normal shock", "mach": str(M), "kn": "not a parameter (shock structure)",
                         "op": "Nitrogen, Rykov model", "sort": (0, 3, M)},
                        {"pinn": "Rykov-model PINN (nitrogen)", "dvm": "Deterministic Rykov model: discrete velocity method",
                         "dsmc": "DSMC (nitrogen, VHS and Larsen–Borgnakke)"},
                        (BLIND if M >= 20 else "") + (FOURTH0 + "." if M in (2, 7) else FOURTH) + (N2DSMC if "dsmc" in ser else "")))

    # ---- Maxwell molecules (deterministic against DSMC); runs with K = u1 have the length unit u1/2 of mu1/(rho1 sqrt(RT1))
    MX = ("FSM_HighMach_Shock_20261127", "maxwell")
    for M in (8, 20, 50):
        u1 = M * g53
        ref = (J("DSMC_HS_Shock_20261118", "maxwell", "M8", "profiles.csv"), 1.0) if M == 8 else (J(*MX, "dsmc", "post", f"mxL_M{M}", "profiles.csv"), u1 / 2)
        run = J(*MX, "runs", "Mx8_N80_h0.05" if M == 8 else f"Mx{M}_N80_h0.1", "profiles.csv")
        ser = {}
        for k, f, sx in (("dsmc",) + ref, ("fsm", run, u1 / 2)):
            a = csv(f)
            ser[k] = (midshift(a["x"], a["rho"]) * sx, scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "sigma": a["sigma"], "q": a["q"],
                      "m": a["mxxx"], "R": a["Rclosure"], "Delta": a["Delta"]}, u1))
        lo, hi = window(ser["dsmc"][0], ser["dsmc"][1]["rho"])
        out.append(case(f"shk_mx_m{M}", ser, HSQ, lo, hi, r4, "x / (μ₁/(ρ₁√(RT₁))); x = 0 at the density midpoint",
                        {"geo": "Normal shock", "mach": str(M), "kn": "not a parameter (shock structure)", "op": "Maxwell molecules", "sort": (0, 6, M), "detonly": True},
                        {"dsmc": "DSMC (Maxwell molecules)", "fsm": "Deterministic Boltzmann (Maxwell molecules): fast spectral method (80³ velocities)"},
                        "Maxwell molecules: the collision rate does not depend on the relative speed, and the viscosity is proportional to T. "
                        "Both methods use the same collision model, with isotropic scattering. No PINN."))
    return out


def case(cid, ser, QL, lo, hi, r4, xlab, meta, labels, note):
    lines = {}
    for q, lab in QL:
        data = {}
        for k, (x, Z) in ser.items():
            if q in Z:
                data[k] = series(x, {q: Z[q]}, lo, hi, r4)[q]
        if len(data) > 1:
            lines[q] = {"label": lab, "x": xlab, "data": data}
    keys = list(ser)
    series_lab = {k: labels[k] for k in keys}
    c = {"id": cid, "type": "shock", "quantities": [{"id": q, "label": v["label"], "kind": "line"} for q, v in lines.items()],
         "lines": lines, "series": series_lab, "note": note or ""}
    m = dict(meta)
    m["id"] = cid
    m["refs"] = [k for k in keys if not k.startswith("pinn")]
    return c, m


if __name__ == "__main__":
    import json
    import sys
    PRJ, OUT, CHECK = sys.argv[1], sys.argv[2], "--check" in sys.argv
    IDX = os.path.join(OUT, "index.json")
    new = build(PRJ, None, None, hard_spheres=False)
    gr = lambda x: np.asarray([np.nan if v is None else v for v in x], float)
    for c, meta in new:
        k = list(c["series"])
        base = "dvm" if "dvm" in k else "dsmc"
        txt = []
        for other in [o for o in k if o != base]:
            e = {}
            for q, L in c["lines"].items():
                (xa, ya), (xb, yb) = map(lambda s_: (gr(s_[0]), gr(s_[1])), (L["data"][other], L["data"][base]))
                m = (xa >= xb[0]) & (xa <= xb[-1])
                r = np.interp(xa[m], xb, yb)
                e[q] = 100 * np.sqrt(((ya[m] - r) ** 2).sum() / (r ** 2).sum())
            txt.append(f"{other}-{base}: " + " ".join(f"{q} {v:.2f}" for q, v in e.items()))
        print(c["id"].ljust(17), " | ".join(txt))
        if not CHECK:
            with open(os.path.join(OUT, c["id"] + ".json"), "w", encoding="utf-8", newline="") as fh:
                json.dump(c, fh, ensure_ascii=False, separators=(",", ":"))
    if not CHECK:
        I = json.load(open(IDX, encoding="utf-8"))
        ids = {m["id"] for _, m in new}
        rank = {"Hard-sphere Boltzmann": 0, "BGK": 1, "Shakhov": 2, "Nitrogen, Rykov model": 3}
        shocks = [e for e in I if e["geo"] == "Normal shock" and e["id"] not in ids] + [{k: v for k, v in m.items() if k != "sort"} for _, m in new]
        mach = lambda e: float("inf") if e["mach"] == "∞" else float(e["mach"])
        order = {id(e): i for i, e in enumerate(shocks)}
        shocks.sort(key=lambda e: (rank.get(e["op"], 9), mach(e) if e["op"] in rank else 0, order[id(e)]))
        I = shocks + [e for e in I if e["geo"] != "Normal shock"]
        with open(IDX, "w", encoding="utf-8", newline="") as fh:
            json.dump(I, fh, ensure_ascii=False, separators=(",", ":"))
        print("cases", len(I), "shocks", len(shocks))
