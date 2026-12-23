# test-car.py가 이어서 부른다: 불빛, 틈새 선, 작은 부품, 실내, 날개, 바퀴

# ---------- 상자류 부품 ----------
def blocks(name, items, mat, bevel=.006, seg=2):
    """items: (가운데 x, f, z, 크기 x, f, z, z축 회전, x축 회전)"""
    bm = bmesh.new()
    for x, f, z, sx, sf, sz, rz, rx in items:
        m = Matrix.Translation(P(x, f, z)) @ Matrix.Rotation(rz, 4, "Z") @ Matrix.Rotation(rx, 4, "X") @ Matrix.Diagonal((sx, sf, sz, 1))
        bmesh.ops.create_cube(bm, size=1, matrix=m)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M[mat])
    me.shade_smooth()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    w = o.modifiers.new("w", "WEIGHTED_NORMAL")
    apply_all(o)
    return o

both = lambda items: items + [(-x, f, z, a, b, c, -rz, rx) for x, f, z, a, b, c, rz, rx in items]
# 돌려 깎은 부품: 옆모습 (반지름, 길이)를 축 둘레로 돌린다
def lathe(name, prof, mat, axis="x", at=(0, 0, 0), seg=48, sharp=30):
    vs, faces, n = [], [], len(prof)
    for i in range(seg):
        a = i / seg * math.tau
        for r, h in prof:
            c, s = math.cos(a) * r, math.sin(a) * r
            vs.append((P(h, c, s) if axis == "x" else P(c, h, s)) + P(*at))
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, i * n + k + 1, j * n + k + 1, j * n + k))
    o = new_object(name, vs, faces, (mat,))
    fix_normals(o)
    o.data.set_sharp_from_angle(angle=math.radians(sharp))
    return o

def tube(name, pts, r, mat, seg=8, flat=1.0, closed=False):
    """점들을 따라가는 관. flat은 위아래로 눌린 정도"""
    pts = [Vector(p) for p in pts]; vs, faces, n = [], [], len(pts)
    for i, p in enumerate(pts):
        a, b = (pts[(i - 1) % n], pts[(i + 1) % n]) if closed else (pts[max(0, i - 1)], pts[min(n - 1, i + 1)])
        d = (b - a).normalized(); side = d.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > .01 else Vector((1, 0, 0)); up = side.cross(d).normalized()
        vs += [p + side * math.cos(k / seg * math.tau) * r + up * math.sin(k / seg * math.tau) * r * flat for k in range(seg)]
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        faces += [(i * seg + k, i * seg + (k + 1) % seg, j * seg + (k + 1) % seg, j * seg + k) for k in range(seg)]
    if not closed:
        faces += [tuple(range(seg))[::-1], tuple((n - 1) * seg + k for k in range(seg))]
    o = new_object(name, vs, faces, (mat,)); fix_normals(o); return o

def on(pts, view, lift, tree=None):
    """겉면에 떨어뜨린 점들을 lift만큼 띄운다(음수면 안쪽)"""
    return [h + n * lift for h, n in (drop(u, v, view, tree or skin_tree) for u, v in pts) if h]
def twice(fn):
    for s in (1, -1): fn(s)
