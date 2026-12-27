"""Train the learned collision operator of chapter 11 on pairs (state, exact collision term).

Usage: python3 learned_operator.py pairs.bin out.json
The network adds a correction to BGK relaxation. States used for testing come from different initial
conditions than those used for training. Plain numpy, Adam, mean-square loss.
"""

import json, sys
import numpy as np

N, NU0, rng = 48, 0.67, np.random.default_rng(7)
D = np.fromfile(sys.argv[1], '<f4').reshape(-1, 2 * N)
S, Q = D[:, :N], D[:, N:]
k = 5
n = len(S) // k
cut = int(0.9 * n) * k
X, Y, Xt, Yt = S[:cut], (Q + NU0 * S)[:cut], S[cut:], (Q + NU0 * S)[cut:]
sizes = [N, 96, 96, N]
W = [rng.normal(0, np.sqrt(2 / (a + b)), (b, a)).astype('f4') for a, b in zip(sizes, sizes[1:])]
B = [np.zeros(b, 'f4') for b in sizes[1:]]
W[-1] *= 0.1
P = W + B
m = [np.zeros_like(p) for p in P]
v = [np.zeros_like(p) for p in P]


def fwd(x):
    a = [x]
    for l in range(3):
        z = a[-1] @ W[l].T + B[l]
        a.append(np.tanh(z) if l < 2 else z)
    return a


def err(x, y, q):
    return float(np.sqrt(((fwd(x)[-1] - y) ** 2).sum() / (q**2).sum()))


steps = int(sys.argv[3]) if len(sys.argv) > 3 else 60000
bs = 256
for t in range(1, steps + 1):
    i = rng.integers(0, cut, bs)
    x, y = X[i], Y[i]
    a = fwd(x)
    g = 2 * (a[-1] - y) / bs
    G, H = [None] * 3, [None] * 3
    for l in (2, 1, 0):
        G[l] = g.T @ a[l]
        H[l] = g.sum(0)
        if l:
            g = (g @ W[l]) * (1 - a[l] ** 2)
    lr = 2e-3 * 0.5 * (1 + np.cos(np.pi * t / steps)) + 2e-6
    for j, (p, q) in enumerate(zip(P, G + H)):
        m[j] += 0.1 * (q - m[j])
        v[j] += 0.001 * (q * q - v[j])
        p -= lr * (m[j] / (1 - 0.9**t)) / (np.sqrt(v[j] / (1 - 0.999**t)) + 1e-8)
    if t % 10000 == 0 or t == 1:
        print(
            t,
            'train',
            round(err(X[:4000], Y[:4000], Q[:4000]), 5),
            'test',
            round(err(Xt, Yt, Q[cut:]), 5),
            'BGK',
            round(float(np.sqrt((Yt**2).sum() / (Q[cut:] ** 2).sum())), 5),
            flush=True,
        )
json.dump(
    {
        'net': {
            'sizes': sizes,
            'W': [[float('%.5g' % q) for q in w.ravel()] for w in W],
            'b': [[float('%.5g' % q) for q in b] for b in B],
        },
        'parameters': int(sum(p.size for p in P)),
        'samples': int(cut),
        'states': int(cut // k),
        'testError': err(Xt, Yt, Q[cut:]),
        'bgkError': float(np.sqrt((Yt**2).sum() / (Q[cut:] ** 2).sum())),
    },
    open(sys.argv[2], 'w'),
    separators=(',', ':'),
)
