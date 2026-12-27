"""Train the two surrogate networks of chapters 10 and 11 on solutions of the full Boltzmann equation.

Usage: python3 plates.py <folder with trc_*.json, trf_*.json, cou_*.json, fou_*.json> <output file> [steps]
Training uses only the files trc_* (Couette) and trf_* (heat transfer). The files cou_* and fou_* lie at other
Knudsen numbers; they are used once, after the training, to measure the error. Plain numpy, Adam.
Inputs: log10 Kn, position, distance to each wall in mean free paths. Outputs: velocity, temperature, density, flux.
"""

import glob, json, sys
import numpy as np

root, out, steps = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 40000


def load(p):
    return sorted((json.load(open(f)) for f in glob.glob(f'{root}/{p}_*.json')), key=lambda d: d['Kn'])


def feats(Kn, y):
    return np.stack(
        [
            np.full_like(y, np.log10(Kn)),
            2 * y - 1,
            np.sqrt(np.minimum(1, y / Kn)),
            np.sqrt(np.minimum(1, (1 - y) / Kn)),
        ],
        1,
    )


def table(d, kind):
    y, f = np.array(d['y']), np.array(d['pxy' if kind == 'couette' else 'qy'])
    return feats(d['Kn'], y), np.stack(
        [d['u'], np.array(d['T']) - 1, np.array(d['n']) - 1, np.full_like(y, f.mean())], 1
    )


def train(kind, tr, te, seed=3):
    rng = np.random.default_rng(seed)
    X, Y = map(np.concatenate, zip(*(table(d, kind) for d in tr)))
    if kind == 'couette':
        X, Y = np.concatenate([X, X[:, [0, 1, 3, 2]] * [1, -1, 1, 1]]), np.concatenate(
            [Y, Y * [-1, 1, 1, 1]]
        )  # the mirror image is a solution too
    scale = np.maximum(np.abs(Y).max(0), 1e-9)
    Y = Y / scale
    sizes = [4, 32, 32, 4]
    W = [rng.normal(0, np.sqrt(2 / (a + b)), (b, a)) for a, b in zip(sizes, sizes[1:])]
    B = [np.zeros(b) for b in sizes[1:]]
    P = W + B
    m = [np.zeros_like(p) for p in P]
    v = [np.zeros_like(p) for p in P]

    def fwd(x):
        a = [x]
        for l in range(3):
            z = a[-1] @ W[l].T + B[l]
            a.append(np.tanh(z) if l < 2 else z)
        return a

    for t in range(1, steps + 1):
        a = fwd(X)
        g = 2 * (a[-1] - Y) / len(X)
        G, H = [None] * 3, [None] * 3
        for l in (2, 1, 0):
            G[l] = g.T @ a[l]
            H[l] = g.sum(0)
            if l:
                g = (g @ W[l]) * (1 - a[l] ** 2)
        lr = 4e-3 * 0.5 * (1 + np.cos(np.pi * t / steps)) + 1e-6
        for j, (p, q) in enumerate(zip(P, G + H)):
            m[j] += 0.1 * (q - m[j])
            v[j] += 0.001 * (q * q - v[j])
            p -= lr * (m[j] / (1 - 0.9**t)) / (np.sqrt(v[j] / (1 - 0.999**t)) + 1e-9)

    def rate(d):
        x, y = table(d, kind)
        p = fwd(x)[-1] * scale
        r = lambda k: float('%.3g' % np.sqrt(((p[:, k] - y[:, k]) ** 2).mean()))
        return {'Kn': d['Kn'], 'u': r(0), 'T': r(1), 'flux': float('%.3g' % abs(p[:, 3].mean() / y[0, 3] - 1))}

    print(kind, 'training loss', float(((fwd(X)[-1] - Y) ** 2).mean()))
    tests = [rate(d) for d in te]
    for q in tests:
        print('  unseen Kn', q)
    return {
        'kind': kind,
        'net': {
            'sizes': sizes,
            'W': [[float('%.6g' % q) for q in w.ravel()] for w in W],
            'b': [[float('%.6g' % q) for q in b] for b in B],
        },
        'parameters': int(sum(p.size for p in P)),
        'trained': [d['Kn'] for d in tr],
        'tested': tests,
        'scale': [float('%.8g' % s) for s in scale],
    }


R = {'couette': train('couette', load('trc'), load('cou')), 'fourier': train('fourier', load('trf'), load('fou'))}
json.dump(R, open(out, 'w'), separators=(',', ':'))