flipx = lambda pts, s: [Vector((p.x * s, p.y, p.z)) for p in pts]
both = lambda items: items + [(-x, f, z, a, b, c, -rz, rx) for x, f, z, a, b, c, rz, rx in items]
mid = lambda a, b, t: [(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for p, q in zip(a, b)]

# ---------- 앞 불빛: 파인 자리 안에 렌즈 세 개와 가는 낮등, 겉은 투명 덮개 ----------
up, low = HEADLIGHT
def front_light(s):
    tube("drl", flipx(on(mid(up, low, .86), "front", -.010), s), .0055, "head", 6)
    tube("drl2", flipx(on([(.862, .632), (.852, .672), (.835, .684)], "front", -.012), s), .005, "head", 6)
    for k, (x, z) in enumerate([(.60, .562), (.69, .592), (.775, .628)]):
        p, n = drop(x, z, "front", skin_tree); c = p - n * .026
        o = lathe("lamp", [(0, .004), (.011, .002), (.015, -.004)], "head", "f", (0, 0, 0), 14)
        o.data.transform(Matrix.Translation(Vector((c.x * s, c.y, c.z))))
        o = lathe("bezel", [(.016, -.006), (.018, .008), (.022, .009), (.024, -.010)], "metal", "f", (0, 0, 0), 16)
        o.data.transform(Matrix.Translation(Vector((c.x * s, c.y, c.z))))
twice(front_light)
patch("lens", up, low, "front", "lens", lift=.0004, rows=5)

# ---------- 뒤 불빛: ㄷ자 두 줄과 가운데를 잇는 가는 줄 ----------
def rear_light(s):
    c = rounded([(.20, .782), (.60, .786), (.712, .772), (.712, .712), (.60, .698), (.26, .700)], 2)
    tube("tailc", flipx(on(dense(c, .03), "back", -.006), s), .0105, "tail", 8, .8)
twice(rear_light)
tube("tailmid", on([(-.20 + .04 * i, .782) for i in range(11)], "back", -.010), .004, "tail", 6)
for z in (.727, .742, .757):
    twice(lambda s: tube("tailslat", flipx(on([(.18 + .05 * i, z) for i in range(11)], "back", -.022), s), .003, "gloss", 5))
def badge():
    cu = bpy.data.curves.new("badge", "FONT"); cu.body = "OVERDRIVE"; cu.size = .062; cu.space_character = 1.35
    cu.extrude = .003; cu.resolution_u = 2; cu.align_x = "CENTER"; cu.align_y = "CENTER"
    t = bpy.data.objects.new("t", cu); scene.collection.objects.link(t); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(t, do_unlink=True)
    p, n = drop(0, .725, "back", skin_tree)
    me.transform(Matrix.Translation(p - n * .022) @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"))
    me.materials.clear(); me.materials.append(M["metal"])
    o = bpy.data.objects.new("badge", me); scene.collection.objects.link(o)
badge()

# ---------- 문, 보닛, 범퍼 틈새 ----------
door = [(.60, .775), (.66, .62), (.62, .32), (.50, .205), (-.22, .205), (-.36, .34), (-.36, .60), (-.44, .74), (-.42, .815)]
ribbon("doorline", rounded(door, 3), "left", .006, "seam")
ribbon("hoodline", rounded([(.66, .92), (.62, 1.20), (.56, 1.62), (.44, 1.86), (.22, 1.98), (0, 2.00)], 3), "top", .006, "seam")
ribbon("bumperline", rounded([(1.70, .30), (1.745, .40), (1.735, .50), (1.71, .565)], 3), "left", .005, "seam")
ribbon("rearline", rounded([(-1.69, .33), (-1.80, .52), (-1.84, .72), (-1.80, .88)], 3), "left", .005, "seam")
ribbon("engineline", rounded([(.62, -1.30), (.60, -1.70), (.50, -1.90), (.25, -1.96), (0, -1.97)], 3), "top", .006, "seam")
ribbon("cowl", [(x / 20 * .70, 1.165 - .36 * (abs(x) / 20 * .70 / .62) ** 2) for x in range(-20, 21)], "top", .085, "gloss", lift=.004, both=False)
for k in (-1, 0, 1):  # 우리 표시: 비스듬한 줄 세 개
    tube("emblem", on([(.022 * k - .012 + .006 * i, .448 + .009 * i) for i in range(5)], "front", .003), .0045, "metal", 6)
patch("handle", [(-.16, .700), (-.32, .716)], [(-.16, .680), (-.32, .696)], "left", "gloss", rows=2)
ribbon("fuel", [(-.93 + .055 * math.cos(a / 24 * math.tau), .79 + .042 * math.sin(a / 24 * math.tau)) for a in range(25)], "left", .004, "seam")

# ---------- 공기 구멍 안쪽 ----------
for z in (.215, .24, .265, .29, .315, .34, .365):  # 가운데 망
    tube("mesh", on([(-.40 + .05 * i, z) for i in range(17)], "front", -.055), .0035, "gloss", 5)
for x in (-.30, -.20, -.10, 0, .10, .20, .30):
    tube("mesh", on([(x, .19 + .02 * i) for i in range(11)], "front", -.058), .003, "gloss", 4)
for z in (.225, .25, .275, .30, .325, .35, .375):  # 양옆 망
    twice(lambda s: tube("mesh", flipx(on([(.45 + .03 * i, z) for i in range(12)], "front", -.05), s), .0035, "gloss", 5))
twice(lambda s: tube("blade", flipx(on([(.47, .205), (.52, .25), (.58, .31), (.64, .375)], "front", -.012), s), .012, "gloss", 8, .5))
blocks("slat", both([(.845, -.62 - .04 * i, .53, .030, .010, .30, .5, 0) for i in range(4)]), "gloss", .002, 1)
for i in range(4):
    twice(lambda s: tube("vslat", flipx(on([(.905 - .012 * i, .36 + .035 * k) for k in range(8)] if False else [(.895 - .02 * i, .38 + .035 * k) for k in range(8)], "left", -.02), s), .0035, "gloss", 5))

# ---------- 앞 날, 옆 날, 뒤 바닥 ----------
def splitter():
    top, n = [], 40
    for i in range(n + 1):
        x = -.86 + 1.72 * i / n
        top.append((x, 2.215 - .42 * (abs(x) / .9) ** 2.2))
    o = prism(top + [(.80, 1.62), (-.80, 1.62)], "z", .122, .138)
    o.name = "splitter"; o.data.materials[0] = M["gloss"]; o.data.shade_flat()
splitter()
def skirt(s):
    vs, faces, n = [], [], 26
    for i in range(n + 1):
        t = i / n; f = .90 - 1.72 * t; x = .945 + .018 * t + .012 * math.sin(t * math.pi); lip = .022 + .05 * max(0, (t - .82) / .18) ** 2
        vs += [P(s * (x - .10), f, .128), P(s * x, f, .118), P(s * (x + .012), f, .124 + lip), P(s * (x + .002), f, .128 + lip), P(s * (x - .012), f, .140), P(s * (x - .10), f, .150)]
    for i in range(n):
        faces += [(i * 6 + k, i * 6 + (k + 1) % 6, i * 6 + 6 + (k + 1) % 6, i * 6 + 6 + k) for k in range(6)]
    faces += [tuple(range(6)), tuple(n * 6 + 5 - k for k in range(6))]
    o = new_object("skirt", vs, faces, ("gloss",)); fix_normals(o); o.data.set_sharp_from_angle(angle=math.radians(30))
twice(skirt)
blocks("floor", [(0, 0, .14, 1.62, 3.2, .03, 0, 0), (0, -1.88, .270, 1.24, .60, .014, 0, .33)], "black", .004, 1)
blocks("fins", [(x, -2.01, .275, .010, .36, .10, 0, .33) for x in (-.50, -.34, -.18, 0, .18, .34, .50)], "gloss", .003, 1)

EXHAUST = (.115, -2.125, .537)
for s in (1, -1):
    x, f, z = EXHAUST
    lathe("pipe", [(.044, -.046), (.046, -.056), (.050, -.060), (.055, -.052), (.056, .10)], "metal", "f", (s * x, f, z), 28)
    lathe("pipein", [(0, .05), (.042, .05), (.044, -.046)], "seam", "f", (s * x, f, z), 20)
    e = bpy.data.objects.new("exhaust_" + ("L" if s > 0 else "R"), None)
    e.location = P(s * x, f - .05, z)
    scene.collection.objects.link(e)

# ---------- 엔진 덮개: 검은 살 ----------
for i in range(7):
    f = -.80 - .105 * i
    p, n = drop(0, f, "top", cabin_tree); w = .398 + .006 * i
    pts = [h + Vector((0, 0, .004)) for h, _ in (drop(-w + 2 * w * k / 16, f, "top", cabin_tree) for k in range(17)) if h]
    vs, fs = [], []
    for k, q in enumerate(pts):
        vs += [q + P(0, .046, .010), q + P(0, -.040, -.002), q + P(0, -.040, -.010), q + P(0, .046, .002)]
        if k: fs += [((k - 1) * 4 + j, (k - 1) * 4 + (j + 1) % 4, k * 4 + (j + 1) % 4, k * 4 + j) for j in range(4)]
    fs += [(0, 1, 2, 3), tuple(len(vs) - 1 - j for j in range(4))]
    o = new_object("louver", vs, fs, ("gloss",)); fix_normals(o); o.data.set_sharp_from_angle(angle=math.radians(35))

# ---------- 뒷날개 ----------
def wing():
    prof = []  # 비행기 날개를 뒤집은 단면 (앞뒤, 위)
    for k in range(13): t = k / 12; prof.append((.13 - .26 * t, .010 * math.sin(math.pi * t) + .052 * t ** 2.2))
    for k in range(12, -1, -1): t = k / 12; prof.append((.13 - .26 * t, .010 * math.sin(math.pi * t) + .052 * t ** 2.2 - .006 - .026 * math.sin(math.pi * t ** .7)))
    vs, faces, n, m = [], [], 34, len(prof)
    for i in range(n + 1):
        x = -.80 + 1.60 * i / n; k = (abs(x) / .80) ** 3
        vs += [P(x, -1.985 + df * (1 - .12 * k), 1.095 + dz - .022 * k) for df, dz in prof]
    for i in range(n):
        faces += [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for j in range(m)]
    faces += [tuple(range(m)), tuple(n * m + m - 1 - j for j in range(m))]
    o = new_object("wing", vs, faces, ("gloss",)); fix_normals(o); o.data.set_sharp_from_angle(angle=math.radians(40))
    for s in (1, -1):
        o = prism([(-1.845, 1.115), (-2.13, 1.155), (-2.125, 1.060), (-2.05, 1.020), (-1.90, 1.030), (-1.845, 1.065)], "x", s * .800, s * .810)
        o.name = "endplate"; o.data.materials[0] = M["gloss"]; o.data.shade_flat()
        o = prism([(-1.78, .88), (-1.94, .88), (-2.03, 1.06), (-2.03, 1.085), (-1.93, 1.085), (-1.90, 1.05)], "x", s * .425, s * .437)
        o.name = "strut"; o.data.materials[0] = M["gloss"]; o.data.shade_flat()
wing()

# ---------- 옆 거울 ----------
def mirrors():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        if v.co.y < 0: v.co.x *= .70; v.co.z *= .45; v.co.z += .06  # 앞쪽을 좁게
        if v.co.x > 0: v.co.y += .30; v.co.z *= .85
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((.215, .135, .115, 1)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=P(.945, .46, .925), verts=bm.verts)
    me = bpy.data.meshes.new("mirror"); bm.to_mesh(me); bm.free()
    me.materials.append(M["paint"]); me.shade_smooth()
    o = bpy.data.objects.new("mirror", me); scene.collection.objects.link(o)
    for e in o.data.edges: pass
    cr = o.data.attributes.new("crease_edge", "FLOAT", "EDGE")
    for e, d in zip(o.data.edges, cr.data):
        a, b = (o.data.vertices[i].co for i in e.vertices); d.value = .75 if a.y > -.46 and b.y > -.46 else .35
    mirror_subsurf(o, 3)
mirrors()
twice(lambda s: tube("mirrorarm", [P(s * .74, .47, .800), P(s * .80, .48, .850), P(s * .87, .47, .885)], .013, "gloss", 8, .5))
blocks("mirrorglass", both([(.945, .392, .926, .150, .004, .072, .28, 0)]), "metal", .001, 1)

# ---------- 실내 ----------
def seat(x):
    def pad(name, parts, mat):
        bm = bmesh.new()
        for fx, f, z, sx, sf, sz, rx in parts:
            bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(P(x + fx, f, z)) @ Matrix.Rotation(rx, 4, "X") @ Matrix.Diagonal((sx, sf, sz, 1)))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.028, segments=3, affect="EDGES", clamp_overlap=True)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(M[mat]); me.shade_smooth()
        scene.collection.objects.link(bpy.data.objects.new(name, me))
    pad("seat", [(0, -.36, .87, .40, .10, .26, .32), (0, -.42, 1.030, .22, .075, .12, .32), (.19, -.31, .87, .07, .15, .22, .32), (-.19, -.31, .87, .07, .15, .22, .32)], "seat")
    for k in (-.065, .065):
        tube("belt", [P(x + k, -.355, .985), P(x + k, -.300, .90), P(x + k * .8, -.275, .82)], .020, "belt", 6, .15)
