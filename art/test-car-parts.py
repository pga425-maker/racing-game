# test-car.py가 이어서 부른다: 불빛, 틈새 선, 작은 부품, 바퀴

# ---------- 불빛 ----------
patch("headlight", rounded([(.42, .562), (.60, .598), (.80, .668)]), rounded([(.45, .528), (.63, .532), (.835, .585)]), "front", "gloss")
patch("headled", rounded([(.46, .5535), (.61, .5785), (.795, .642)]), rounded([(.46, .5445), (.61, .566), (.80, .627)]), "front", "head", lift=.005, rows=1)
patch("tailband", [(-.74, .735), (0, .765), (.74, .735)], [(-.74, .655), (0, .665), (.74, .655)], "back", "gloss", both=False)
patch("taillight", rounded([(-.715, .712), (0, .728), (.715, .712)]), rounded([(-.715, .690), (0, .706), (.715, .690)]), "back", "tail", lift=.006, rows=1, both=False)
patch("tailcorner", [(.50, .7145), (.715, .712)], [(.52, .672), (.70, .672)], "back", "tail", lift=.0055, rows=2)

# ---------- 문, 보닛, 범퍼 틈새 ----------
door = [(.62, .735), (.66, .60), (.60, .30), (.50, .215), (-.30, .215), (-.42, .30), (-.50, .52), (-.46, .70), (-.40, .765)]
ribbon("doorline", rounded(door, 2), "left", .006, "seam")
ribbon("hoodline", rounded([(.60, .86), (.64, 1.10), (.62, 1.50), (.50, 1.86), (.25, 2.00), (0, 2.03)], 2), "top", .006, "seam")
ribbon("bumperline", rounded([(1.735, .30), (1.80, .40), (1.79, .50), (1.74, .60)], 3), "left", .005, "seam")
ribbon("rearline", rounded([(-1.70, .36), (-1.80, .55), (-1.80, .80)], 3), "left", .005, "seam")
patch("handle", [(-.20, .655), (-.36, .668)], [(-.20, .637), (-.36, .650)], "left", "gloss", rows=2)
for i, f in enumerate((1.30, 1.22, 1.14)):  # 보닛 공기 구멍
    patch(f"vent{i}", [(.27, f), (.46, f - .04)], [(.27, f - .045), (.45, f - .08)], "top", "black", rows=1)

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
blocks("floor", [(0, 0, .15, 1.6, 1.7, .03, 0, 0), (0, -1.86, .275, 1.12, .42, .02, 0, -.3)], "black", .004, 1)
def ducktail():
    # 트렁크 끝에 얹은 얇은 날개
    vs, faces, n = [], [], 40
    for i in range(n + 1):
        x = -.74 + 1.48 * i / n
        k = abs(x) / .74
        f = -2.10 + .13 * k ** 2.2
        z = drop(x, f + .03, "top", skin_tree)[0].z
        h = .034 * (1 - k ** 6) + .003
        vs += [P(x, f + .10, z - .012), P(x, f - .02, z + h), P(x, f - .055, z + h - .004), P(x, f - .03, z - .02)]
    for i in range(n):
        for k in range(3):
            a = i * 4 + k
            faces.append((a, a + 1, a + 5, a + 4))
    o = new_object("ducktail", vs, faces, ("gloss",))
    fix_normals(o)
    o.data.set_sharp_from_angle(angle=math.radians(35))
ducktail()
blocks("sills", both([(.862, .02, .158, .07, 1.70, .04, 0, 0)]), "gloss", .012)
blocks("fins", [(x, -2.02, .335, .012, .22, .10, 0, -.25) for x in (-.42, -.21, 0, .21, .42)], "black", .003, 1)
blocks("grille", [(0, 2.045, z, .84, .012, .008, 0, 0) for z in (.245, .275, .305, .335)] + both([(.60, 1.84, z, .17, .012, .008, 0, 0) for z in (.27, .305, .34)]), "gloss", 0)

def splitter():
    top, n = [], 24
    for i in range(n + 1):
        x = -.80 + 1.60 * i / n
        top.append((x, 2.165 - .36 * (abs(x) / .9) ** 2.2))
    pts = top + [(.76, 1.74), (-.76, 1.74)]
    o = prism(pts, "z", .150, .172)
    o.name = "splitter"
    o.data.materials[0] = M["gloss"]
    o.data.shade_flat()
splitter()

