# Bakes path-traced light into textures: visible faces only, one atlas per group.
import os, sys, time, math

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scene as S
import bpy, bmesh, numpy as np, random
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sc = bpy.context.scene
G = S.G
M = S.M
OUT = HERE + '/bake'
os.makedirs(OUT, exist_ok=True)
only = os.environ.get('ONLY', '').split(',') if os.environ.get('ONLY') else None
LRES = int(os.environ.get('LRES', '1024'))
ARES = int(os.environ.get('ARES', '2048'))
SPP = int(os.environ.get('SPP', '128'))
random.seed(3)
# regroup: metals are drawn with live reflections, the rug gets its own atlas
groups = {k: [] for k in ('floor', 'rug', 'shell', 'furn', 'soft', 'books', 'small', 'board', 'metal')}
for k, v in G.items():
    for o in v:
        m = o.data.materials[0].name if o.data.materials else ''
        g = k
        if m.startswith('brass') or m.startswith('gilt'):
            g = 'metal'
        elif o.data.materials and o.data.materials[0] == S.RUG:
            g = 'rug'
        groups[g].append(o)
bpy.ops.object.select_all(action='DESELECT')


def join(objs, name):
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.modifiers:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear()
            o.data = me
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=False)
    return o


# world-space BVH of everything, for visibility
bpy.context.view_layer.update()
V = []
F = []
for k, v in groups.items():
    for o in v:
        b = len(V)
        mw = o.matrix_world
        V += [mw @ q.co for q in o.data.vertices]
        F += [[b + i for i in p.vertices] for p in o.data.polygons]
bvh = BVHTree.FromPolygons(V, F, epsilon=0)
print('faces', len(F))
eyes = [
    Vector((random.uniform(0.5, 5.6), random.uniform(0.35, 4.6), random.uniform(0.35, 2.6))) for _ in range(46)
] + [Vector(S.CAM[0]), Vector(S.CAM[1])]


def visible(p, n):
    q = p + n * 2e-4
    for e in eyes:
        d = e - q
        l = d.length
        d /= l
        if d.dot(n) <= 0.01:
            continue
        h = bvh.ray_cast(q, d, l)
        if h[0] is None:
            return True
    return False


def cull(o, two=False):
    me = o.data
    mw = o.matrix_world
    R = mw.to_3x3()
    bm = bmesh.new()
    bm.from_mesh(me)
    dead = []
    for f in bm.faces:
        n = (R @ f.normal).normalized()
        pts = [mw @ f.calc_center_median()]
        vs = [mw @ v.co for v in f.verts]
        if f.calc_area() > 4e-4:
            pts += [pts[0].lerp(v, 0.88) for v in vs] + [pts[0].lerp(v, 0.45) for v in vs]
        ok = any(visible(p, n) or (two and visible(p, -n)) for p in pts)
        if not ok:
            dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(me)
    bm.free()
    return len(dead)


obj = {}
for k, v in groups.items():
    if not v:
        continue
    t = time.time()
    o = join(v, k)
    n0 = len(o.data.polygons)
    d = cull(o, two=(k == 'soft'))
    obj[k] = o
    print(k, n0, '->', len(o.data.polygons), '%.1fs' % (time.time() - t), flush=True)


