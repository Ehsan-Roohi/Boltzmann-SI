# Denoise the baked light, multiply by the surface colour, apply the display transform, write web files.
import os, sys, json, numpy as np, cv2

HERE = os.path.dirname(os.path.abspath(__file__))
B = HERE + '/bake'
OUT = sys.argv[1] if len(sys.argv) > 1 else HERE + '/web'
os.makedirs(OUT, exist_ok=True)
import pyoidn
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = 0.62
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_depth = '8'


def display(a, name):
    h, w = a.shape[:2]
    im = bpy.data.images.new(name, w, h, float_buffer=True, alpha=False)
    im.colorspace_settings.name = 'Linear Rec.709'
    q = np.ones((h, w, 4), np.float32)
    q[..., :3] = a
    im.pixels.foreach_set(q.ravel())
    im.update()
    p = f'{HERE}/tmp_{name}.png'
    im.save_render(p, scene=sc)
    bpy.data.images.remove(im)
    o = cv2.imread(p)
    os.remove(p)
    return o  # bgr, top row first


Q = {'floor': 86, 'rug': 84, 'shell': 86, 'furn': 86, 'soft': 84, 'books': 82, 'small': 86, 'board': 88}
for k in Q:
    if not os.path.exists(f'{B}/{k}_lit.npy'):
        print('missing', k)
        continue
    alb = np.load(f'{B}/{k}_alb.npy')
    lit = np.load(f'{B}/{k}_lit.npy')
    A = alb[..., :3]
    h, w = lit.shape[:2]
    a_small = cv2.resize(A, (w, h), interpolation=cv2.INTER_AREA)
    mask = lit[..., 3] > 0.5
    E = lit[..., :3] / np.maximum(a_small, 0.012)
    E[~mask] = 0
    lim = np.percentile(E[mask], 99.95) if mask.any() else 1
    E = np.clip(E, 0, lim)
    if k == 'floor':
        # the bevels between planks see the sky below the floor: use the light of the neighbours and keep a dark joint
        med = np.dstack([cv2.medianBlur(E[..., c].astype(np.float32), 5) for c in range(3)])
        med = np.dstack([cv2.medianBlur(med[..., c], 5) for c in range(3)])
        bad = (E.sum(-1) > 1.35 * med.sum(-1) + 0.02) & mask
        b8 = bad.astype(np.uint8)
        lines = cv2.morphologyEx(b8, cv2.MORPH_OPEN, np.ones((11, 1), np.uint8)) | cv2.morphologyEx(
            b8, cv2.MORPH_OPEN, np.ones((1, 11), np.uint8)
        )
        bad = lines > 0
        E[bad] = med[bad]
        J = cv2.resize(
            cv2.GaussianBlur(bad.astype(np.float32), (0, 0), 0.7),
            (A.shape[1], A.shape[0]),
            interpolation=cv2.INTER_LINEAR,
        )
        A = A * (1 - 0.62 * np.clip(J * 1.5, 0, 1)[..., None])
        a_small = cv2.resize(A, (w, h), interpolation=cv2.INTER_AREA)
    # fill the empty atlas area before filtering so that no dark edge bleeds in
    f = E.copy()
    m = mask.astype(np.float32)
    for r in (3, 7, 15, 31, 63):
        bl = cv2.blur(f * m[..., None], (r, r))
        bw = cv2.blur(m, (r, r))
        hole = (m < 0.5) & (bw > 1e-3)
        f[hole] = (bl / np.maximum(bw, 1e-6)[..., None])[hole]
        m[hole] = 1
    D = pyoidn.denoise(np.ascontiguousarray(f.astype(np.float32)), hdr=True, filter_type='RTLightmap')
    H, W = A.shape[:2]
    D = cv2.resize(D, (W, H), interpolation=cv2.INTER_CUBIC)
    C = np.maximum(D, 0) * np.maximum(A, 0.012)
    img = display(C, k)
    q = Q[k]
    cv2.imwrite(
        f'{OUT}/{k}.jpg',
        img,
        [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_PROGRESSIVE, 1, cv2.IMWRITE_JPEG_OPTIMIZE, 1],
    )
    s = cv2.resize(img, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    cv2.imwrite(
        f'{OUT}/{k}-sm.jpg',
        s,
        [cv2.IMWRITE_JPEG_QUALITY, q - 4, cv2.IMWRITE_JPEG_PROGRESSIVE, 1, cv2.IMWRITE_JPEG_OPTIMIZE, 1],
    )
    print(
        k,
        img.shape,
        os.path.getsize(f'{OUT}/{k}.jpg') // 1024,
        'KB',
        os.path.getsize(f'{OUT}/{k}-sm.jpg') // 1024,
        'KB',
        flush=True,
    )
bd = cv2.imread(HERE + '/tex/backdrop.png')[..., ::-1].astype(np.float32) / 255
lin = np.where(bd <= 0.04045, bd / 12.92, ((bd + 0.055) / 1.055) ** 2.4) * 3.4
cv2.imwrite(
    f'{OUT}/outside.jpg',
    cv2.resize(display(lin[::-1], 'bd'), (1024, 614), interpolation=cv2.INTER_AREA),
    [cv2.IMWRITE_JPEG_QUALITY, 84],
)
if os.path.exists(B + '/env.exr'):
    os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
    e = bpy.data.images.load(B + '/env.exr')
    w, h = e.size
    q = np.empty(w * h * 4, np.float32)
    e.pixels.foreach_get(q)
    q = q.reshape(h, w, 4)[..., :3]
    img = display(q, 'env')
    cv2.imwrite(f'{OUT}/env.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    print('env', img.shape)
meta = {'groups': {}}
blob = b''
for k in list(Q) + ['metal']:
    p = f'{B}/geo_{k}.npz'
    if not os.path.exists(p):
        continue
    g = np.load(p)
    P = g['p']
    lo = P.min(0)
    hi = P.max(0)
    ps = np.round((P - lo) / np.maximum(hi - lo, 1e-9) * 65535).astype(np.uint16)
    n = np.round(g['n'] * 127).astype(np.int8)
    uv = np.round(np.clip(g['uv'], 0, 1) * 65535).astype(np.uint16)
    i = g['i']
    it = np.uint16 if len(P) < 65536 else np.uint32

    def add(a):
        global blob
        while len(blob) % 4:
            blob += b'\0'
        o = len(blob)
        blob += a.tobytes()
        return o

    n4 = np.zeros((len(P), 4), np.int8)
    n4[:, :3] = n
    p4 = np.zeros((len(P), 4), np.uint16)
    p4[:, :3] = ps
    meta['groups'][k] = {
        'count': len(P),
        'tri': len(i),
        'lo': lo.tolist(),
        'hi': hi.tolist(),
        'p': add(p4),
        'n': add(n4),
        'uv': add(uv),
        'i': add(i.astype(it)),
        'wide': it is np.uint32,
    }
open(OUT + '/room.bin', 'wb').write(blob)
json.dump(meta, open(OUT + '/room.json', 'w'))
print('bin', len(blob) // 1024, 'KB')