for x in (.34, -.34): seat(x)
blocks("dash", [(0, .60, .800, 1.22, .34, .075, 0, -.10), (0, .10, .800, .17, .85, .05, 0, 0)] + [(.34, .47, .860, .24, .09, .06, 0, -.3)], "seat", .02, 3)
blocks("screen", [(.34, .423, .858, .19, .004, .045, 0, -.3)], "gloss", 0)
c = P(.34, .325, .855); tilt = Matrix.Rotation(-.45, 3, "X")
tube("wheelring", [c + tilt @ Vector((math.cos(a / 24 * math.tau) * .135, 0, math.sin(a / 24 * math.tau) * .115)) for a in range(24)], .011, "gloss", 7, closed=True)
tube("wheelbar", [c + tilt @ Vector((-.13, 0, 0)), c, c + tilt @ Vector((.13, 0, 0))], .012, "gloss", 6)
tube("rollbar", [P(x, -.62, z) for x, z in ((.60, .84), (.56, .97), (.49, 1.055), (.30, 1.095), (0, 1.105), (-.30, 1.095), (-.49, 1.055), (-.56, .97), (-.60, .84))], .018, "gloss", 8)
tube("wiper", on([(.05 + .05 * i, 1.045 - .012 * i) for i in range(10)], "top", .010, cabin_tree), .0045, "black", 5)

