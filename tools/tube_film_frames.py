"""Puts the frames of the shock-tube film together: stored solutions of the full Boltzmann equation, and between them a kinetic model started from the last one.

Usage: python tools/tube_film_frames.py <folder of the parts> <folder of the stored solutions> <frames.npy>
The parts are the output of the model (Shakhov relaxation in place of the Boltzmann operator, same cells and walls), one file per interval:
part_k.bin, 32-bit numbers (time, x, y, 5) with density, velocity (2) in units of the speed of sound, translational and rotational temperature; times_k.txt.
At the end of an interval the model differs a little from the next stored field.  That difference is added gradually over the interval,
so that the film passes through every stored field exactly.  The table shows how large it is: the mean, and the largest value in any cell.
The limits for the mark ok were set beforehand: mean below 0.5 %, largest value below 3 % of the colour range (3.6 in density, 0.077 in temperature); otherwise LOOK at the frames.
"""
import os
import sys
import numpy as np

NX, NY, NF = 350, 175, 600
T0 = 0.110619015537
TIMES = [0.0, T0, 0.175, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]


def stored(d, t):
    if t == 0:
        f = np.zeros((NX, NY, 4))
        f[..., 0] = np.where(np.arange(NX) < NX // 2, 120.0, 1.2)[:, None]
        f[..., 3] = 1
        return f
    z = np.load(os.path.join(d, ("ckpt_moments_t0.1106" if t == T0 else f"moments_t{t:.4f}") + ".npz"))
    return np.stack([z["rho"], z["u_their"], z["v_their"], z["T"]], -1)


def part(p, k):
    t = np.loadtxt(os.path.join(p, f"times_{k}.txt"), ndmin=1)
    f = np.fromfile(os.path.join(p, f"part_{k}.bin"), np.float32).reshape(-1, NX, NY, 5).astype(np.float64)
    assert len(f) == len(t), (k, len(f), len(t))
    return t, np.stack([f[..., 0], f[..., 1], f[..., 2], 0.6 * f[..., 3] + 0.4 * f[..., 4]], -1)


def off(f, b):
    """Mean difference of density, temperature (per cent of the mean) and velocity (in c); share of the cells whose density is off by more than 5 %."""
    e = np.abs(f - b)
    return 100 * e[..., 0].mean() / b[..., 0].mean(), 100 * e[..., 3].mean() / b[..., 3].mean(), np.hypot(e[..., 1], e[..., 2]).mean(), 100 * (e[..., 0] > 0.05 * b[..., 0]).mean()


if __name__ == "__main__":
    p, d, out = sys.argv[1:4]
    A = np.lib.format.open_memmap(out, "w+", np.float32, (NF + 1, NX, NY, 4))
    done = np.zeros(NF + 1, bool)
    print("interval            density  temperature  velocity   cells off by > 5 %   largest difference: density at (x, y)          temperature at (x, y)        change over the interval")
    for k in range(len(TIMES) - 1):
        if not os.path.exists(os.path.join(p, f"part_{k}.bin")):
            continue
        t0, t1 = TIMES[k], TIMES[k + 1]
        b0, b1 = stored(d, t0), stored(d, t1)
        try:
            t, f = part(p, k)
        except (AssertionError, ValueError) as e:
            print("interval", k, "not complete", e)
            continue
        a, c = off(f[-1], b1), off(b0, b1)
        e = np.abs(f[-1] - b1)
        w = [(e[..., m].max(), *np.unravel_index(e[..., m].argmax(), (NX, NY))) for m in (0, 3)]
        ok = a[0] < 0.5 and a[1] < 0.5 and w[0][0] < 3.6 and w[1][0] < 0.077
        print(f"{t0:.4f} -> {t1:.4f}   {a[0]:6.3f} %  {a[1]:6.3f} %   {a[2]:.4f}   {a[3]:6.2f} %      " + "   ".join(f"{m:7.3f} at ({(i + .5) / NX:.3f}, {(j + .5) / 2 / NY:.3f})" for m, i, j in w) + f"     {c[0]:6.1f} %  {c[1]:6.1f} %  {c[2]:.3f}   {'ok' if ok else 'LOOK'}; lowest density {f[..., 0].min():.3f}, temperature {f[..., 3].min():.3f}..{f[..., 3].max():.3f}")
        if k == 5:                                   # a field that was not used: 0.4738 (density and velocity)
            i = int(np.argmin(abs(t - 0.473823801508)))
            z = np.load(os.path.join(d, "hermite_t0.4738.npz"))
            g = f[i] + (t[i] - t0) / (t1 - t0) * (b1 - f[-1])
            for n, q in (("model", f[i]), ("film", g)):
                e = np.abs(q[..., 0] - z["n"])
                print(f"   check at t = {t[i]:.4f}, a stored field that was not used: density of the {n} off by {100 * e.mean() / z['n'].mean():.2f} %, velocity {np.hypot(q[..., 1] - z['u'] * (2 / 1.4) ** .5, q[..., 2] - z['v'] * (2 / 1.4) ** .5).mean():.4f}")
        for q, g in zip(t, f):
            m = q * NF
            if abs(m - round(m)) < 1e-6:
                A[round(m)] = g + (q - t0) / (t1 - t0) * (b1 - f[-1])
                done[round(m)] = True
        m = t0 * NF
        if abs(m - round(m)) < 1e-6:
            A[round(m)] = b0
            done[round(m)] = True
    A.flush()
    print("frames", done.sum(), "of", NF + 1, "" if done.all() else f"missing from {np.nonzero(~done)[0][:3]}")
