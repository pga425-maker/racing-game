# 시험차 모양 만들기 (Blender 5.3). 가상의 스포츠카라 실제 차와 상관없다.
# Blender에서: 빈 파일을 art/test-car.blend로 저장한 뒤 이 파일을 실행
# 좌표: x = 왼쪽, f = 앞, z = 위(땅이 0). Blender 안에서는 y = -f
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

SCENE = "TestCar"
WHEEL_R, WHEEL_W, TRACK, FRONT, REAR = 0.34, 0.28, 0.81, 1.32, -1.28  # src/config/cars.js와 같게
P = lambda x, f, z: Vector((x, -f, z))

HERE = os.path.dirname(bpy.data.filepath)  # art 폴더에 저장한 .blend에서 실행한다
scene = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
bpy.context.window.scene = scene
for o in list(scene.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for m in [m for m in bpy.data.meshes if m.users == 0]:
    bpy.data.meshes.remove(m)

# ---------- 재질 ----------
def material(name, color, metal=0.0, rough=0.5, coat=0.0, emit=None, power=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.04
    b.inputs["Emission Color"].default_value = (*(emit or (0, 0, 0)), 1)
    b.inputs["Emission Strength"].default_value = power
    m.diffuse_color = (*color, 1)
    return m

M = {
    "paint": material("paint", (0.55, 0.012, 0.008), 0.25, 0.32, 1.0),
    "glass": material("glass", (0.006, 0.008, 0.01), 0.0, 0.05, 1.0),
    "black": material("black", (0.012, 0.012, 0.013), 0.0, 0.55),
    "gloss": material("gloss", (0.008, 0.008, 0.009), 0.0, 0.16, 0.6),
    "seam": material("seam", (0.004, 0.004, 0.004), 0.0, 0.9),
    "head": material("head", (0.9, 0.95, 1.0), 0.0, 0.2, 0.0, (0.85, 0.93, 1.0), 3.0),
    "tail": material("tail", (0.25, 0.004, 0.004), 0.0, 0.25, 0.0, (1.0, 0.02, 0.01), 1.5),
    "metal": material("metal", (0.55, 0.56, 0.58), 1.0, 0.25),
    "alloy": material("alloy", (0.1, 0.105, 0.115), 0.9, 0.3),
    "disc": material("disc", (0.35, 0.36, 0.38), 0.9, 0.42),
    "tire": material("tire", (0.012, 0.012, 0.013), 0.0, 0.88),
    "caliper": material("caliper", (0.75, 0.42, 0.02), 0.1, 0.4),
}

def new_object(name, verts, faces, mats=("paint",), face_mats=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for k in mats:
        me.materials.append(M[k])
    if face_mats:
        for p, i in zip(me.polygons, face_mats):
            p.material_index = i
    me.update()
    if smooth:
        me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o

def apply_all(o):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    old = o.data
    o.data = me
    bpy.data.meshes.remove(old)

def mirror_subsurf(o, level):
    m = o.modifiers.new("mirror", "MIRROR")
    m.use_clip = True
    m.merge_threshold = 0.0005
    s = o.modifiers.new("sub", "SUBSURF")
    s.levels = s.render_levels = level
    apply_all(o)

def fix_normals(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()

# ---------- 차체 ----------
# f, 앞뒤 휨, 바닥z, 문턱(x,z), 허리(x,z), 어깨(x,z), 펜더 꼭대기(x,z), 안쪽 골(x,z), 가운데z
BODY = [
    (2.200, -0.36, .235, .50, .255, .56, .33, .58, .43, .54, .500, .38, .530, .545),
    (2.090, -0.32, .170, .74, .190, .80, .32, .82, .45, .77, .575, .54, .595, .612),
    (1.820, -0.12, .130, .87, .165, .905, .32, .92, .52, .86, .725, .60, .668, .690),
    (1.320, 0.00, .120, .905, .170, .935, .36, .958, .60, .880, .868, .63, .735, .748),
    (0.900, 0.00, .120, .885, .170, .895, .35, .925, .62, .860, .812, .65, .757, .785),
    (0.450, 0.00, .120, .870, .170, .840, .34, .890, .63, .845, .758, .69, .758, .795),
    (0.000, 0.00, .120, .870, .170, .822, .36, .888, .64, .845, .745, .70, .760, .790),
    (-0.450, 0.00, .120, .885, .170, .840, .40, .910, .67, .865, .775, .70, .785, .800),
    (-0.880, 0.00, .120, .910, .170, .895, .42, .948, .69, .890, .825, .68, .825, .830),
    (-1.280, 0.00, .130, .920, .185, .935, .42, .965, .68, .890, .868, .66, .855, .865),
    (-1.700, 0.00, .180, .885, .235, .920, .43, .945, .67, .860, .872, .64, .872, .885),
    (-2.020, 0.07, .260, .810, .310, .865, .45, .890, .65, .815, .866, .60, .898, .915),
    (-2.165, 0.15, .330, .740, .370, .795, .47, .820, .63, .765, .866, .58, .918, .940),
    (-2.200, 0.16, .370, .690, .405, .740, .48, .765, .62, .725, .840, .56, .890, .910),
]

def body_cage():
    verts, faces = [], []
    n = 10
    for f, bend, zf, xr, zr, xw, zw, xm, zm, xc, zc, xv, zv, zd in BODY:
        prof = [(0, zf), (xr * .55, zf), (xr, zr), ((xr + xw) / 2 + .004, zr + (zw - zr) * .35), (xw, zw), (xm, zm), (xc, zc), (xv, zv), (xv * .5, zv + (zd - zv) * .72), (0, zd)]
        for x, z in prof:
            verts.append(P(x, f + bend * (x / .9) ** 2.2, z))
    for i in range(len(BODY) - 1):
        for j in range(n - 1):
            a = i * n + j
            faces.append((a, a + 1, a + n + 1, a + n))
    for i, s in ((0, 1), (len(BODY) - 1, -1)):
        o = i * n
        for q in ((0, 1, 8, 9), (1, 2, 7, 8), (2, 3, 6, 7), (3, 4, 5, 6)):
            faces.append(tuple(o + k for k in (q if s < 0 else q[::-1])))
    return verts, faces

body = new_object("body", *body_cage(), mats=("paint", "black"))
mirror_subsurf(body, 2)
fix_normals(body)
skin = body.copy()  # 자르기 전 매끈한 겉면. 결을 옮기고 부품을 붙일 때 쓴다
skin.data = body.data.copy()
skin.name = "skin"
scene.collection.objects.link(skin)

def bvh_of(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    t = BVHTree.FromBMesh(bm)
    bm.free()
    return t
skin_tree = bvh_of(skin)

def cut(target, cutter):
    b = target.modifiers.new("cut", "BOOLEAN")
    b.operation = "DIFFERENCE"
    b.solver = "EXACT"
    b.material_mode = "TRANSFER"
    b.object = cutter
    apply_all(target)
    bpy.data.objects.remove(cutter, do_unlink=True)

def cylinder_x(x0, x1, f, z, r, seg=64):
    v, faces = [], []
    for x in (x0, x1):
        for i in range(seg):
            a = i / seg * math.tau
            v.append(P(x, f + math.cos(a) * r, z + math.sin(a) * r))
    faces.append(tuple(range(seg)))
    faces.append(tuple(range(2 * seg - 1, seg - 1, -1)))
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((i, seg + i, seg + j, j))
    o = new_object("cutter", v, faces, mats=("black",))
    fix_normals(o)
    return o

def prism(poly, axis, a0, a1):
    """poly를 axis('x' 'f' 'z') 방향으로 밀어 만든 덩어리. poly 좌표는 나머지 두 축 순서대로"""
    def pt(u, v, a):
        return P(a, u, v) if axis == "x" else P(u, a, v) if axis == "f" else P(u, v, a)
    n = len(poly)
    v = [pt(*p, a0) for p in poly] + [pt(*p, a1) for p in poly]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    o = new_object("cutter", v, faces, mats=("black",))
    fix_normals(o)
    return o

for s in (1, -1):
    for f, r in ((FRONT, .388), (REAR, .388)):
        cut(body, cylinder_x(s * .52, s * 1.2, f, WHEEL_R + .008, r))
flip = lambda poly, s: [(x * s, z) for x, z in poly]
# 앞 흡입구: 가운데와 양옆
cut(body, prism([(-.36, .215), (.36, .215), (.42, .30), (.36, .352), (-.36, .352), (-.42, .30)], "f", 2.03, 2.5))
for s in (1, -1):
    cut(body, prism(flip([(.52, .225), (.70, .24), (.735, .39), (.66, .405), (.50, .315)], s), "f", 1.80, 2.5))
    # 뒷바퀴 앞 옆구리 흡입구
    cut(body, prism([(-.585, .625), (-.80, .70), (-.845, .62), (-.835, .45), (-.77, .37), (-.70, .40)], "x", s * .80, s * 1.2))
    # 앞바퀴 뒤 공기 구멍
    cut(body, prism([(.86, .34), (.86, .62), (.70, .665), (.80, .56), (.81, .40)], "x", s * .84, s * 1.2))
# 뒤 아래 디퓨저 자리
cut(body, prism([(-.70, .2), (.70, .2), (.62, .515), (-.62, .515)], "f", -2.6, -2.05))

t = body.modifiers.new("nrm", "DATA_TRANSFER")
t.object = skin
t.use_loop_data = True
t.data_types_loops = {"CUSTOM_NORMAL"}
t.loop_mapping = "POLYINTERP_NEAREST"
t.max_distance = 0.004  # 겉면만. 안쪽으로 파인 벽은 그대로
t.use_max_distance = True
apply_all(body)

# ---------- 지붕과 유리 ----------
# 가운데(f, z) / 모서리(x, f, z) / 창 아래(x, f, z)
CABIN = [
    ((1.02, .735), (.680, .70, .735), (.725, .70, .730)),
    ((.62, .945), (.640, .42, .915), (.765, .40, .765)),
    ((.20, 1.120), (.578, .07, 1.075), (.775, .06, .778)),
    ((.02, 1.158), (.560, -.09, 1.112), (.775, -.10, .784)),
    ((-.34, 1.172), (.548, -.38, 1.124), (.768, -.40, .800)),
    ((-.70, 1.145), (.530, -.70, 1.095), (.745, -.72, .822)),
    ((-1.18, 1.025), (.515, -1.10, .985), (.665, -1.12, .850)),
    ((-1.72, .872), (.490, -1.62, .860), (.560, -1.62, .855)),
]
def cabin_cage():
    v, faces, fm = [], [], []
    n = 8
    for (fc, zc), (xe, fe, ze), (xb, fb, zb) in CABIN:
        for k in (0, .5, .915, 1):
            v.append(P(xe * k, fc + (fe - fc) * k ** 2, zc + (ze - zc) * k ** 2.4))
        for k in (.09, .94, 1):
            v.append(P(xe + (xb - xe) * k + .016 * math.sin(k * math.pi), fe + (fb - fe) * k, ze + (zb - ze) * k))
        v.append(P(xb + .006, fb, zb - .11))
    for i in range(len(CABIN) - 1):
        for j in range(n - 1):
            a = i * n + j
            faces.append((a, a + n, a + n + 1, a + 1))
            if j <= 1:
                g = i <= 1 or i >= 5
            else:
                g = j == 4 and i <= 4
            fm.append(1 if g else 0)
    return v, faces, fm

v, fs, fm = cabin_cage()
cabin = new_object("cabin", v, fs, ("paint", "glass", "seam"), fm)
mirror_subsurf(cabin, 2)
fix_normals(cabin)
if sum(p.normal.z * p.area for p in cabin.data.polygons) < 0:
    cabin.data.flip_normals()
bm = bmesh.new()
bm.from_mesh(cabin.data)
r = bmesh.ops.inset_region(bm, faces=[f for f in bm.faces if f.material_index == 1], thickness=.011, depth=-.006, use_even_offset=True, use_boundary=False)
for f in r["faces"]:
    f.material_index = 2
bm.to_mesh(cabin.data)
bm.free()
cabin.data.shade_smooth()
cabin_tree = bvh_of(cabin)

# ---------- 겉면에 붙이는 얇은 부품 ----------
DIR = {"left": Vector((-1, 0, 0)), "front": Vector((0, 1, 0)), "top": Vector((0, 0, -1)), "back": Vector((0, -1, 0))}
def drop(u, v, view, tree):
    """view 쪽에서 본 (u, v)를 겉면에 떨어뜨린다"""
    o = {"left": P(3, u, v), "front": P(u, 4, v), "top": P(u, v, 3), "back": P(u, -4, v)}[view]
    hit, nrm, _, _ = tree.ray_cast(o, DIR[view])
    if hit is None:
        return None, None
    return hit, (nrm if nrm.dot(DIR[view]) < 0 else -nrm)

def dense(pts, step=.025, closed=False):
    out = []
    seq = pts + [pts[0]] if closed else pts
    for a, b in zip(seq, seq[1:]):
        k = max(1, int(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(k)]
    return out if closed else out + [seq[-1]]

def rounded(pts, it=3):
    """꺾인 선을 둥글게 (양 끝은 그대로)"""
    for _ in range(it):
        q = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            q += [(a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25), (a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75)]
        pts = q + [pts[-1]]
    return pts

def ribbon(name, pts, view, width, mat, tree=None, lift=.0012, both=True):
    tree = tree or skin_tree
    hits = [h for h in (drop(u, v, view, tree) for u, v in dense(pts)) if h[0]]
    vs, faces = [], []
    for i, (p, n) in enumerate(hits):
        d = (hits[min(i + 1, len(hits) - 1)][0] - hits[max(i - 1, 0)][0]).normalized()
        side = d.cross(n).normalized() * width / 2
        vs += [p + side + n * lift, p - side + n * lift]
        if i:
            faces.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
    return finish(name, vs, faces, mat, both)

def finish(name, vs, faces, mat, both):
    if both:
        k = len(vs)
        vs = vs + [Vector((-p.x, p.y, p.z)) for p in vs]
        faces = faces + [tuple(k + i for i in f[::-1]) for f in faces]
    o = new_object(name, vs, faces, (mat,))
    # 바깥을 보게
    for f in o.data.polygons:
        pass
    return o

def patch(name, top, bottom, view, mat, tree=None, lift=.002, rows=4, both=True):
    """위쪽 선과 아래쪽 선 사이를 채운 얇은 판. 두 선은 점 개수가 같아야 한다"""
    tree = tree or skin_tree
    def even(pts, n=28):
        d = [0]
        for a, b in zip(pts, pts[1:]):
            d.append(d[-1] + math.dist(a, b))
        out = []
        for i in range(n + 1):
            s = d[-1] * i / n
            k = max(1, next((j for j, x in enumerate(d) if x >= s - 1e-9), len(d) - 1))
            t = (s - d[k - 1]) / max(1e-9, d[k] - d[k - 1])
            out.append((pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t))
        return out
    a, b = even(top), even(bottom)
    vs, faces, n = [], [], len(a)
    for r in range(rows + 1):
        for i in range(n):
            u = a[i][0] + (b[i][0] - a[i][0]) * r / rows
            w = a[i][1] + (b[i][1] - a[i][1]) * r / rows
            p, nn = drop(u, w, view, tree)
            if p is None:
                raise ValueError(f"{name}: {view} ({u:.2f}, {w:.2f}) 빗나감")
            vs.append(p + nn * lift)
    for r in range(rows):
        for i in range(n - 1):
            q = r * n + i
            faces.append((q, q + 1, q + n + 1, q + n))
    # 바깥을 보게 뒤집기
    f = faces[len(faces) // 2]
    nrm = (vs[f[1]] - vs[f[0]]).cross(vs[f[2]] - vs[f[0]])
    if nrm.dot(DIR[view]) > 0:
        faces = [q[::-1] for q in faces]
    return finish(name, vs, faces, mat, both)

exec(compile(open(os.path.join(HERE, "test-car-parts.py"), encoding="utf8").read(), "parts", "exec"))
