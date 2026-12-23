# 시험차 모양 만들기, 두 번째 디자인 (Blender 5.3). 가상의 스포츠카라 실제 차와 상관없다.
# Blender에서: 빈 파일을 art/test-car.blend로 저장한 뒤 이 파일을 실행
# 좌표: x = 왼쪽, f = 앞, z = 위(땅이 0). Blender 안에서는 y = -f
import bpy, bmesh, math, os
import numpy as np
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
def material(name, color, metal=0.0, rough=0.5, coat=0.0, emit=None, power=0.0, alpha=1.0):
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
    b.inputs["Alpha"].default_value = alpha
    m.surface_render_method = "BLENDED" if alpha < 1 else "DITHERED"
    m.diffuse_color = (*color, alpha)
    return m

M = {
    "paint": material("paint", (0.50, 0.006, 0.006), 0.35, 0.34, 1.0),
    "glass": material("glass", (0.010, 0.013, 0.016), 0.0, 0.04, 1.0, alpha=.80),
    "lens": material("lens", (0.35, 0.38, 0.42), 0.0, 0.03, 1.0, alpha=.16),
    "black": material("black", (0.010, 0.010, 0.011), 0.0, 0.6),
    "gloss": material("gloss", (0.012, 0.012, 0.014), 0.2, 0.2, 0.8),
    "seam": material("seam", (0.004, 0.004, 0.004), 0.0, 0.9),
    "head": material("head", (0.9, 0.95, 1.0), 0.0, 0.2, 0.0, (0.85, 0.93, 1.0), 4.0),
    "tail": material("tail", (0.25, 0.004, 0.004), 0.0, 0.25, 0.0, (1.0, 0.02, 0.01), 1.5),
    "metal": material("metal", (0.60, 0.61, 0.63), 1.0, 0.2),
    "alloy": material("alloy", (0.055, 0.058, 0.064), 0.9, 0.3, 0.4),
    "cutface": material("cutface", (0.62, 0.63, 0.65), 1.0, 0.26),
    "disc": material("disc", (0.34, 0.34, 0.35), 0.95, 0.38),
    "tire": material("tire", (0.014, 0.014, 0.015), 0.0, 0.86),
    "caliper": material("caliper", (0.80, 0.50, 0.02), 0.1, 0.35),
    "seat": material("seat", (0.030, 0.030, 0.033), 0.0, 0.8),
    "belt": material("belt", (0.45, 0.01, 0.01), 0.0, 0.7),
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

# ---------- 매끈한 겉면: 앞에서 뒤로 단면을 이어 만든다 ----------
def spline(ys, us, at):
    """점들을 지나는 매끈한 곡선(3차 스플라인). ys: [점, 값 여러 개]"""
    ys = np.asarray(ys, float); n = len(us); h = np.diff(us)
    A = np.eye(n); r = np.zeros_like(ys)
    for i in range(1, n - 1):
        A[i, i - 1], A[i, i], A[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        r[i] = 6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1])
    m = np.linalg.solve(A, r); out = []
    for u in at:
        i = min(n - 2, max(0, int(np.searchsorted(us, u, "right")) - 1)); a, b = us[i + 1] - u, u - us[i]
        out.append((m[i] * a ** 3 + m[i + 1] * b ** 3) / (6 * h[i]) + (ys[i] / h[i] - m[i] * h[i] / 6) * a + (ys[i + 1] / h[i] - m[i + 1] * h[i] / 6) * b)
    return np.array(out)

def section(pts, sharp, steps):
    """단면 점들을 잇는 곡선. sharp에 든 점에서는 각이 선다"""
    n = len(pts); out = [pts[0]]
    def tan(i, side):
        if i in (0, n - 1) or i in sharp:
            j = i + side
            return (pts[j] - pts[i]) * side if 0 <= j < n else (pts[i] - pts[i - side]) * side
        a, b = pts[i] - pts[i - 1], pts[i + 1] - pts[i]; la, lb = np.linalg.norm(a) + 1e-9, np.linalg.norm(b) + 1e-9
        return (a / la * lb + b / lb * la) / (la + lb) * (lb if side > 0 else la)
    for i in range(n - 1):
        p, q, a, b = pts[i], pts[i + 1], tan(i, 1), tan(i + 1, -1)
        for t in steps[i]:
            out.append(p * (2 * t ** 3 - 3 * t ** 2 + 1) + a * (t ** 3 - 2 * t ** 2 + t) + q * (3 * t ** 2 - 2 * t ** 3) + b * (t ** 3 - t ** 2))
    return np.array(out)