# lightmap coordinates
def unwrap(k, o):
    me = o.data
    lm = me.uv_layers.get('LM') or me.uv_layers.new(name='LM')
    me.uv_layers.active = lm
    mw = o.matrix_world
    if k in ('floor', 'rug', 'board'):
        for p in me.polygons:
            for li in p.loop_indices:
                c = mw @ me.vertices[me.loops[li].vertex_index].co
                if k == 'floor':
                    u, v = c.x / S.RX, c.y / S.RY
                elif k == 'rug':
                    u, v = (c.x - S.rx) / 3.1 + 0.5, (c.y - S.ry) / 2.1 + 0.5
                else:
                    u, v = (c.x - S.bx0) / (S.bx1 - S.bx0), (c.z - S.bz0) / (S.bz1 - S.bz0)
                lm.data[li].uv = (min(max(u, 0.0008), 0.9992), min(max(v, 0.0008), 0.9992))
        return
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(60), island_margin=0.0012, area_weight=0, correct_aspect=True, scale_to_bounds=False
    )
    bpy.ops.uv.pack_islands(margin=0.0016, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')


for k, o in obj.items():
    if k != 'metal':
        unwrap(k, o)


def target(o, img):
    for m in o.data.materials:
        t = m.node_tree
        n = t.nodes.get('BAKE') or t.nodes.new('ShaderNodeTexImage')
        n.name = 'BAKE'
        n.image = img
        t.nodes.active = n
        for q in t.nodes:
            q.select = False
        n.select = True


def bake(o, name, res, spp, kind, flt):
    w = res if o.name != 'board' else res
    h = res if o.name != 'board' else res // 2
    img = bpy.data.images.new(name, w, h, float_buffer=True, alpha=True)
    img.colorspace_settings.name = 'Linear Rec.709'
    target(o, img)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o.data.uv_layers.active = o.data.uv_layers['LM']
    sc.cycles.samples = spp
    sc.cycles.use_denoising = False
    t = time.time()
    bpy.ops.object.bake(type=kind, pass_filter=flt, margin=6, margin_type='EXTEND', use_clear=True)
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)
    np.save(f'{OUT}/{name}.npy', a[..., :4].astype(np.float32))
    print('  ', name, w, h, '%.0fs' % (time.time() - t), flush=True)
    bpy.data.images.remove(img)


# export geometry as plain arrays (Y up, metres)
def export(k, o):
    me = o.data
    me.calc_loop_triangles()
    mw = o.matrix_world
    R = mw.to_3x3()
    lm = me.uv_layers.get('LM')
    idx = {}
    P = []
    Nn = []
    U = []
    I = []
    C = []
    for t in me.loop_triangles:
        for c, li in enumerate(t.loops):
            v = mw @ me.vertices[me.loops[li].vertex_index].co
            smooth = me.polygons[t.polygon_index].use_smooth
            n = (R @ (me.corner_normals[li].vector if smooth else me.polygons[t.polygon_index].normal)).normalized()
            u = lm.data[li].uv if lm else (0, 0)
            key = (
                round(v.x, 4),
                round(v.y, 4),
                round(v.z, 4),
                round(n.x, 2),
                round(n.y, 2),
                round(n.z, 2),
                round(u[0], 5),
                round(u[1], 5),
            )
            if key not in idx:
                idx[key] = len(P)
                P.append((v.x, v.z, -v.y))
                Nn.append((n.x, n.z, -n.y))
                U.append((u[0], u[1]))
            I.append(idx[key])
    np.savez(
        f'{OUT}/geo_{k}.npz',
        p=np.array(P, np.float32),
        n=np.array(Nn, np.float32),
        uv=np.array(U, np.float32),
        i=np.array(I, np.uint32),
    )
    print('geo', k, len(P), 'verts', len(I) // 3, 'tris', flush=True)


for k, o in obj.items():
    export(k, o)
bpy.ops.wm.save_as_mainfile(filepath=OUT + '/baked.blend')
for k, o in obj.items():
    if k == 'metal' or (only and k not in only):
        continue
    big = k in ('floor', 'shell', 'furn', 'soft')
    bake(o, k + '_alb', ARES if k != 'board' else 2048, 1, 'DIFFUSE', {'COLOR'})
    bake(
        o,
        k + '_lit',
        LRES * (2 if k == 'floor' else 1),
        SPP if k != 'floor' else max(32, SPP // 2),
        'COMBINED',
        {'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'},
    )
# reflection environment from the middle of the room, linear light
cam = bpy.data.cameras.new('pano')
cam.type = 'PANO'
try:
    cam.panorama_type = 'EQUIRECTANGULAR'
except Exception:
    cam.cycles.panorama_type = 'EQUIRECTANGULAR'
co = bpy.data.objects.new('pano', cam)
co.location = (3.0, 2.5, 1.4)
co.rotation_euler = (math.pi / 2, 0, 0)
sc.collection.objects.link(co)
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = 1024, 512
sc.cycles.samples = 96
sc.cycles.use_denoising = True
sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.render.image_settings.file_format = 'OPEN_EXR'
sc.render.image_settings.color_depth = '16'
sc.render.filepath = OUT + '/env.exr'
bpy.ops.render.render(write_still=True)
print('env done', flush=True)
