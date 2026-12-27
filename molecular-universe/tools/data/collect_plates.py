"""Collect the full-Boltzmann solutions between two plates (tools/boltzmann1d/couette) into one file for the browser.
Usage: python3 collect_plates.py <folder with cou_*.json, fou_*.json> <output file>"""

import glob, json, sys

out = {
    'source': 'full nonlinear Boltzmann equation, hard spheres, fast spectral method, 32^3 velocities',
    'couette': [],
    'fourier': [],
}
for key, pat in (('couette', 'cou_*.json'), ('fourier', 'fou_*.json')):
    for f in sorted(glob.glob(f'{sys.argv[1]}/{pat}')):
        d = json.load(open(f))
        r = lambda a: [float('%.5g' % v) for v in a]
        out[key].append(
            {
                'Kn': d['Kn'],
                **{k: r(d[k]) for k in ('y', 'n', 'u', 'T', 'pxy', 'qy')},
                'iterations': d['iterations'],
                'residual': d['residual'],
            }
        )
    out[key].sort(key=lambda q: q['Kn'])
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print({k: [q['Kn'] for q in out[k]] for k in ('couette', 'fourier')})