# f, 앞뒤 휨, 바닥z, 문턱(x,z), 허리(x,z), 날 선 옆선(x,z), 펜더(x,z), 펜더 꼭대기(x,z), 안쪽(x,z), 가운데z
BODY = [
    (2.170, -.42, .200, .60, .215, .68, .30, .72, .400, .68, .455, .58, .485, .36, .500, .510),
    (2.080, -.40, .150, .76, .170, .80, .30, .83, .440, .79, .520, .68, .555, .42, .560, .572),
    (1.850, -.20, .125, .87, .155, .885, .32, .915, .500, .885, .625, .78, .685, .48, .625, .630),
    (1.600, -.06, .120, .915, .160, .93, .35, .955, .540, .925, .700, .82, .770, .52, .672, .672),
    (1.320, .00, .120, .935, .165, .95, .37, .972, .560, .935, .752, .815, .812, .54, .705, .708),
    (1.000, .00, .120, .915, .160, .915, .37, .950, .580, .92, .738, .80, .803, .60, .745, .752),
    (.650, .00, .120, .905, .160, .865, .38, .925, .600, .905, .715, .80, .785, .70, .785, .800),
    (.150, .00, .120, .905, .160, .835, .39, .915, .625, .90, .725, .815, .795, .72, .800, .810),
    (-.350, .00, .120, .915, .160, .835, .41, .930, .655, .915, .765, .83, .832, .70, .830, .830),
    (-.800, .00, .120, .930, .165, .900, .43, .962, .685, .945, .820, .845, .885, .68, .865, .850),
    (-1.280, .00, .130, .950, .180, .955, .43, .985, .700, .955, .855, .84, .915, .64, .895, .885),
    (-1.700, .02, .170, .920, .220, .935, .44, .970, .710, .94, .862, .82, .918, .60, .910, .905),
    (-2.000, .08, .250, .860, .300, .885, .47, .930, .720, .905, .868, .80, .920, .56, .925, .928),
    (-2.140, .12, .320, .800, .360, .830, .50, .880, .720, .86, .870, .77, .922, .54, .938, .945),
]
CABIN_X = [(1.2, .63), (1.0, .64), (.74, .69), (.2, .765), (-.55, .755), (-.9, .73), (-1.2, .68)]  # 유리 아래쪽 폭

def smooth_body():
    B = np.array(BODY); us = -B[:, 0]
    grid = np.unique(np.concatenate([np.linspace(us[0], us[-1], 78), us[0] + np.array([.012, .03, .06]), us[-1] - np.array([.012, .03, .06])]))
    S = spline(B, us, grid); e = [.07, .28, .52, .76, .93, 1]; m = [.33, .67, 1]
    steps = [[.5, 1], m, e, e, e, m, [.25, .5, .75, 1], [.25, .5, .75, 1]]
    rows = []
    for s in S:
        f, bend, zf, xs, zs, xw, zw, xm, zm, xc, zc, xp, zp, xv, zv, zd = s
        pts = np.array([(0, zf), (xs * .92, zf), (xs, zs), (xw, zw), (xm, zm), (xc, zc), (xp, zp), (xv, zv), (0, zd)])
        sec = section(pts, {2, 4}, steps)
        for q in sec:  # 바퀴 둘레가 살짝 튀어나오게
            if q[0] > .8:
                for w in (FRONT, REAR):
                    d = math.hypot(f - w, q[1] - WHEEL_R - .008)
                    q[0] += .016 * math.exp(-((d - .40) / .045) ** 2) * min(1, max(0, (q[0] - .8) / .08))
        rows.append((f, bend, sec))
    def cap(row, sign, dome):
        f, bend, sec = row; mid = (sec[:, 1].min() + sec[:, 1].max()) / 2; out = []
        for k in (.02, .06, .13, .25, .42, .62, .82, .97):
            out.append((f + sign * dome * math.sqrt(1 - (1 - k) ** 2), bend, np.stack([sec[:, 0] * (1 - k), mid + (sec[:, 1] - mid) * (1 - k)], 1)))
        return out
    rows = cap(rows[0], 1, .05)[::-1] + rows + cap(rows[-1], -1, .035)
    n = len(rows[0][2]); verts, faces, fm = [], [], []
    for f, bend, sec in rows:
        verts += [P(0 if i in (0, n - 1) else x, f + bend * (abs(x) / .9) ** 2.2, z) for i, (x, z) in enumerate(sec)]
    for i in range(len(rows) - 1):
        for j in range(n - 1):
            a = i * n + j; faces.append((a, a + 1, a + n + 1, a + n))
            c = sum((verts[k] for k in faces[-1]), Vector()) / 4; f = -c.y
            inside = c.z > .6 and -1.2 < f < 1.14 - .36 * (abs(c.x) / .62) ** 2 and abs(c.x) < np.interp(-f, [-q[0] for q in CABIN_X], [q[1] for q in CABIN_X]) - .012
            fm.append(1 if inside else 0)
    faces += [tuple(range(n))[::-1], tuple((len(rows) - 1) * n + k for k in range(n))]; fm += [0, 0]
    return verts, faces, fm

