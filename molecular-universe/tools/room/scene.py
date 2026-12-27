import bpy, bmesh, math, random, sys, os
import numpy as np
from mathutils import Vector, Matrix, Euler

random.seed(11)
np.random.seed(11)
HERE = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
RX, RY, RZ = 6.0, 5.0, 3.0  # room size in metres
G = {}  # object groups for baking


# ---------- materials ----------
def mat(name, color=(0.8, 0.8, 0.8), rough=0.6, metal=0, nodes=None, spec=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if 'Specular IOR Level' in b.inputs:
        b.inputs['Specular IOR Level'].default_value = spec
    if nodes:
        nodes(m.node_tree, b)
    return m


def N(t, kind, loc=(0, 0), **kw):
    n = t.nodes.new(kind)
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def ramp(t, stops):
    r = N(t, 'ShaderNodeValToRGB')
    e = r.color_ramp.elements
    while len(e) > len(stops):
        e.remove(e[-1])
    while len(e) < len(stops):
        e.new(1)
    for i, (p, c) in enumerate(stops):
        e[i].position = p
        e[i].color = (*c, 1)
    return r


def wood(c1, c2, scale=1.0, axis='X', rough=0.45, plank=None):
    def f(t, b):
        tc = N(t, 'ShaderNodeTexCoord')
        mp = N(t, 'ShaderNodeMapping')
        s = {'X': (1.2, 14, 14), 'Y': (14, 1.2, 14), 'Z': (14, 14, 1.2)}[axis]
        mp.inputs['Scale'].default_value = [q * scale for q in s]
        t.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        n1 = N(t, 'ShaderNodeTexNoise')
        n1.inputs['Scale'].default_value = 1.6
        n1.inputs['Detail'].default_value = 9
        n1.inputs['Roughness'].default_value = 0.62
        n1.inputs['Distortion'].default_value = 1.1
        t.links.new(mp.outputs['Vector'], n1.inputs['Vector'])
        r = ramp(t, [(0.32, c1), (0.68, c2)])
        t.links.new(n1.outputs['Fac'] if 'Fac' in n1.outputs else n1.outputs[0], r.inputs['Fac'])
        out = r.outputs['Color']
        if plank:
            oi = N(t, 'ShaderNodeObjectInfo')
            hs = N(t, 'ShaderNodeHueSaturation')
            mr = N(t, 'ShaderNodeMapRange')
            mr.inputs['To Min'].default_value = 0.72
            mr.inputs['To Max'].default_value = 1.22
            t.links.new(oi.outputs['Random'], mr.inputs['Value'])
            t.links.new(mr.outputs['Result'], hs.inputs['Value'])
            t.links.new(out, hs.inputs['Color'])
            out = hs.outputs['Color']
        t.links.new(out, b.inputs['Base Color'])
        bp = N(t, 'ShaderNodeBump')
        bp.inputs['Strength'].default_value = 0.12
        bp.inputs['Distance'].default_value = 0.004
        t.links.new(n1.outputs[0], bp.inputs['Height'])
        t.links.new(bp.outputs['Normal'], b.inputs['Normal'])

    return mat('wood', (0.4, 0.25, 0.15), rough, nodes=f)


def noisy(c1, c2, scale=8, rough=0.9, bump=0.0):
    def f(t, b):
        tc = N(t, 'ShaderNodeTexCoord')
        n1 = N(t, 'ShaderNodeTexNoise')
        n1.inputs['Scale'].default_value = scale
        n1.inputs['Detail'].default_value = 8
        t.links.new(tc.outputs['Object'], n1.inputs['Vector'])
        r = ramp(t, [(0.3, c1), (0.7, c2)])
        t.links.new(n1.outputs[0], r.inputs['Fac'])
        t.links.new(r.outputs['Color'], b.inputs['Base Color'])
        if bump:
            bp = N(t, 'ShaderNodeBump')
            bp.inputs['Strength'].default_value = bump
            bp.inputs['Distance'].default_value = 0.01
            t.links.new(n1.outputs[0], bp.inputs['Height'])
            t.links.new(bp.outputs['Normal'], b.inputs['Normal'])

    return mat('noisy', c1, rough, nodes=f)


def image_mat(path, rough=0.8):
    def f(t, b):
        im = N(t, 'ShaderNodeTexImage')
        im.image = bpy.data.images.load(path)
        uv = N(t, 'ShaderNodeUVMap')
        uv.uv_map = 'UVMap'
        t.links.new(uv.outputs['UV'], im.inputs['Vector'])
        t.links.new(im.outputs['Color'], b.inputs['Base Color'])

    return mat('img', (1, 1, 1), rough, nodes=f)


M = dict(
    wall=noisy((0.60, 0.63, 0.60), (0.66, 0.69, 0.655), 2.2, 0.95, 0.02),
    trim=mat('trim', (0.80, 0.79, 0.75), 0.5),
    ceil=mat('ceil', (0.82, 0.81, 0.78), 0.95),
    oak=wood((0.235, 0.125, 0.062), (0.42, 0.255, 0.14), 1, 'X', 0.38, plank=True),
    walnut=wood((0.075, 0.038, 0.02), (0.19, 0.098, 0.052), 1.2, 'X', 0.35),
    walnutZ=wood((0.075, 0.038, 0.02), (0.19, 0.098, 0.052), 1.2, 'Z', 0.35),
    walnutY=wood((0.075, 0.038, 0.02), (0.19, 0.098, 0.052), 1.2, 'Y', 0.35),
    brass=mat('brass', (0.78, 0.56, 0.26), 0.28, 1),
    steel=mat('steel', (0.5, 0.5, 0.5), 0.35, 1),
    black=mat('black', (0.02, 0.02, 0.022), 0.4),
    paper=mat('paper', (0.82, 0.79, 0.71), 0.9),
    page=noisy((0.72, 0.68, 0.58), (0.80, 0.76, 0.66), 90, 0.95),
    leather=noisy((0.145, 0.042, 0.024), (0.23, 0.07, 0.038), 26, 0.5, 0.25),
    ceramic=mat('ceramic', (0.84, 0.85, 0.84), 0.25),
    navy=mat('navycer', (0.045, 0.09, 0.20), 0.3),
    green=mat('greenglass', (0.02, 0.17, 0.10), 0.25),
    leaf=noisy((0.035, 0.12, 0.03), (0.075, 0.21, 0.05), 14, 0.5),
    soil=noisy((0.03, 0.02, 0.013), (0.07, 0.05, 0.03), 60, 1),
    clay=noisy((0.46, 0.21, 0.12), (0.56, 0.28, 0.17), 20, 0.85),
    board=image_mat(HERE + '/tex/board.png', 0.85),
    radiator=mat('radiator', (0.78, 0.77, 0.74), 0.45),
    chalk=mat('chalk', (0.9, 0.9, 0.88), 1),
    felt=mat('felt', (0.10, 0.09, 0.085), 1),
)


def linen():
    m = bpy.data.materials.new('linen')
    m.use_nodes = True
    t = m.node_tree
    o = t.nodes['Material Output']
    t.nodes.remove(t.nodes['Principled BSDF'])
    d = N(t, 'ShaderNodeBsdfDiffuse')
    tr = N(t, 'ShaderNodeBsdfTranslucent')
    mx = N(t, 'ShaderNodeMixShader')
    mx.inputs[0].default_value = 0.42
    d.inputs['Color'].default_value = (0.74, 0.68, 0.57, 1)
    tr.inputs['Color'].default_value = (0.80, 0.70, 0.54, 1)
    t.links.new(d.outputs[0], mx.inputs[1])
    t.links.new(tr.outputs[0], mx.inputs[2])
    t.links.new(mx.outputs[0], o.inputs['Surface'])
    return m


M['linen'] = linen()


# ---------- mesh helpers ----------
def link(o, group):
    sc.collection.objects.link(o)
    G.setdefault(group, []).append(o)
    return o


def box(c, s, m, group, bev=0.004, rot=(0, 0, 0), seg=2):
    me = bpy.data.meshes.new('b')
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    if bev > 0:
        b = min(bev, min(s) * 0.45)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=seg, affect='EDGES', profile=0.5)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('b', me)
    o.location = c
    o.rotation_euler = rot
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = False
    return link(o, group)


