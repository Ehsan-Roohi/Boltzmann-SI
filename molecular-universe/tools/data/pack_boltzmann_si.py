"""Repack the published Boltzmann-SI benchmark (E. Roohi, https://ehsan-roohi.github.io/Boltzmann-SI/) for the browser.

Usage: python3 pack_boltzmann_si.py <clone of the Boltzmann-SI repository> <output folder>
No value is altered; profiles are interpolated linearly to a common grid and maps are stored as 16-bit integers.
"""

import json, struct, sys
import numpy as np

src, out = sys.argv[1] + '/docs/benchmark/data/', sys.argv[2]
shock = {'source': 'Boltzmann-SI open benchmark, hard spheres', 'series': {}, 'cases': {}}
for M in (2, 3, 5, 8, 10, 15, 20, 30):
    d = json.load(open(f'{src}shk_hs_m{M}.json'))
    shock['series'].update(d['series'])
    c = {}
    for s in d['series']:
        x0, x1 = d['lines']['rho']['data'][s][0][0], d['lines']['rho']['data'][s][0][-1]
        a, b = max(-9.0, x0), min(9.0, x1)
        x = np.linspace(a, b, 121)
        q = {'x': [round(a, 3), round(b, 3)]}
        for k in ('rho', 'u', 'T', 'sigma', 'q'):
            if s in d['lines'][k]['data']:
                X, Y = d['lines'][k]['data'][s][:2]
                q[k] = [float('%.4g' % v) for v in np.interp(x, X, Y)]
        c[s] = q
    shock['cases'][str(M)] = c
json.dump(shock, open(f'{out}/bsi-shock.json', 'w'), separators=(',', ':'), ensure_ascii=False)
F = ('rho', 'ux', 'uy', 'T', 'sxy', 'qx', 'qy')
meta = {'source': 'Boltzmann-SI open benchmark, hard spheres', 'fields': F, 'cases': []}
blob = b''
for cid, delta, mach in (
    ('cav_d01_hs', 0.1, 0.055),
    ('cav_d1_hs', 1, 0.055),
    ('cav_f1_hs', 1, 0.55),
    ('cav_f2_hs', 1, 1.1),
    ('cav_d10_hs', 10, 0.055),
):
    d = json.load(open(f'{src}{cid}.json'))
    g = d['grid']
    e = {
        'id': cid,
        'delta': delta,
        'lid_mach': mach,
        'n': len(g['x']),
        'x': [round(float(v), 5) for v in g['x']],
        'series': {s: d['series'][s] for s in ('pinn', 'ref')},
        'scale': {},
        'offset': {},
    }
    for s in ('ref', 'pinn'):
        for k in F:
            a = np.array(d['maps'][s][k], float)
            assert a.shape == (len(g['y']), len(g['x'])), a.shape
            m = float(np.abs(a).max())
            e['scale'][f'{s}.{k}'] = m
            e['offset'][f'{s}.{k}'] = len(blob)
            blob += np.round(a / m * 32767).astype('<i2').tobytes()
    meta['cases'].append(e)
open(f'{out}/bsi-cavity.bin', 'wb').write(blob)
json.dump(meta, open(f'{out}/bsi-cavity.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print('bytes', len(blob))