def mirror(o):
    m = o.modifiers.new("mirror", "MIRROR"); m.use_clip = True; m.merge_threshold = 0.0005
    apply_all(o)

body = new_object("body", *smooth_body()[:2], mats=("paint", "black"), face_mats=smooth_body()[2])
mirror(body)
bm = bmesh.new(); bm.from_mesh(body.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0003); bm.to_mesh(body.data); bm.free()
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


def pocket(target, top, bottom, view, depth, mat="black", tree=None, both=True, out=.03):
    """겉면을 따라 일정한 깊이로 파낸다. 위쪽 선과 아래쪽 선은 patch와 같다"""
    a = patch("t", top, bottom, view, mat, tree, lift=out, rows=6, both=False)
    b = patch("t", top, bottom, view, mat, tree, lift=-depth, rows=6, both=False)
    n = len(a.data.vertices); k = 29; rows = 7
    va = [v.co.copy() for v in a.data.vertices]; vb = [v.co.copy() for v in b.data.vertices]
    fs = [tuple(p.vertices) for p in a.data.polygons] + [tuple(i + n for i in p.vertices[::-1]) for p in b.data.polygons]
    ring = list(range(k)) + [r * k + k - 1 for r in range(1, rows)] + [(rows - 1) * k + i for i in range(k - 2, -1, -1)] + [r * k for r in range(rows - 2, 0, -1)]
    fs += [(p, q, q + n, p + n) for p, q in zip(ring, ring[1:] + ring[:1])]
    for o in (a, b): bpy.data.objects.remove(o, do_unlink=True)
    for s in ((1, -1) if both else (1,)):
        o = new_object("cutter", [Vector((v.x * s, v.y, v.z)) for v in va + vb], fs, (mat,)); fix_normals(o); cut(target, o)

# ---------- 파내기 ----------
flip = lambda poly, s: [(x * s, z) for x, z in poly]
HEADLIGHT = (rounded([(.47, .548), (.64, .604), (.835, .690)]), rounded([(.50, .516), (.67, .540), (.862, .618)]))
INTAKE = (rounded([(-.40, .640), (-.62, .690), (-.835, .735)], 2), rounded([(-.52, .360), (-.70, .345), (-.80, .43)], 2))
for s in (1, -1):
    for f in (FRONT, REAR):
        cut(body, cylinder_x(s * .645, s * 1.2, f, WHEEL_R + .008, .386))
    cut(body, prism(flip([(.44, .205), (.80, .215), (.795, .30), (.74, .405), (.56, .355), (.46, .30)], s), "f", 1.72, 2.5))
cut(body, prism([(-.36, .195), (.36, .195), (.40, .345), (.33, .385), (-.33, .385), (-.40, .345)], "f", 1.98, 2.5))
pocket(body, *HEADLIGHT, "front", .045)
pocket(body, *INTAKE, "left", .085)
pocket(body, [(.905, .660), (.80, .640)], [(.905, .33), (.86, .30)], "left", .05)  # 앞바퀴 뒤 공기 구멍
for i in range(3):  # 앞 펜더 위 공기 구멍
    pocket(body, [(.70, 1.42 - i * .075), (.83, 1.40 - i * .075)], [(.70, 1.375 - i * .075), (.83, 1.355 - i * .075)], "top", .03)
pocket(body, rounded([(.13, 1.56), (.25, 1.60), (.42, 1.52)], 2), rounded([(.13, 1.36), (.25, 1.38), (.40, 1.34)], 2), "top", .05)  # 보닛 공기 구멍
pocket(body, [(-.76, .815), (0, .835), (.76, .815)], [(-.74, .675), (0, .665), (.74, .675)], "back", .035, both=False)  # 뒤 불빛 자리
pocket(body, [(-.24, .60), (0, .605), (.24, .60)], [(-.21, .475), (0, .47), (.21, .475)], "back", .06, both=False)  # 배기구 자리
pocket(body, [(.56, .585), (.73, .60)], [(.58, .475), (.69, .485)], "back", .04)
cut(body, prism([(-.70, .2), (.70, .2), (.60, .445), (-.60, .445)], "f", -2.6, -1.98))