def cyl(c, r, h, m, group, seg=32, r2=None, rot=(0, 0, 0), smooth=True, cap=True):
    me = bpy.data.meshes.new('c')
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('c', me)
    o.location = c
    o.rotation_euler = rot
    me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = len(p.vertices) < 8
    return link(o, group)


def lathe(c, prof, m, group, seg=48):
    vs = []
    fs = []
    n = len(prof)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for r, z in prof:
            vs.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(seg):
        for k in range(n - 1):
            a = i * n + k
            b = ((i + 1) % seg) * n + k
            fs.append((a, b, b + 1, a + 1))
    me = bpy.data.meshes.new('l')
    me.from_pydata(vs, [], fs)
    me.update()
    o = bpy.data.objects.new('l', me)
    o.location = c
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    return link(o, group)


def quad(vs, m, group, uv=((0, 0), (1, 0), (1, 1), (0, 1))):
    me = bpy.data.meshes.new('q')
    me.from_pydata(vs, [], [(0, 1, 2, 3)])
    ul = me.uv_layers.new(name='UVMap')
    for i, u in enumerate(uv):
        ul.data[i].uv = u
    o = bpy.data.objects.new('q', me)
    me.materials.append(m)
    return link(o, group)


def tube(pts, r, m, group, seg=12):
    cu = bpy.data.curves.new('t', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 4
    s = cu.splines.new('NURBS')
    s.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        s.points[i].co = (*p, 1)
    s.use_endpoint_u = True
    s.order_u = min(4, len(pts))
    cu.resolution_u = 10
    o = bpy.data.objects.new('t', cu)
    sc.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bpy.data.objects.remove(o)
    q = bpy.data.objects.new('t', me)
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    return link(q, group)


# ---------- shell ----------
# floor: individual oak planks along y, staggered
pw = 0.165
k = 0
for i in range(int(RX / pw) + 1):
    x0 = i * pw
    y0 = -random.uniform(0, 1.4)
    while y0 < RY:
        l = random.uniform(1.1, 2.0)
        a = max(0, y0)
        b = min(RY, y0 + l - 0.0015)
        if b - a > 0.02 and x0 < RX:
            w = min(pw - 0.0015, RX - x0)
            o = box((x0 + w / 2, (a + b) / 2, -0.01), (w, b - a, 0.02), M['oak'], 'floor', 0.0012, seg=1)
            o.rotation_euler = (0, 0, 0)
        y0 += l
WY0, WY1, WZ0, WZ1 = 1.35, 3.75, 0.86, 2.62  # window opening in the wall x=0
w = M['wall']


def wallbox(a, b, m=w, g='shell'):
    box([(p + q) / 2 for p, q in zip(a, b)], [abs(q - p) for p, q in zip(a, b)], m, g, 0)


T = 0.22
wallbox((-T, -T, 0), (0, WY0, RZ))
wallbox((-T, WY1, 0), (0, RY + T, RZ))
wallbox((-T, WY0, 0), (0, WY1, WZ0))
wallbox((-T, WY0, WZ1), (0, WY1, RZ))
wallbox((0, RY, 0), (RX, RY + T, RZ))
wallbox((RX, -T, 0), (RX + T, RY + T, RZ))
wallbox((0, -T, 0), (RX, 0, RZ))
wallbox((-T, -T, RZ), (RX + T, RY + T, RZ + 0.15), M['ceil'])
# skirting and crown
for a, b in [
    ((0, RY - 0.018, 0), (RX, RY, 0.13)),
    ((0, 0, 0), (0.018, WY0, 0.13)),
    ((0, WY1, 0), (0.018, RY, 0.13)),
    ((0, WY0, 0), (0.018, WY1, 0.13)),
    ((RX - 0.018, 0, 0), (RX, RY, 0.13)),
    ((0, 0, 0), (RX, 0.018, 0.13)),
]:
    box([(p + q) / 2 for p, q in zip(a, b)], [abs(q - p) for p, q in zip(a, b)], M['trim'], 'shell', 0.005)
for a, b in [
    ((0, RY - 0.07, RZ - 0.09), (RX, RY, RZ)),
    ((0, 0, RZ - 0.09), (0.07, RY, RZ)),
    ((RX - 0.07, 0, RZ - 0.09), (RX, RY, RZ)),
    ((0, 0, RZ - 0.09), (RX, 0.07, RZ)),
]:
    box([(p + q) / 2 for p, q in zip(a, b)], [abs(q - p) for p, q in zip(a, b)], M['trim'], 'shell', 0.02, seg=3)
# picture rail
box((RX / 2, RY - 0.012, 2.42), (RX, 0.024, 0.05), M['trim'], 'shell', 0.006)
# window: reveal, sill, frame, mullions
t = M['trim']
box((-0.11, (WY0 + WY1) / 2, WZ0 - 0.02), (0.40, WY1 - WY0 + 0.20, 0.045), t, 'shell', 0.008)
for y in (WY0 - 0.05, WY1 + 0.05):
    box((0.012, y, (WZ0 + WZ1) / 2 + 0.03), (0.03, 0.10, WZ1 - WZ0 + 0.16), t, 'shell', 0.006)
box((0.012, (WY0 + WY1) / 2, WZ1 + 0.06), (0.034, WY1 - WY0 + 0.24, 0.12), t, 'shell', 0.006)
fx = -0.13
for y in (WY0 + 0.03, WY1 - 0.03, (WY0 + WY1) / 2):
    box((fx, y, (WZ0 + WZ1) / 2), (0.049, 0.06, WZ1 - WZ0 - 0.10), t, 'shell', 0.005)
for z in (WZ0 + 0.03, WZ1 - 0.03):
    box((fx, (WY0 + WY1) / 2, z), (0.055, WY1 - WY0, 0.06), t, 'shell', 0.005)
for y in ((WY0 * 3 + WY1) / 4, (WY0 + WY1 * 3) / 4):
    box((fx, y, (WZ0 + WZ1) / 2), (0.035, 0.026, WZ1 - WZ0), t, 'shell', 0.004)
for z in (WZ0 + (WZ1 - WZ0) / 3, WZ0 + 2 * (WZ1 - WZ0) / 3):
    box((fx, (WY0 + WY1) / 2, z), (0.035, WY1 - WY0, 0.026), t, 'shell', 0.004)
# radiator
for i in range(20):
    box((0.085, 1.72 + i * 0.085, 0.44), (0.085, 0.066, 0.56), M['radiator'], 'furn', 0.022, seg=3)
box((0.085, 2.53, 0.13), (0.03, 1.72, 0.03), M['radiator'], 'furn', 0.01)


# curtains
def curtain(y0, y1, flip):
    nu, nv = 150, 40
    vs = []
    fs = []
    for j in range(nv + 1):
        z = 0.05 + (2.82 - 0.05) * j / nv
        g = 0.55 + 0.45 * (j / nv)
        for i in range(nu + 1):
            u = i / nu
            y = y0 + (y1 - y0) * u
            ph = u * math.pi * 2 * 7.5
            x = (
                0.14
                + 0.045 * math.sin(ph + 0.5 * math.sin(z * 1.7)) * (0.75 + 0.25 * math.sin(u * 9))
                + 0.012 * math.sin(ph * 2.3 + z * 2)
                + 0.02 * (1 - g)
            )
            vs.append((x, y + 0.012 * math.cos(ph), z))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            fs.append((a, a + 1, a + nu + 2, a + nu + 1))
    me = bpy.data.meshes.new('cur')
    me.from_pydata(vs, [], fs)
    me.update()
    o = bpy.data.objects.new('cur', me)
    me.materials.append(M['linen'])
    for p in me.polygons:
        p.use_smooth = True
    link(o, 'soft')


curtain(0.80, 1.42, 0)
curtain(3.70, 4.36, 1)
cyl((0.15, 2.56, 2.85), 0.014, 3.9, M['brass'], 'small', 20, rot=(math.pi / 2, 0, 0))
for y in (0.62, 4.50):
    lathe((0.15, y, 2.85), [(0, -0.03), (0.02, -0.026), (0.03, 0), (0.02, 0.026), (0, 0.03)], M['brass'], 'small', 20)

# ---------- chalkboard on the back wall ----------
bx0, bx1, bz0, bz1 = 1.20, 3.70, 1.10, 2.30
quad(
    [(bx0, RY - 0.030, bz0), (bx1, RY - 0.030, bz0), (bx1, RY - 0.030, bz1), (bx0, RY - 0.030, bz1)],
    M['board'],
    'board',
)
wx = M['walnut']
wz = M['walnutZ']
box(((bx0 + bx1) / 2, RY - 0.025, bz1 + 0.03), (bx1 - bx0 + 0.14, 0.05, 0.065), wx, 'furn', 0.008)
box(((bx0 + bx1) / 2, RY - 0.025, bz0 - 0.03), (bx1 - bx0 + 0.14, 0.05, 0.065), wx, 'furn', 0.008)
for x in (bx0 - 0.035, bx1 + 0.035):
    box((x, RY - 0.025, (bz0 + bz1) / 2), (0.065, 0.05, bz1 - bz0 + 0.01), wz, 'furn', 0.008)
box(((bx0 + bx1) / 2, RY - 0.075, bz0 - 0.055), (bx1 - bx0, 0.10, 0.018), wx, 'furn', 0.005)
for i, x in enumerate((1.55, 1.63, 2.72)):
    cyl((x, RY - 0.08, bz0 - 0.040), 0.006, 0.075, M['chalk'], 'small', 12, rot=(0, math.pi / 2, 0.25 * i))
box((3.2, RY - 0.08, bz0 - 0.030), (0.14, 0.05, 0.03), M['felt'], 'small', 0.006)

# ---------- bookshelf ----------
sx0, sx1, sy = 4.22, 5.86, RY - 0.33
sh = 2.32
box((sx0, sy + 0.155, sh / 2), (0.03, 0.33, sh), wz, 'furn', 0.003)
box((sx1, sy + 0.155, sh / 2), (0.03, 0.33, sh), wz, 'furn', 0.003)
box(((sx0 + sx1) / 2, RY - 0.012, sh / 2), (sx1 - sx0, 0.016, sh), wz, 'furn', 0)
lev = [0.09, 0.52, 0.92, 1.30, 1.66, 1.98, sh]
for z in lev:
    box(((sx0 + sx1) / 2, sy + 0.155, z), (sx1 - sx0, 0.33, 0.026), wx, 'furn', 0.003)
pal = [
    (0.17, 0.045, 0.035),
    (0.045, 0.075, 0.15),
    (0.05, 0.11, 0.075),
    (0.42, 0.33, 0.20),
    (0.25, 0.13, 0.06),
    (0.09, 0.09, 0.10),
    (0.50, 0.46, 0.38),
    (0.30, 0.08, 0.05),
    (0.06, 0.14, 0.19),
    (0.36, 0.22, 0.08),
    (0.62, 0.58, 0.49),
    (0.14, 0.05, 0.09),
]
bookm = [mat('bk%d' % i, c, 0.62) for i, c in enumerate(pal)]
gilt = mat('gilt', (0.70, 0.52, 0.24), 0.4, 1)


def book(x, z, th, h, d, m, lean=0, y=None):
    yb = (sy + 0.03) if y is None else y
    o = box((x + th / 2, yb + d / 2, z + h / 2), (th, d, h), m, 'books', 0, rot=(0, lean, 0))
    p = box(
        (x + th / 2, yb + d / 2 + 0.004, z + h / 2 + 0.0005),
        (th - 0.006, d - 0.004, h - 0.0055),
        M['page'],
        'books',
        0,
        rot=(0, lean, 0),
    )
    p.location.z += 0.0035
    if random.random() < 0.55:
        for q in random.sample([0.16, 0.24, 0.72, 0.80, 0.88], 2):
            box((x + th / 2, yb - 0.0002, z + h * q), (th * 0.94, 0.0016, 0.004), gilt, 'books', 0, rot=(0, lean, 0))


for k in range(len(lev) - 1):
    z = lev[k] + 0.013
    room = lev[k + 1] - lev[k] - 0.03
    x = sx0 + 0.022
    while x < sx1 - 0.06:
        r = random.random()
        if r < 0.045 and k in (1, 2, 3, 4):
            x += random.uniform(0.07, 0.16)
            continue
        run = random.randint(1, 7) if random.random() < 0.4 else 1
        m = random.choice(bookm)
        th = random.uniform(0.018, 0.052)
        h = min(room - 0.015, random.uniform(0.70, 0.97) * min(room, 0.32))
        d = random.uniform(0.17, 0.245)
        for _ in range(run):
            if x + th > sx1 - 0.02:
                break
            book(x, z, th, h * (1 if run > 1 else random.uniform(0.96, 1)), d, m)
            x += th + 0.0012
# a few volumes lying flat
for k, x in ((3, 5.35), (5, 4.50)):
    pass

# ---------- desk ----------
DX, DY, DZ = 2.62, 3.62, 0.755
dw, dd = 1.62, 0.78
box((DX, DY, DZ - 0.018), (dw, dd, 0.036), wx, 'furn', 0.007, seg=3)
box((DX, DY, DZ - 0.018), (dw - 0.24, dd - 0.24, 0.0372), M['leather'], 'furn', 0.002)
box((DX, DY - dd / 2 + 0.05, DZ - 0.095), (dw - 0.10, 0.022, 0.115), wx, 'furn', 0.003)
box((DX, DY + dd / 2 - 0.05, DZ - 0.095), (dw - 0.10, 0.022, 0.115), wx, 'furn', 0.003)
for s in (-1, 1):
    box((DX + s * (dw / 2 - 0.06), DY, DZ - 0.095), (0.022, dd - 0.10, 0.115), M['walnutY'], 'furn', 0.003)
for sx in (-1, 1):
    for syy in (-1, 1):
        o = cyl(
            (DX + sx * (dw / 2 - 0.065), DY + syy * (dd / 2 - 0.065), (DZ - 0.036) / 2),
            0.020,
            DZ - 0.036,
            wz,
            'furn',
            4,
            r2=0.036,
            rot=(0, 0, math.pi / 4),
            smooth=False,
        )
for i in (-1, 0, 1):
    box((DX + i * 0.47, DY - dd / 2 + 0.036, DZ - 0.095), (0.44, 0.012, 0.092), wx, 'furn', 0.004)
    lathe(
        (DX + i * 0.47, DY - dd / 2 + 0.012, DZ - 0.095),
        [(0, -0.012), (0.011, -0.010), (0.013, 0), (0.011, 0.010), (0, 0.012)],
        M['brass'],
        'small',
        18,
    )


# open book on the desk
def openbook(cx, cy, z, ang):
    n = 26
    W, Dp = 0.165, 0.235
    for s in (-1, 1):
        vs = []
        fs = []
        for i in range(n + 1):
            u = i / n
            X = s * u * W
            Z = 0.004 + 0.026 * math.sin(min(1, u * 1.25) * math.pi * 0.62) * (1 - 0.55 * u) + 0.012 * (1 - u) * u
            for v in (0, 1):
                vs.append((X, (v - 0.5) * Dp, Z))
            for v in (0, 1):
                vs.append((X, (v - 0.5) * Dp, 0))
        for i in range(n):
            a = i * 4
            b = a + 4
            fs += [(a, b, b + 1, a + 1), (a + 2, b + 2, b, a), (a + 1, b + 1, b + 3, a + 3)]
        a = n * 4
        fs.append((a, a + 2, a + 3, a + 1))
        me = bpy.data.meshes.new('ob')
        me.from_pydata(vs, [], fs)
        me.update()
        o = bpy.data.objects.new('ob', me)
        o.location = (cx, cy, z + 0.006)
        o.rotation_euler = (0, 0, ang)
        me.materials.append(PAGE)
        link(o, 'books')
        ul = me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            for li in p.loop_indices:
                v = me.vertices[me.loops[li].vertex_index].co
                ul.data[li].uv = ((v.x / W + 1) / 2, v.y / Dp + 0.5)
    box((cx, cy, z + 0.0035), (2 * W + 0.014, Dp + 0.012, 0.006), bookm[1], 'books', 0.002, rot=(0, 0, ang))


# printed page texture
from PIL import Image as PI, ImageDraw as PD, ImageFont as PF

pg = PI.new('RGB', (1400, 1000), (226, 218, 198))
dr = PD.Draw(pg)
ft = (
    PF.truetype('/usr/share/texmf/fonts/opentype/public/lm/lmroman10-regular.otf', 17)
    if os.path.exists('/usr/share/texmf/fonts/opentype/public/lm/lmroman10-regular.otf')
    else None
)
for side in (0, 1):
    for r in range(40):
        y = 70 + r * 21.5
        if (r in (9, 10, 11) and side == 0) or (r in (4, 5, 18, 19, 20, 21, 22, 23, 24, 25, 26) and side == 1):
            continue
        x = 90 + side * 690 + (26 if r % 9 == 0 else 0)
        xe = 620 + side * 690 - (random.randint(60, 300) if r % 9 == 8 else 0)
        while x < xe:
            l = random.randint(16, 62)
            dr.rectangle([x, y, min(xe, x + l), y + 7], fill=(92, 86, 76))
            x += l + 8
xs = np.linspace(0, 3.2, 120)
fy = xs**2 * np.exp(-(xs**2))
fy /= fy.max()
dr.line([(840 + q * 150, 650 - v * 150) for q, v in zip(xs, fy)], fill=(60, 56, 50), width=4)
dr.line([(840, 480), (840, 652), (1330, 652)], fill=(60, 56, 50), width=3)
pg.save(HERE + '/tex/page.png')
PAGE = image_mat(HERE + '/tex/page.png', 0.9)
openbook(DX + 0.16, DY - 0.06, DZ, 0.14)
# stack of books, papers, mug, pen
zz = DZ
for i, (w1, d1, h1, a) in enumerate(
    [(0.27, 0.20, 0.042, 0.1), (0.25, 0.185, 0.03, -0.12), (0.23, 0.165, 0.036, 0.22)]
):
    box((DX - 0.60, DY + 0.17, zz + h1 / 2), (w1, d1, h1), bookm[[0, 8, 3][i]], 'books', 0.003, rot=(0, 0, a))
    box(
        (DX - 0.60, DY + 0.17, zz + h1 / 2),
        (w1 - 0.004, d1 + 0.001, h1 - 0.008),
        M['page'],
        'books',
        0,
        rot=(0, 0, a),
    )
    zz += h1
for i in range(5):
    box(
        (DX - 0.50 + 0.008 * i, DY - 0.15 + 0.006 * i, DZ + 0.0012 * (i + 1)),
        (0.21, 0.297, 0.0009),
        M['paper'],
        'small',
        0,
        rot=(0, 0, -0.18 + 0.05 * i),
    )
cyl((DX - 0.47, DY - 0.12, DZ + 0.0125), 0.0042, 0.15, M['navy'], 'small', 14, rot=(math.pi / 2, 0, 0.7))
lathe(
    (DX + 0.50, DY - 0.20, DZ),
    [
        (0, 0.004),
        (0.034, 0.004),
        (0.040, 0.0),
        (0.041, 0.01),
        (0.042, 0.09),
        (0.039, 0.092),
        (0.037, 0.088),
        (0.036, 0.014),
        (0, 0.012),
    ],
    M['ceramic'],
    'small',
    40,
)
tube(
    [
        (DX + 0.54, DY - 0.20, DZ + 0.075),
        (DX + 0.575, DY - 0.20, DZ + 0.077),
        (DX + 0.585, DY - 0.20, DZ + 0.045),
        (DX + 0.565, DY - 0.20, DZ + 0.02),
        (DX + 0.538, DY - 0.20, DZ + 0.022),
    ],
    0.0052,
    M['ceramic'],
    'small',
)
cyl((DX + 0.50, DY - 0.20, DZ + 0.078), 0.0365, 0.002, mat('coffee', (0.045, 0.018, 0.008), 0.1), 'small', 40)
# desk lamp: brass stem, green shade
lx, ly = DX + 0.62, DY + 0.20
lathe(
    (lx, ly, DZ),
    [
        (0, 0),
        (0.085, 0),
        (0.088, 0.010),
        (0.070, 0.020),
        (0.020, 0.030),
        (0.011, 0.045),
        (0.010, 0.30),
        (0.014, 0.31),
        (0.010, 0.32),
        (0, 0.33),
    ],
    M['brass'],
    'small',
    44,
)
vs = []


def shade(cx, cy, cz):
    n = 36
    L = 0.27
    vs = []
    fs = []
    for j in range(13):
        a = math.pi * (j / 12)
        for i in range(n + 1):
            u = (i / n - 0.5) * L
            r = 0.072 * (1 - 0.12 * (2 * u / L) ** 6)
            vs.append((cx + u, cy - r * math.cos(a), cz + 0.75 * r * math.sin(a)))
    for j in range(12):
        for i in range(n):
            a = j * (n + 1) + i
            fs.append((a, a + 1, a + n + 2, a + n + 1))
    me = bpy.data.meshes.new('sh')
    me.from_pydata(vs, [], fs)
    me.update()
    o = bpy.data.objects.new('sh', me)
    me.materials.append(M['green'])
    for p in me.polygons:
        p.use_smooth = True
    so = o.modifiers.new('s', 'SOLIDIFY')
    so.thickness = 0.003
    link(o, 'small')


shade(lx, ly, DZ + 0.325)
# radiometer stand (the glass bulb and vanes are drawn live in the browser)
RAD = (DX - 0.20, DY - 0.15, DZ)
lathe(
    RAD,
    [
        (0, 0),
        (0.034, 0),
        (0.036, 0.005),
        (0.030, 0.010),
        (0.010, 0.016),
        (0.006, 0.030),
        (0.0055, 0.052),
        (0.009, 0.058),
        (0, 0.060),
    ],
    mat('blackwood', (0.03, 0.02, 0.015), 0.35),
    'small',
    40,
)

# ---------- chair behind the desk ----------
cx, cy = DX + 0.02, DY + 0.66
box((cx, cy, 0.455), (0.46, 0.44, 0.05), M['leather'], 'furn', 0.018, seg=3)
box((cx, cy, 0.415), (0.48, 0.46, 0.035), wx, 'furn', 0.006)
for sx in (-1, 1):
    for q in (-1, 1):
        cyl((cx + sx * 0.205, cy + q * 0.195, 0.20), 0.017, 0.42, wz, 'furn', 14, r2=0.021)
    cyl((cx + sx * 0.205, cy + 0.215, 0.70), 0.018, 0.56, wz, 'furn', 14, rot=(-0.13, 0, 0))
box((cx, cy + 0.250, 0.86), (0.40, 0.035, 0.20), M['leather'], 'furn', 0.014, rot=(-0.13, 0, 0), seg=3)
box((cx, cy + 0.262, 0.985), (0.46, 0.032, 0.055), wx, 'furn', 0.012, rot=(-0.13, 0, 0), seg=3)

# ---------- armchair, lamp, plant, rug ----------
ax, ay, ar = 4.86, 3.52, math.radians(128)


def abox(c, s, m, bev, seg=4):
    v = Matrix.Rotation(ar, 3, 'Z') @ Vector(c)
    return box((ax + v.x, ay + v.y, v.z), s, m, 'soft', bev, rot=(0, 0, ar), seg=seg)


UP = noisy((0.12, 0.17, 0.20), (0.17, 0.225, 0.255), 55, 0.95, 0.25)
abox((0, 0, 0.30), (0.66, 0.66, 0.20), UP, 0.05)
abox((0, -0.02, 0.445), (0.56, 0.62, 0.15), UP, 0.06)
o = abox((0, 0.335, 0.62), (0.66, 0.16, 0.72), UP, 0.07)
o.rotation_euler = (0, 0, ar)
for s in (-1, 1):
    abox((s * 0.375, -0.01, 0.43), (0.14, 0.70, 0.46), UP, 0.06)
for sx in (-1, 1):
    for q in (-1, 1):
        v = Matrix.Rotation(ar, 3, 'Z') @ Vector((sx * 0.31, q * 0.28, 0.10))
        cyl((ax + v.x, ay + v.y, 0.10), 0.014, 0.20, wz, 'furn', 12, r2=0.024)
lathe(
    (5.55, 4.15, 0),
    [
        (0, 0),
        (0.14, 0),
        (0.145, 0.012),
        (0.12, 0.022),
        (0.018, 0.032),
        (0.011, 0.05),
        (0.011, 1.50),
        (0.018, 1.52),
        (0, 1.53),
    ],
    M['brass'],
    'small',
    44,
)
lathe(
    (5.55, 4.15, 1.44),
    [(0.215, 0), (0.217, 0.004), (0.150, 0.262), (0.147, 0.262), (0.212, 0.002)],
    mat('lampshade', (0.78, 0.70, 0.56), 0.9),
    'small',
    56,
)
# plant in the corner by the window
px, py = 0.62, 4.52
lathe(
    (px, py, 0),
    [
        (0, 0.0),
        (0.13, 0),
        (0.14, 0.01),
        (0.175, 0.30),
        (0.185, 0.33),
        (0.178, 0.335),
        (0.165, 0.31),
        (0.13, 0.29),
        (0, 0.285),
    ],
    M['clay'],
    'soft',
    44,
)
cyl((px, py, 0.288), 0.158, 0.004, M['soil'], 'soft', 40)


def leaf(base, yaw, pitch, L, W):
    n = 12
    vs = []
    fs = []
    for i in range(n + 1):
        u = i / n
        wd = W * math.sin(math.pi * min(1, u * 1.02)) ** 0.75 * (1 - 0.35 * u)
        z = L * (math.sin(pitch) * u - 0.55 * u * u)
        r = L * math.cos(pitch) * u
        for s in (-1, -0.5, 0, 0.5, 1):
            vs.append((r, s * wd, z + 0.18 * wd * abs(s)))
    for i in range(n):
        for k in range(4):
            a = i * 5 + k
            fs.append((a, a + 1, a + 6, a + 5))
    me = bpy.data.meshes.new('lf')
    me.from_pydata(vs, [], fs)
    me.update()
    o = bpy.data.objects.new('lf', me)
    o.location = base
    o.rotation_euler = (0, 0, yaw)
    me.materials.append(M['leaf'])
    for p in me.polygons:
        p.use_smooth = True
    link(o, 'soft')


for i in range(30):
    yaw = i * 2.399 + random.uniform(-0.2, 0.2)
    h = random.uniform(0.45, 1.35)
    lean = random.uniform(0.05, 0.26)
    bx = (px + lean * math.cos(yaw) * h, py + lean * math.sin(yaw) * h * 0.8, 0.28 + h)
    if bx[1] > RY - 0.1 or bx[0] < 0.1:
        continue
    tube(
        [
            (px + 0.03 * math.cos(yaw), py + 0.03 * math.sin(yaw), 0.28),
            (px + 0.5 * lean * math.cos(yaw) * h, py + 0.5 * lean * math.sin(yaw) * h, 0.28 + 0.6 * h),
            bx,
        ],
        0.0042,
        M['leaf'],
        'soft',
    )
    leaf(bx, yaw, random.uniform(0.1, 0.7), random.uniform(0.24, 0.38), random.uniform(0.06, 0.10))


# rug
def rugmat():
    S = 1024
    a = np.zeros((S, int(S * 1.45), 3), np.float32)
    H, W = a.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    e = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy)).astype(float)
    c0 = np.array([0.40, 0.095, 0.06])
    c1 = np.array([0.075, 0.11, 0.20])
    c2 = np.array([0.62, 0.52, 0.36])
    a[:] = c0
    u = (xx % 128 - 64) / 64.0
    v = (yy % 128 - 64) / 64.0
    di = np.abs(u) + np.abs(v)
    a[(di < 0.62) & (e > 170)] = c1
    a[(di < 0.36) & (e > 170)] = c2
    a[(np.abs(di - 0.86) < 0.05) & (e > 170)] = c2 * 0.8
    a[e < 170] = c1
    t2 = ((xx + yy) % 56 < 28) & (e < 150) & (e > 104)
    a[t2] = c2
    a[(e < 92) & (e > 78)] = c2
    a[(e < 40)] = c0 * 0.8
    a[(np.abs(e - 160) < 6)] = c2
    a *= 0.80 + 0.4 * np.random.rand(H, W, 1)
    im = PI.fromarray((np.clip(a, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
    im.save(HERE + '/tex/rug.png')
    return image_mat(HERE + '/tex/rug.png', 1)


RUG = rugmat()
rx, ry = 2.75, 2.35
o = box((rx, ry, 0.006), (3.1, 2.1, 0.012), RUG, 'soft', 0)
me = o.data
ul = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
for p in me.polygons:
    for li in p.loop_indices:
        v = me.vertices[me.loops[li].vertex_index].co
        ul.data[li].uv = (v.x / 3.1 + 0.5, v.y / 2.1 + 0.5)
# framed plates on the wall left of the shelf
# ---------- lighting ----------
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy = 11.0
sun.angle = math.radians(0.6)
sun.color = (1.0, 0.86, 0.68)
so = bpy.data.objects.new('sun', sun)
sc.collection.objects.link(so)
SUND = Vector((0.80, 0.25, -0.55)).normalized()
so.rotation_euler = SUND.to_track_quat('-Z', 'Y').to_euler()
W = bpy.data.worlds.new('w')
sc.world = W
W.use_nodes = True
bg = W.node_tree.nodes['Background']
bg.inputs[0].default_value = (0.50, 0.68, 1.0, 1)
bg.inputs[1].default_value = 3.6
# light portal so that the sky is sampled through the window
al = bpy.data.lights.new('portal', 'AREA')
al.shape = 'RECTANGLE'
al.size = WY1 - WY0
al.size_y = WZ1 - WZ0
al.cycles.is_portal = True
ao = bpy.data.objects.new('portal', al)
ao.location = (-0.23, (WY0 + WY1) / 2, (WZ0 + WZ1) / 2)
ao.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
sc.collection.objects.link(ao)
bpy.ops.mesh.primitive_plane_add(size=1, location=(-7.5, 2.55, 1.9), rotation=(math.pi / 2, 0, math.pi / 2))
bd = bpy.context.object
bd.scale = (15, 9, 1)
bd.name = 'backdrop'
bm_ = bpy.data.materials.new('bd')
bm_.use_nodes = True
t_ = bm_.node_tree
t_.nodes.remove(t_.nodes['Principled BSDF'])
e_ = N(t_, 'ShaderNodeEmission')
i_ = N(t_, 'ShaderNodeTexImage')
i_.image = bpy.data.images.load(HERE + '/tex/backdrop.png')
t_.links.new(i_.outputs['Color'], e_.inputs['Color'])
e_.inputs['Strength'].default_value = 3.4
t_.links.new(e_.outputs[0], t_.nodes['Material Output'].inputs['Surface'])
bd.data.materials.append(bm_)
bd.visible_shadow = False
bd.visible_diffuse = False
bd.visible_transmission = True
bd.visible_volume_scatter = False
CAM = ((5.30, 0.62, 1.58), (1.95, 3.20, 1.14))
cam = bpy.data.cameras.new('c')
cam.lens_unit = 'FOV'
cam.angle = math.radians(66)
co = bpy.data.objects.new('c', cam)
co.location = CAM[0]
co.rotation_euler = (Vector(CAM[1]) - Vector(CAM[0])).to_track_quat('-Z', 'Y').to_euler()
sc.collection.objects.link(co)
sc.camera = co
sc.render.engine = 'CYCLES'
cy = sc.cycles
cy.device = 'CPU'
cy.max_bounces = 8
cy.diffuse_bounces = 6
cy.glossy_bounces = 3
cy.transmission_bounces = 4
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.sample_clamp_indirect = 6


def count():
    return {k: sum(len(o.data.polygons) for o in v) for k, v in G.items()}


if __name__ == '__main__' or os.environ.get('TESTRENDER'):
    print(count())
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    cy.samples = int(os.environ.get('SPP', '48'))
    cy.use_denoising = True
    try:
        cy.denoiser = 'OPENIMAGEDENOISE'
    except Exception as e:
        print('denoiser', e)
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = float(os.environ.get('EXP', '0'))
    sc.render.filepath = HERE + '/test.png'
    import time

    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print('render s', time.time() - t0)