# ---------- 바퀴 (가운데 0, 바깥쪽 +x) ----------
R, H = WHEEL_R, WHEEL_W / 2
def groove(x): return [(R, H * (x - .05)), (R * .978, H * (x - .035)), (R * .978, H * (x + .035)), (R, H * (x + .05))]
wheel = [
    lathe("tire", [(R * .77, -H * .84), (R * .83, -H * .97), (R * .92, -H), (R * .975, -H * .90), (R * .996, -H * .76)] + groove(-.55) + groove(-.18) + groove(.18) + groove(.55) + [(R * .996, H * .76), (R * .975, H * .90), (R * .955, H * .955), (R * .95, H * .94), (R * .92, H), (R * .84, H * .985), (R * .83, H * .965), (R * .77, H * .84)], "tire", seg=60, sharp=45),
    lathe("rim", [(R * .77, -H * .84), (R * .70, -H * .7), (R * .67, H * .1), (R * .695, H * .62), (R * .745, H * .78)], "alloy", seg=60),
    lathe("lip", [(R * .745, H * .78), (R * .752, H * .90), (R * .775, H * .93), (R * .785, H * .90), (R * .77, H * .84)], "cutface", seg=60),
    lathe("disc", [(.075, .018), (R * .60, .018), (R * .60, .046), (.075, .046)], "disc", seg=48),
    lathe("bell", [(0, .052), (.070, .052), (.078, .044), (.078, .02)], "alloy", seg=32),
    lathe("hub", [(0, H * .70), (.024, H * .70), (.027, H * .66), (.030, H * .56), (.058, H * .50), (.064, H * .35), (.064, .04)], "alloy", seg=32),
    lathe("cap", [(0, H * .735), (.017, H * .725), (.019, H * .69)], "cutface", seg=20),
]
for i in range(5):  # 휠 볼트
    a = (i + .5) / 5 * math.tau
    wheel.append(lathe("bolt", [(0, H * .60), (.006, H * .60), (.007, H * .50)], "cutface", at=(0, math.cos(a) * .043, math.sin(a) * .043), seg=6))