t = body.modifiers.new("nrm", "DATA_TRANSFER")
t.object = skin
t.use_loop_data = True
t.data_types_loops = {"CUSTOM_NORMAL"}
t.loop_mapping = "POLYINTERP_NEAREST"
t.max_distance = 0.0015  # 겉면만. 안쪽으로 파인 벽은 그대로
t.use_max_distance = True
apply_all(body)

# ---------- 지붕과 유리 ----------
# 가운데(f, z) / 모서리(x, f, z) / 창 아래(x, f, z)
CABIN = [
    ((1.160, .722), (.620, .80, .765), (.700, .74, .765)),
    ((.800, .890), (.625, .56, .885), (.755, .52, .778)),
    ((.400, 1.060), (.590, .22, 1.020), (.770, .20, .785)),
    ((.120, 1.135), (.560, .02, 1.078), (.775, .00, .790)),
    ((-.180, 1.160), (.545, -.22, 1.102), (.775, -.22, .800)),
    ((-.500, 1.150), (.540, -.50, 1.092), (.760, -.55, .825)),
    ((-.800, 1.085), (.545, -.85, 1.055), (.735, -.90, .855)),
    ((-1.150, .990), (.560, -1.20, .992), (.690, -1.22, .885)),
    ((-1.550, .895), (.575, -1.62, .922), (.640, -1.64, .900)),
]
HEADER, SIDE0, SIDE1, REAR0, REAR1 = 2.75, .35, 5.35, 5.75, 7.45  # 앞유리 끝, 옆유리 시작과 끝, 엔진 덮개 시작과 끝
def smooth_cabin():
    C = np.array([[v for q in r for v in q] for r in CABIN])
    us = np.unique(np.round(np.concatenate([np.linspace(0, len(C) - 1, 45), [HEADER, SIDE0, SIDE1, REAR0, REAR1, .06, .2]]), 3))
    S = spline(C, np.arange(len(C)), us)
    top = [0, .17, .34, .5, .64, .76, .86, .935, .98, 1]; side = [.05, .1, .3, .5, .7, .86, .95, 1]
    v, faces, fm = [], [], []
    for fc, zc, xe, fe, ze, xb, fb, zb in S:
        for k in top:
            v.append(P(xe * k, fc + (fe - fc) * k ** 2, zc + (ze - zc) * k ** 2.5))
        for k in side:
            v.append(P(xe + (xb - xe) * k + .020 * math.sin(k * math.pi), fe + (fb - fe) * k, ze + (zb - ze) * k))
        v.append(P(xb + .004, fb, zb - .10))
    n = len(top) + len(side) + 1
    for i in range(len(S) - 1):
        u = (us[i] + us[i + 1]) / 2
        for j in range(n - 1):
            a = i * n + j; faces.append((a, a + n, a + n + 1, a + 1))
            if j < 7: g = 1 if u < HEADER else 3 if REAR0 < u < REAR1 and j < 6 else 0
            elif j < 11: g = 2 if u < SIDE1 + .12 else 0
            elif j < 16: g = 1 if SIDE0 < u < SIDE1 else 2 if u < SIDE1 + .12 else 0
            else: g = 2 if u < SIDE1 + .12 else 0
            fm.append(g)
    return v, faces, fm

cabin = new_object("cabin", *smooth_cabin()[:2], ("paint", "glass", "gloss", "black", "seam"), smooth_cabin()[2])
mirror(cabin)
fix_normals(cabin)
if sum(p.normal.z * p.area for p in cabin.data.polygons) < 0:
    cabin.data.flip_normals()
cabin_tree = bvh_of(cabin)
bm = bmesh.new()
bm.from_mesh(cabin.data)
for idx, depth in ((1, -.005), (3, -.03)):
    r = bmesh.ops.inset_region(bm, faces=[f for f in bm.faces if f.material_index == idx], thickness=.009, depth=depth, use_even_offset=True, use_boundary=False)
    for f in r["faces"]:
        f.material_index = 4 if idx == 1 else 3
bm.to_mesh(cabin.data)
bm.free()
cabin.data.shade_smooth()

exec(compile(open(os.path.join(HERE, "test-car-parts.py"), encoding="utf8").read(), "parts", "exec"))
