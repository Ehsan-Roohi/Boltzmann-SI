"""Normal-shock cases of the Interactive Benchmark (imported by make_benchmark_data.py).

root is the folder that holds the shock projects:
  Boltzmann_Shock_PINN_20261118/runs/<run>/profiles.npz          hard-sphere Boltzmann PINN (raw units rho1 = T1 = R = 1, x in lambda_1)
  DSMC_HS_Shock_20261118/M<tag>/profiles.csv                      hard-sphere DSMC, same units, x = 0 at the density midpoint
  Boltzmann_Strong_Shock_Paper_20261130/manuscript/data_files/   DSMC, FSM, DGFS and projection profiles in units of u1 (README there)
  <proj>/<run>/profiles.csv                                        conservative projection method (our GPU code), raw units; <proj> given with --proj
  Monatomic_Shock_PINN_20261118/runs/<run>/results.npz, references/<run>.npz   BGK and Shakhov PINN and DVM (x in mu1/(rho1 sqrt(RT1)))
  Rykov_M2_PINN_20261117/runs/<run>/results.npz, dvm_local/M<m>/profiles.csv  nitrogen, Rykov model
Every profile is shifted so that the density midpoint is at x = 0, cropped to the shock and its tails, and scaled with the
upstream state: rho/rho1, u/u1, T/T1, sigma/(rho1 u1^2), q and m/(rho1 u1^3), R and Delta/(rho1 u1^4).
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


FOURTH = ("The fourth moments R_xx and Δ, carried by the few fast molecules ahead of the shock, are the least accurate "
          "moments of this PINN; the Shocks page gives the figures.")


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


def build(root, r4, logg, proj=None):
    J = lambda *a: os.path.join(root, *a)
    out = []
    g53 = np.sqrt(5 / 3)

    # ---- hard-sphere Boltzmann
    HS = {2: "M2_boltzmann_v100", 3: "M3_boltzmann_c", 5: "M5_boltzmann_split", 8: "G8_boltzmann", 10: "G10_boltzmann",
          15: "G15_boltzmann_final", 20: "G20_boltzmann_v2", 30: "G30_boltzmann", 40: None, 50: None, 100: None, "inf": None}
    DSMC = {2: "M2", 3: "M3", 5: "M5", 8: "M8", 10: "M10_fine", 15: "M15", 20: "M20", 30: "M30", 40: "M40"}
    PROJ_RAW = {30: "M30_B_h0.6889", 40: "M40_B_h0.9178_t19.25"} if proj else {}
    PAPER = J("Boltzmann_Strong_Shock_Paper_20261130", "manuscript", "data_files")
    for M, run in HS.items():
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
    for run, op, M, blind in (("bgk_M20_m", "BGK", 20, False), ("bgk_ladder_M50_m", "BGK", 50, True), ("shakhov_ladder_M20_m", "Shakhov", 20, False)):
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
                         "sort": (0, 1 if op == "BGK" else 2, M)}, lab,
                        (("Blind test: the PINN prediction was recorded before the reference was opened. " if blind else "") + FOURTH)))

    # ---- nitrogen, Rykov model
    RY = J("Rykov_M2_PINN_20261117")
    g75 = np.sqrt(7 / 5)
    for M, run in ((5, "M5_w48m"), (8, "M8_w48m"), (10, "M10_w48m"), (12, "M12_w48m"), (15, "M15_w48m"), (20, "M20_w48mb"), (25, "M25_w48m"), (30, "M30_w48m")):
        u1 = M * g75
        d, a = np.load(os.path.join(RY, "runs", run, "results.npz")), csv(os.path.join(RY, "dvm_local", f"M{M}", "profiles.csv"))
        ser = {"pinn": (midshift(d["x"], d["pinn_rho"]), scaled(None, {"rho": d["pinn_rho"], "u": d["pinn_u"], "T": d["pinn_T"], "Tt": d["pinn_Tt"],
                        "Tr": d["pinn_Tr"], "sigma": d["pinn_sigma"], "q": d["pinn_qt"], "qr": d["pinn_qr"], "R": d["pinn_R"], "Delta": d["pinn_Delta"]}, u1)),
               "dvm": (midshift(a["x"], a["rho"]), scaled(None, {"rho": a["rho"], "u": a["u"], "T": a["T"], "Tt": a["Ttr"], "Tr": a["Trot"],
                       "sigma": a["sigma"], "q": a["qt"], "qr": a["qr"], "R": a["Rclosure"], "Delta": a["Delta"]}, u1))}
        lo, hi = window(ser["dvm"][0], ser["dvm"][1]["rho"])
        blind = M >= 20
        out.append(case(f"shk_n2_m{M}", ser, N2Q, lo, hi, r4, "x / (μ₁/(ρ₁√(RT₁))); x = 0 at the density midpoint",
                        {"geo": "Normal shock", "mach": str(M), "kn": "not a parameter (shock structure)",
                         "op": "Nitrogen, Rykov model", "sort": (0, 3, M)},
                        {"pinn": "Rykov-model PINN (nitrogen)", "dvm": "Deterministic Rykov model: discrete velocity method"},
                        (("Blind test: the PINN prediction was recorded before the reference was opened. " if blind else "") + FOURTH)))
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