for i in range(30):  # 브레이크 원판 구멍
    a = i / 30 * math.tau + (i % 3) * .05; r = .105 + (i % 3) * .035
    wheel.append(lathe("hole", [(0, .0466), (.0045, .0466)], "seam", at=(0, math.cos(a) * r, math.sin(a) * r), seg=6))

def spokes():
    """가운데서 하나로 나와 둘로 갈라지는 살 다섯 개. 앞면만 깎아서 반짝인다"""
    bm = bmesh.new()
    r0, r1 = .040, R * .755
    for i in range(5):
        turn = Matrix.Rotation(i / 5 * math.tau, 3, "X")
        for s in (-1, 1):
            rows = []
            for t in (0, .12, .28, .45, .62, .80, .92, 1):
                r = r0 + (r1 - r0) * t
                c = s * (.0085 + .060 * max(0, t - .10) ** 1.25)
                half = .0125 * (1 - .30 * math.sin(math.pi * t)) + .004 * max(0, t - .85) / .15
                xo = H * (.60 + .06 * math.sin(math.pi * t) + .20 * t ** 2.2); deep = .040 - .014 * t
                rows.append([bm.verts.new(Vector((x, 0, 0)) + turn @ Vector((0, c + h * half, r))) for h, x in ((-.75, xo - deep), (-1.12, xo - .007), (-.80, xo), (.80, xo), (1.12, xo - .007), (.75, xo - deep))])
            for p, q in zip(rows, rows[1:]):
                for k in range(6):
                    f = bm.faces.new((p[k], p[(k + 1) % 6], q[(k + 1) % 6], q[k])); f.material_index = 1 if k == 2 else 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("spokes"); bm.to_mesh(me); bm.free()
    me.materials.append(M["alloy"]); me.materials.append(M["cutface"]); me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(28))
    o = bpy.data.objects.new("spokes", me); scene.collection.objects.link(o)
    return o