# 옆 거울: 둥근 상자
def mirrors():
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        if v.co.y < 0:  # 앞쪽을 좁게
            v.co.x *= .72
            v.co.z *= .6
        if v.co.x > 0:
            v.co.z *= .85
            v.co.y += .18
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((.27, .20, .175, 1)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=P(.895, .36, .885), verts=bm.verts)
    me = bpy.data.meshes.new("mirror")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M["paint"])
    me.shade_smooth()
    o = bpy.data.objects.new("mirror", me)
    scene.collection.objects.link(o)
    o.modifiers.new("m", "MIRROR")
    o.data.transform(Matrix.Identity(4))
    s = o.modifiers.new("s", "SUBSURF")
    s.levels = s.render_levels = 3
    apply_all(o)
mirrors()
blocks("mirrorarm", both([(.79, .37, .838, .16, .055, .018, 0, 0)]), "gloss", .005)
blocks("mirrorglass", both([(.895, .283, .888, .135, .004, .072, -.1, 0)]), "metal", .001, 1)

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

EXHAUST = (.34, -2.09, .40)
for s in (1, -1):
    x, f, z = EXHAUST
    lathe("pipe", [(.040, .10), (.040, -.045), (.047, -.052), (.054, -.045), (.054, .10)], "metal", "f", (s * x, f, z), 28)
    lathe("pipein", [(0, .02), (.041, .02)], "seam", "f", (s * x, f, z), 20)
    e = bpy.data.objects.new("exhaust_" + ("L" if s > 0 else "R"), None)
    e.location = P(s * x, f - .05, z)
    scene.collection.objects.link(e)

# ---------- 바퀴 (가운데 0, 바깥쪽 +x) ----------
R, H = WHEEL_R, WHEEL_W / 2
wheel = [
    lathe("tire", [(R * .72, -H * .86), (R * .80, -H * .98), (R * .93, -H), (R * .985, -H * .84), (R, -H * .6), (R, -H * .5), (R * .982, -H * .47), (R * .982, -H * .40), (R, -H * .37), (R, -H * .04), (R * .982, -H * .02), (R * .982, H * .05), (R, H * .08), (R, H * .40), (R * .982, H * .43), (R * .982, H * .50), (R, H * .53), (R, H * .62), (R * .985, H * .84), (R * .93, H), (R * .80, H * .98), (R * .72, H * .86)], "tire", seg=56, sharp=50),
    lathe("rim", [(R * .72, -H * .86), (R * .66, -H * .7), (R * .64, H * .3), (R * .675, H * .74), (R * .735, H * .80), (R * .75, H * .93), (R * .725, H * .95), (R * .70, H * .86)], "alloy", seg=56),
    lathe("disc", [(.06, .02), (R * .56, .02), (R * .56, .045), (.06, .045)], "disc", seg=40),
    lathe("hub", [(0, H * .80), (.028, H * .80), (.034, H * .74), (.055, H * .66), (.062, H * .4), (.062, .03)], "alloy", seg=28),
]
bm = bmesh.new()
for i in range(5):
    for s in (-1, 1):
        a = i / 5 * math.tau
        r0, r1 = .045, R * .70
        def at(r, side, x):  # 가운데서 모였다가 바깥에서 벌어지는 살
            spread = .018 + (r - r0) / (r1 - r0) * .062
            half = .0125 - (r - r0) / (r1 - r0) * .002
            q = s * spread + side * half
            return Vector((x, 0, 0)) + Matrix.Rotation(a, 3, "X") @ Vector((0, q, r))
        rows = []
        for t in (0, .33, .66, 1):
            r = r0 + (r1 - r0) * t
            xo = H * (.70 + .16 * t)
            rows.append([bm.verts.new(at(r, c, x)) for c, x in ((-1, xo - .045), (-1, xo - .008), (-.45, xo), (.45, xo), (1, xo - .008), (1, xo - .045))])
        for p, q in zip(rows, rows[1:]):
            for k in range(5):
                bm.faces.new((p[k], p[k + 1], q[k + 1], q[k]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new("spokes")
bm.to_mesh(me)
bm.free()
me.materials.append(M["alloy"])
me.shade_smooth()
me.set_sharp_from_angle(angle=math.radians(40))
sp = bpy.data.objects.new("spokes", me)
scene.collection.objects.link(sp)
wheel.append(sp)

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
join(wheel, "wheel")
shell = join([o for o in scene.objects if o.type == "MESH" and o.name not in ("wheel", "caliper")], "shell")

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
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_yup=True, export_apply=True, export_texcoords=False, export_animations=False, export_cameras=False, export_lights=False)
    for n in ("wheel", "caliper"):
        bpy.data.objects[n].hide_set(True)
export(os.path.join(HERE, "..", "src", "assets", "cars", "test-car.glb"))