wheel.append(spokes())

def caliper():
    vs, faces, n = [], [], 9
    for i in range(n + 1):
        a = math.radians(-35 + 70 * i / n)
        for r, x in ((.125, .012), (.125, .078), (.205, .078), (.205, .012)):
            vs.append(P(x, math.cos(a) * r, math.sin(a) * r))
    for i in range(n):
        for k in range(4):
            faces.append((i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k))
    faces += [(0, 1, 2, 3), (n * 4 + 3, n * 4 + 2, n * 4 + 1, n * 4)]
    o = new_object("caliper", vs, faces, ("caliper",), smooth=False)
    fix_normals(o)
    return o
cal = caliper()

# ---------- 합치기 ----------
def join(objs, name):
    for o in scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]

bpy.data.objects.remove(skin, do_unlink=True)
wheel_obj = join(wheel, "wheel")
shell = join([o for o in scene.objects if o.type == "MESH" and o.name not in ("wheel", "caliper")], "shell")

# ---------- 구석진 곳 어둡게: 점마다 하늘이 얼마나 보이는지 재서 색으로 저장 ----------
def shade_corners(o, ground, reach=.45, rays=40):
    me = o.data; bm = bmesh.new(); bm.from_mesh(me)
    glassy = {i for i, m in enumerate(me.materials) if m.name in ("glass", "lens")}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in glassy], context="FACES_ONLY")
    tree = BVHTree.FromBMesh(bm); bm.free()
    dirs = []
    for i in range(rays * 2):
        z = 1 - (i + .5) / rays; a = i * 2.399963
        dirs.append(Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)))
    col = me.color_attributes.new("ao", "BYTE_COLOR", "POINT"); me.color_attributes.active_color = col
    for v, c in zip(me.vertices, col.data):
        n = v.normal; p = v.co + n * .004; got = all_ = 0
        for d in dirs:
            w = d.dot(n)
            if w <= .05: continue
            all_ += w
            if ground and d.z < 0 and p.z / -d.z < reach: continue
            hit = tree.ray_cast(p, d, reach)
            got += w * (0 if hit[0] is None else (hit[3] / reach) ** 1.5 * .6) if hit[0] is not None else w
        k = .28 + .72 * (got / all_ if all_ else 1)
        c.color = (k, k, k, 1)
shade_corners(shell, True)
shade_corners(wheel_obj, False, .2)
shade_corners(cal, False, .2)

# 보기용 바퀴 네 개 (내보낼 때는 뺀다)
for i, (x, f) in enumerate([(TRACK, FRONT), (-TRACK, FRONT), (TRACK, REAR), (-TRACK, REAR)]):
    for src in ("wheel", "caliper"):
        o = bpy.data.objects.new(f"show_{src}_{i}", bpy.data.objects[src].data)
        o.location = P(x, f, WHEEL_R)
        if x < 0:
            o.rotation_euler.z = math.pi
        scene.collection.objects.link(o)
for n in ("wheel", "caliper"):
    bpy.data.objects[n].hide_set(True)
    bpy.data.objects[n].hide_render = True

tris = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
d = shell.dimensions
print("shell", tris(shell), "wheel", tris(bpy.data.objects["wheel"]), "caliper", tris(cal), "size", [round(v, 3) for v in d])

# ---------- 게임으로 내보내기 ----------
def export(path):
    names = ("shell", "wheel", "caliper", "exhaust_L", "exhaust_R")
    for o in scene.objects:
        if o.name in names:
            o.hide_set(False)
        o.select_set(o.name in names)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_yup=True, export_apply=True, export_texcoords=False, export_animations=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_cameras=False, export_lights=False)
    for n in ("wheel", "caliper"):
        bpy.data.objects[n].hide_set(True)
export(os.path.join(HERE, "..", "src", "assets", "cars", "test-car.glb"))
