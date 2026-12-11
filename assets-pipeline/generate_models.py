"""
SOLARIS BAY — Headless Blender 4.0 3D Asset Generation Pipeline
Run with: blender -b -P assets-pipeline/generate_models.py

Produces original, multi-part, beveled, UV-mapped, PBR-materialized GLB assets
for vehicles, articulated characters, coastal vegetation, street furniture,
marina yachts, industrial port cranes, monuments, and collectibles.
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT_DIR, "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0, alpha=1.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (emission[0], emission[1], emission[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    return mat


def add_mesh_obj(name, bm, mat=None, parent=None, location=(0, 0, 0), smooth=True):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    return obj


def add_beveled_box(name, size, location, mat, bevel=0.06, segments=2, parent=None, taper_top=(1.0, 1.0), rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
        if v.co.z > 0:
            v.co.x *= taper_top[0]
            v.co.y *= taper_top[1]
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.35), segments=segments, affect="EDGES", clamp_overlap=True)
    obj = add_mesh_obj(name, bm, mat, parent=parent, location=location, smooth=True)
    obj.rotation_euler = Euler(rot)
    return obj


def add_cylinder(name, radius, depth, segments, location, mat, parent=None, rot=(0, 0, 0), radius2=None):
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=r2,
        depth=depth,
    )
    obj = add_mesh_obj(name, bm, mat, parent=parent, location=location, smooth=True)
    obj.rotation_euler = Euler(rot)
    return obj


def add_sphere(name, radius, location, mat, parent=None, scale=(1, 1, 1), segs=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    return add_mesh_obj(name, bm, mat, parent=parent, location=location, smooth=True)


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
    )
    size_kb = os.path.getsize(path) / 1024.0
    print(f"  Exported {filename} ({size_kb:.1f} KB)")


def build_wheel(name, radius, width, loc, parent, mat_tire, mat_rim, mat_caliper):
    """Build a detailed wheel assembly centered at loc (Blender Z-up, wheel axis along X)."""
    pivot = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(pivot)
    pivot.location = loc
    pivot.parent = parent

    # Outer tire with beveled sidewalls
    bm = bmesh.new()
    segs = 20
    # Revolve a tire profile around X axis
    profile = [
        (width * 0.48, radius * 0.62),
        (width * 0.50, radius * 0.88),
        (width * 0.42, radius * 1.00),
        (-width * 0.42, radius * 1.00),
        (-width * 0.50, radius * 0.88),
        (-width * 0.48, radius * 0.62),
    ]
    rings = []
    for px, pr in profile:
        ring = []
        for s in range(segs):
            ang = 2.0 * math.pi * s / segs
            v = bm.verts.new((px, math.cos(ang) * pr, math.sin(ang) * pr))
            ring.append(v)
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    add_mesh_obj(name + "_Tire", bm, mat_tire, parent=pivot)

    # Alloy rim dish
    add_cylinder(name + "_Rim", radius * 0.63, width * 0.80, 16, (0, 0, 0), mat_rim, parent=pivot, rot=(0, math.pi / 2, 0))
    # 5 alloy spokes
    side_sign = 1.0 if loc[0] >= 0 else -1.0
    for i in range(5):
        ang = 2.0 * math.pi * i / 5.0
        sy = math.cos(ang) * radius * 0.30
        sz = math.sin(ang) * radius * 0.30
        add_beveled_box(
            f"{name}_Spoke{i}",
            (0.05, radius * 0.55, 0.055),
            (side_sign * width * 0.38, sy, sz),
            mat_rim,
            bevel=0.01,
            parent=pivot,
            rot=(ang, 0, 0),
        )
    # Brake hub cap
    add_cylinder(name + "_Hub", radius * 0.22, width * 0.88, 12, (0, 0, 0), mat_caliper, parent=pivot, rot=(0, math.pi / 2, 0))
    return pivot


def build_vehicle(
    filename,
    body_len,
    body_wid,
    body_h,
    cabin_len,
    cabin_wid,
    cabin_h,
    cabin_y_offset,
    wheel_r,
    wheel_w,
    wheelbase,
    paint_color,
    style="sports",
):
    """
    Blender coordinate convention before Y-up GLB export:
      X = right/left width
      Y = forward (+Y is front of car in Blender -> -Z in Three.js, so let's make +Y = front or -Y = front!)
    NOTE: In glTF Y-up export from Blender:
      Blender (X, Y, Z) -> glTF (X, Z, -Y)
      So Blender -Y maps to glTF +Z (forward in Three.js!).
      Let's orient EVERY vehicle with its FRONT toward Blender -Y so in Three.js its FRONT faces +Z!
    """
    clear_scene()
    root = bpy.data.objects.new("VehicleRoot", None)
    bpy.context.collection.objects.link(root)

    mat_paint = make_mat("CarPaint", paint_color, metallic=0.65, roughness=0.22)
    mat_trim = make_mat("CarTrim", (0.08, 0.09, 0.11), metallic=0.2, roughness=0.55)
    mat_chrome = make_mat("CarChrome", (0.85, 0.88, 0.92), metallic=0.95, roughness=0.14)
    mat_glass = make_mat("CarGlass", (0.07, 0.12, 0.17), metallic=0.1, roughness=0.08, alpha=0.82)
    mat_tire = make_mat("CarTire", (0.06, 0.06, 0.07), metallic=0.0, roughness=0.88)
    mat_rim = make_mat("CarRim", (0.78, 0.80, 0.84), metallic=0.9, roughness=0.22)
    mat_caliper = make_mat("CarCaliper", (0.85, 0.15, 0.12), metallic=0.5, roughness=0.35)
    mat_headlight = make_mat("Headlight", (1.0, 0.96, 0.84), metallic=0.0, roughness=0.1, emission=(1.0, 0.95, 0.82), emission_strength=4.5)
    mat_taillight = make_mat("Taillight", (0.95, 0.08, 0.08), metallic=0.0, roughness=0.15, emission=(1.0, 0.06, 0.06), emission_strength=4.2)

    ground_clear = wheel_r * 0.62 if style != "truck" else wheel_r * 0.88
    body_z = ground_clear + body_h * 0.5

    # Underbody dark chassis & rocker panels
    add_beveled_box("Chassis", (body_wid * 0.94, body_len * 0.94, body_h * 0.34), (0, 0, ground_clear + body_h * 0.14), mat_trim, bevel=0.04, parent=root)

    # Main sculpted lower body hull
    taper = (0.92, 0.96) if style != "hyper" else (0.88, 0.95)
    add_beveled_box("BodyMain", (body_wid, body_len, body_h), (0, 0, body_z), mat_paint, bevel=0.12, segments=3, parent=root, taper_top=taper)

    # Sculpted Hood / Nose slope (front is -Y)
    nose_len = body_len * (0.34 if style in ("sports", "hyper") else 0.28)
    nose_y = -body_len * 0.5 + nose_len * 0.5 + 0.05
    add_beveled_box(
        "Hood",
        (body_wid * 0.86, nose_len, body_h * 0.32),
        (0, nose_y, body_z + body_h * 0.44),
        mat_paint,
        bevel=0.07,
        parent=root,
        taper_top=(0.90, 0.88),
        rot=(-0.09 if style != "hyper" else -0.15, 0, 0),
    )

    # Front bumper splitter & intake grille
    add_beveled_box("FrontBumper", (body_wid * 1.01, 0.28, body_h * 0.44), (0, -body_len * 0.49, ground_clear + body_h * 0.24), mat_trim, bevel=0.05, parent=root)
    add_beveled_box("FrontGrille", (body_wid * 0.56, 0.10, body_h * 0.34), (0, -body_len * 0.505, body_z - 0.02), mat_trim, bevel=0.02, parent=root)
    # Chrome grille bar
    add_beveled_box("GrilleTrim", (body_wid * 0.58, 0.06, 0.045), (0, -body_len * 0.515, body_z + 0.02), mat_chrome, bevel=0.01, parent=root)

    # Rear bumper & diffuser
    add_beveled_box("RearBumper", (body_wid * 1.01, 0.26, body_h * 0.42), (0, body_len * 0.49, ground_clear + body_h * 0.24), mat_trim, bevel=0.05, parent=root)

    # Flared wheel arch fenders
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_beveled_box(
                f"Fender_{sx}_{sy}",
                (0.14, wheel_r * 2.15, body_h * 0.52),
                (sx * (body_wid * 0.48), sy * (wheelbase * 0.5), ground_clear + body_h * 0.34),
                mat_paint,
                bevel=0.04,
                parent=root,
            )

    # Cabin greenhouse (with style-specific roof)
    cab_z = body_z + body_h * 0.5 + cabin_h * 0.42
    if style == "truck":
        # Pickup cab + open cargo bed walls
        add_beveled_box("Cabin", (cabin_wid, cabin_len, cabin_h), (0, cabin_y_offset, cab_z), mat_paint, bevel=0.10, segments=2, parent=root, taper_top=(0.88, 0.85))
        add_beveled_box("Windshield", (cabin_wid * 0.88, cabin_len * 0.88, cabin_h * 0.66), (0, cabin_y_offset, cab_z + 0.02), mat_glass, bevel=0.06, parent=root, taper_top=(0.90, 0.86))
        # Cargo bed inner dark floor & side rails
        bed_len = body_len * 0.40
        bed_y = body_len * 0.27
        add_beveled_box("BedFloor", (body_wid * 0.82, bed_len, 0.08), (0, bed_y, body_z + body_h * 0.20), mat_trim, bevel=0.02, parent=root)
        for sx in (-1, 1):
            add_beveled_box(f"BedRail_{sx}", (0.12, bed_len, 0.22), (sx * body_wid * 0.44, bed_y, body_z + body_h * 0.56), mat_paint, bevel=0.03, parent=root)
        # Roll bar behind cab
        add_cylinder("RollBar_L", 0.045, 0.55, 10, (-body_wid * 0.40, cabin_y_offset + cabin_len * 0.52, body_z + body_h * 0.72), mat_chrome, parent=root)
        add_cylinder("RollBar_R", 0.045, 0.55, 10, (body_wid * 0.40, cabin_y_offset + cabin_len * 0.52, body_z + body_h * 0.72), mat_chrome, parent=root)
        add_cylinder("RollBar_Top", 0.045, body_wid * 0.82, 10, (0, cabin_y_offset + cabin_len * 0.52, body_z + body_h * 0.98), mat_chrome, parent=root, rot=(0, math.pi / 2, 0))
    else:
        # Roof frame + slightly wider glass core for realistic pillars
        taper_cab = (0.78, 0.66) if style in ("sports", "hyper") else (0.84, 0.78)
        add_beveled_box("CabinGlass", (cabin_wid * 0.96, cabin_len * 0.98, cabin_h * 0.92), (0, cabin_y_offset, cab_z - 0.02), mat_glass, bevel=0.09, segments=2, parent=root, taper_top=taper_cab)
        # Solid painted roof cap
        add_beveled_box("RoofCap", (cabin_wid * taper_cab[0] * 1.02, cabin_len * taper_cab[1] * 1.04, 0.09), (0, cabin_y_offset, cab_z + cabin_h * 0.44), mat_paint, bevel=0.03, parent=root)
        # A-pillars & C-pillars
        for sx in (-1, 1):
            add_beveled_box(f"PillarA_{sx}", (0.07, 0.12, cabin_h * 1.02), (sx * cabin_wid * 0.44, cabin_y_offset - cabin_len * 0.36, cab_z), mat_paint, bevel=0.02, parent=root, rot=(0.45, 0, 0))
            add_beveled_box(f"PillarC_{sx}", (0.09, 0.18, cabin_h * 1.02), (sx * cabin_wid * 0.44, cabin_y_offset + cabin_len * 0.35, cab_z), mat_paint, bevel=0.02, parent=root, rot=(-0.50 if style in ("sports", "hyper") else -0.35, 0, 0))

    # Side mirrors
    for sx in (-1, 1):
        add_beveled_box(f"Mirror_{sx}", (0.18, 0.12, 0.09), (sx * (body_wid * 0.54), cabin_y_offset - cabin_len * 0.34, body_z + body_h * 0.56), mat_paint, bevel=0.025, parent=root)

    # Headlights (front = -Y)
    hl_w = body_wid * 0.22
    for sx in (-1, 1):
        add_beveled_box(f"Headlight_{sx}", (hl_w, 0.08, 0.13), (sx * body_wid * 0.34, -body_len * 0.495, body_z + body_h * 0.16), mat_headlight, bevel=0.02, parent=root)
        add_beveled_box(f"Taillight_{sx}", (hl_w * 1.15, 0.08, 0.12), (sx * body_wid * 0.33, body_len * 0.495, body_z + body_h * 0.18), mat_taillight, bevel=0.02, parent=root)

    # Twin Chrome Exhausts (rear = +Y)
    for sx in (-1, 1):
        add_cylinder(f"Exhaust_{sx}", 0.055, 0.24, 12, (sx * body_wid * 0.28, body_len * 0.48, ground_clear + 0.10), mat_chrome, parent=root, rot=(math.pi / 2, 0, 0))

    # Style-specific iconic details
    if style == "sports":
        # Fastback lip spoiler + hood power bulge
        add_beveled_box("Spoiler", (body_wid * 0.90, 0.22, 0.07), (0, body_len * 0.45, body_z + body_h * 0.56), mat_paint, bevel=0.02, parent=root, rot=(0.14, 0, 0))
        add_beveled_box("HoodScoop", (body_wid * 0.34, nose_len * 0.58, 0.08), (0, nose_y + 0.05, body_z + body_h * 0.60), mat_trim, bevel=0.02, parent=root)

    elif style == "hyper":
        # Raised carbon GT wing + side aero intakes
        mat_carbon = make_mat("Carbon", (0.09, 0.10, 0.12), metallic=0.35, roughness=0.30)
        add_beveled_box("GTWing", (body_wid * 1.02, 0.30, 0.055), (0, body_len * 0.45, body_z + body_h * 0.88), mat_carbon, bevel=0.015, parent=root, rot=(0.12, 0, 0))
        for sx in (-1, 1):
            add_beveled_box(f"WingStrut_{sx}", (0.05, 0.18, 0.34), (sx * body_wid * 0.32, body_len * 0.44, body_z + body_h * 0.68), mat_carbon, bevel=0.01, parent=root)
            add_beveled_box(f"SideIntake_{sx}", (0.14, 0.72, 0.28), (sx * body_wid * 0.49, 0.20, body_z + 0.04), mat_carbon, bevel=0.03, parent=root)

    elif style == "police":
        # White doors/roof accent, tactical bullbar, animated roof lightbar!
        mat_white = make_mat("PoliceWhite", (0.94, 0.95, 0.97), metallic=0.3, roughness=0.25)
        mat_siren_r = make_mat("SirenRed", (1.0, 0.05, 0.05), metallic=0.0, roughness=0.1, emission=(1.0, 0.04, 0.04), emission_strength=6.5)
        mat_siren_b = make_mat("SirenBlue", (0.06, 0.38, 1.0), metallic=0.0, roughness=0.1, emission=(0.08, 0.42, 1.0), emission_strength=6.5)
        # White doors panel
        add_beveled_box("PoliceDoors", (body_wid * 1.015, cabin_len * 0.82, body_h * 0.78), (0, cabin_y_offset, body_z + 0.02), mat_white, bevel=0.04, parent=root)
        # Front steel push bumper
        add_beveled_box("BullbarBase", (body_wid * 0.64, 0.14, 0.42), (0, -body_len * 0.54, body_z - 0.02), mat_trim, bevel=0.03, parent=root)
        for sx in (-1, 1):
            add_beveled_box(f"BullbarPost_{sx}", (0.09, 0.22, 0.56), (sx * body_wid * 0.24, -body_len * 0.54, body_z + 0.05), mat_trim, bevel=0.02, parent=root)
        # Roof lightbar mount + red/blue emitters
        lb_z = cab_z + cabin_h * 0.54
        add_beveled_box("LightbarBase", (1.16, 0.24, 0.07), (0, cabin_y_offset - 0.05, lb_z), mat_trim, bevel=0.02, parent=root)
        add_beveled_box("Lightbar_Red", (0.50, 0.20, 0.12), (-0.30, cabin_y_offset - 0.05, lb_z + 0.08), mat_siren_r, bevel=0.03, parent=root)
        add_beveled_box("Lightbar_Blue", (0.50, 0.20, 0.12), (0.30, cabin_y_offset - 0.05, lb_z + 0.08), mat_siren_b, bevel=0.03, parent=root)

    # 4 Wheels (Front is -Y, Rear is +Y)
    wx = body_wid * 0.48
    wy = wheelbase * 0.5
    build_wheel("Wheel_FL", wheel_r, wheel_w, (-wx, -wy, wheel_r), root, mat_tire, mat_rim, mat_caliper)
    build_wheel("Wheel_FR", wheel_r, wheel_w, (wx, -wy, wheel_r), root, mat_tire, mat_rim, mat_caliper)
    build_wheel("Wheel_RL", wheel_r, wheel_w, (-wx, wy, wheel_r), root, mat_tire, mat_rim, mat_caliper)
    build_wheel("Wheel_RR", wheel_r, wheel_w, (wx, wy, wheel_r), root, mat_tire, mat_rim, mat_caliper)

    export_glb(filename)


def build_humanoid():
    """Articulated stylized humanoid with hierarchical limbs for smooth procedural animation."""
    clear_scene()
    root = bpy.data.objects.new("CharacterRoot", None)
    bpy.context.collection.objects.link(root)

    mat_skin = make_mat("SkinMat", (0.80, 0.58, 0.44), roughness=0.65)
    mat_jacket = make_mat("JacketMat", (0.14, 0.24, 0.34), roughness=0.62)
    mat_shirt = make_mat("ShirtMat", (0.90, 0.86, 0.80), roughness=0.72)
    mat_pants = make_mat("PantsMat", (0.16, 0.18, 0.22), roughness=0.78)
    mat_shoe = make_mat("ShoeMat", (0.10, 0.10, 0.12), roughness=0.55)
    mat_hair = make_mat("HairMat", (0.10, 0.07, 0.05), roughness=0.70)
    mat_shades = make_mat("ShadesMat", (0.04, 0.05, 0.06), metallic=0.7, roughness=0.12)

    # Hips pivot at Z = 0.92
    hips = bpy.data.objects.new("Hips", None)
    bpy.context.collection.objects.link(hips)
    hips.location = (0, 0, 0.92)
    hips.parent = root
    add_beveled_box("Pelvis", (0.34, 0.21, 0.18), (0, 0, 0.0), mat_pants, bevel=0.05, parent=hips)

    # Torso pivot
    torso = bpy.data.objects.new("Torso", None)
    bpy.context.collection.objects.link(torso)
    torso.location = (0, 0, 0.08)
    torso.parent = hips
    # Tapered athletic jacket torso
    add_beveled_box("ChestJacket", (0.42, 0.24, 0.50), (0, 0, 0.26), mat_jacket, bevel=0.07, parent=torso, taper_top=(1.12, 1.06))
    # Inner shirt stripe visible at front (-Y is front!)
    add_beveled_box("FrontShirt", (0.16, 0.05, 0.44), (0, -0.115, 0.25), mat_shirt, bevel=0.015, parent=torso)
    # Jacket collar
    add_beveled_box("Collar", (0.26, 0.20, 0.09), (0, 0.02, 0.52), mat_jacket, bevel=0.025, parent=torso)

    # Head pivot
    head = bpy.data.objects.new("Head", None)
    bpy.context.collection.objects.link(head)
    head.location = (0, 0, 0.55)
    head.parent = torso
    add_cylinder("Neck", 0.062, 0.10, 12, (0, 0, 0.04), mat_skin, parent=head)
    add_sphere("Cranium", 0.135, (0, 0, 0.18), mat_skin, parent=head, scale=(0.90, 0.98, 1.12))
    # Styled hair sweep
    add_sphere("HairCap", 0.142, (0, 0.015, 0.225), mat_hair, parent=head, scale=(0.94, 1.02, 0.78))
    add_beveled_box("HairQuiff", (0.14, 0.12, 0.07), (0, -0.07, 0.28), mat_hair, bevel=0.03, parent=head)
    # Aviator sunglasses (front = -Y)
    add_beveled_box("Shades", (0.19, 0.04, 0.055), (0, -0.125, 0.195), mat_shades, bevel=0.015, parent=head)

    # Arms (pivoted at shoulder)
    for side, sx in (("Arm_L", -1), ("Arm_R", 1)):
        arm = bpy.data.objects.new(side, None)
        bpy.context.collection.objects.link(arm)
        arm.location = (sx * 0.28, 0, 0.46)
        arm.parent = torso
        add_sphere(side + "_Shoulder", 0.078, (0, 0, 0), mat_jacket, parent=arm)
        add_beveled_box(side + "_Upper", (0.12, 0.12, 0.30), (sx * 0.02, 0, -0.15), mat_jacket, bevel=0.04, parent=arm)
        add_beveled_box(side + "_Forearm", (0.10, 0.10, 0.26), (sx * 0.02, -0.02, -0.40), mat_skin, bevel=0.035, parent=arm)
        add_sphere(side + "_Hand", 0.055, (sx * 0.02, -0.03, -0.55), mat_skin, parent=arm, scale=(0.85, 1.0, 1.15))

    # Legs (pivoted at hip)
    for side, sx in (("Leg_L", -1), ("Leg_R", 1)):
        leg = bpy.data.objects.new(side, None)
        bpy.context.collection.objects.link(leg)
        leg.location = (sx * 0.105, 0, -0.05)
        leg.parent = hips
        add_beveled_box(side + "_Thigh", (0.15, 0.16, 0.42), (0, 0, -0.21), mat_pants, bevel=0.045, parent=leg)
        add_beveled_box(side + "_Shin", (0.13, 0.14, 0.38), (0, 0.01, -0.58), mat_pants, bevel=0.04, parent=leg)
        # Sneaker
        add_beveled_box(side + "_Shoe", (0.13, 0.24, 0.10), (0, -0.04, -0.82), mat_shoe, bevel=0.03, parent=leg)

    export_glb("character_human.glb")


def build_palm_tree():
    """Curved coastal palm tree with ringed trunk and 9 arching multi-segment palm fronds."""
    clear_scene()
    root = bpy.data.objects.new("PalmRoot", None)
    bpy.context.collection.objects.link(root)

    mat_trunk = make_mat("PalmTrunk", (0.46, 0.34, 0.24), roughness=0.88)
    mat_frond = make_mat("PalmFrond", (0.20, 0.48, 0.19), roughness=0.62)
    mat_coco = make_mat("Coconut", (0.34, 0.22, 0.12), roughness=0.75)

    # Curved segmented trunk (8 segments)
    bm = bmesh.new()
    segs = 9
    rings_n = 10
    total_h = 8.4
    prev_ring = None
    top_pos = Vector((0, 0, total_h))
    for i in range(rings_n + 1):
        t = i / rings_n
        z = t * total_h
        curve_x = math.sin(t * math.pi * 0.65) * 1.15
        curve_y = (t ** 2) * 0.45
        r = (0.34 * (1.0 - t * 0.56)) * (1.06 if i % 2 == 0 else 0.96)
        ring = []
        for s in range(segs):
            ang = 2 * math.pi * s / segs
            v = bm.verts.new((curve_x + math.cos(ang) * r, curve_y + math.sin(ang) * r, z))
            ring.append(v)
        if prev_ring is not None:
            for s in range(segs):
                sn = (s + 1) % segs
                bm.faces.new((prev_ring[s], prev_ring[sn], ring[sn], ring[s]))
        prev_ring = ring
        if i == rings_n:
            top_pos = Vector((curve_x, curve_y, z))
    add_mesh_obj("PalmTrunk", bm, mat_trunk, parent=root)

    # Cluster of coconuts
    for i in range(4):
        ang = i * math.pi * 0.5 + 0.4
        add_sphere(f"Coconut_{i}", 0.18, (top_pos.x + math.cos(ang) * 0.22, top_pos.y + math.sin(ang) * 0.22, top_pos.z - 0.18), mat_coco, parent=root, segs=8, rings=6)

    # 9 Arching Feathered Fronds
    bm_f = bmesh.new()
    num_fronds = 9
    for f in range(num_fronds):
        yaw = (2 * math.pi * f / num_fronds) + (0.18 if f % 2 else 0.0)
        pitch_up = 0.55 if f % 2 == 0 else 0.22
        length = 3.8 if f % 2 == 0 else 3.2
        steps = 6
        cos_y, sin_y = math.cos(yaw), math.sin(yaw)
        pts_l, pts_c, pts_r = [], [], []
        for k in range(steps + 1):
            u = k / steps
            dist = u * length
            arch_z = math.sin(u * math.pi * 0.72) * (1.2 + pitch_up) - (u ** 2.1) * 1.65
            width = math.sin(u * math.pi) * 0.78 + 0.05
            cx = top_pos.x + cos_y * dist
            cy = top_pos.y + sin_y * dist
            cz = top_pos.z + arch_z
            # Perpendicular horizontal vector
            px, py = -sin_y, cos_y
            droop = width * 0.35
            vc = bm_f.verts.new((cx, cy, cz + 0.08))
            vl = bm_f.verts.new((cx + px * width, cy + py * width, cz - droop))
            vr = bm_f.verts.new((cx - px * width, cy - py * width, cz - droop))
            pts_c.append(vc)
            pts_l.append(vl)
            pts_r.append(vr)
        for k in range(steps):
            bm_f.faces.new((pts_c[k], pts_l[k], pts_l[k + 1], pts_c[k + 1]))
            bm_f.faces.new((pts_c[k], pts_c[k + 1], pts_r[k + 1], pts_r[k]))
    add_mesh_obj("PalmCanopy", bm_f, mat_frond, parent=root)

    export_glb("palm_tree.glb")


def build_park_tree():
    """Lush Mediterranean shade tree with branching trunk and layered sculpted canopy."""
    clear_scene()
    root = bpy.data.objects.new("ParkTreeRoot", None)
    bpy.context.collection.objects.link(root)

    mat_bark = make_mat("OakBark", (0.34, 0.24, 0.16), roughness=0.90)
    mat_leaf1 = make_mat("OakLeaf1", (0.18, 0.44, 0.18), roughness=0.72)
    mat_leaf2 = make_mat("OakLeaf2", (0.25, 0.54, 0.22), roughness=0.70)

    add_cylinder("Trunk", 0.32, 3.2, 10, (0, 0, 1.6), mat_bark, parent=root, radius2=0.18)
    # 3 primary branches
    for i in range(3):
        ang = i * 2.09 + 0.3
        add_cylinder(
            f"Branch_{i}",
            0.14,
            1.8,
            8,
            (math.cos(ang) * 0.5, math.sin(ang) * 0.5, 3.2),
            mat_bark,
            parent=root,
            rot=(math.sin(ang) * 0.55, -math.cos(ang) * 0.55, 0),
            radius2=0.07,
        )

    clusters = [
        ((0.0, 0.0, 4.9), 1.95, (1.15, 1.15, 0.85), mat_leaf1),
        ((1.2, 0.6, 4.1), 1.45, (1.1, 1.0, 0.82), mat_leaf2),
        ((-1.1, 0.8, 4.2), 1.50, (1.05, 1.1, 0.85), mat_leaf1),
        ((0.2, -1.2, 4.0), 1.40, (1.1, 1.0, 0.80), mat_leaf2),
        ((-0.6, -0.7, 5.4), 1.25, (1.0, 1.0, 0.78), mat_leaf2),
    ]
    for idx, (loc, r, sc, mat) in enumerate(clusters):
        add_sphere(f"Foliage_{idx}", r, loc, mat, parent=root, scale=sc, segs=10, rings=7)

    export_glb("park_tree.glb")


def build_streetlight():
    """Modern curved coastal boulevard streetlight with warm emissive lamp head."""
    clear_scene()
    root = bpy.data.objects.new("StreetlightRoot", None)
    bpy.context.collection.objects.link(root)

    mat_pole = make_mat("LampMetal", (0.16, 0.19, 0.23), metallic=0.72, roughness=0.38)
    mat_bulb = make_mat("LampBulb", (1.0, 0.90, 0.68), roughness=0.1, emission=(1.0, 0.86, 0.58), emission_strength=5.5)

    add_cylinder("Base", 0.24, 0.55, 10, (0, 0, 0.275), mat_pole, parent=root, radius2=0.15)
    add_cylinder("Pole", 0.11, 6.4, 10, (0, 0, 3.5), mat_pole, parent=root, radius2=0.075)
    # Sweeping horizontal arm toward -Y (over road)
    add_beveled_box("Arm", (0.09, 1.85, 0.09), (0, -0.88, 6.62), mat_pole, bevel=0.02, parent=root, rot=(-0.10, 0, 0))
    # Luminaire housing + glowing lens
    add_beveled_box("Housing", (0.34, 0.58, 0.12), (0, -1.78, 6.56), mat_pole, bevel=0.03, parent=root)
    add_beveled_box("BulbLens", (0.26, 0.44, 0.05), (0, -1.78, 6.49), mat_bulb, bevel=0.01, parent=root)

    export_glb("streetlight.glb")


def build_traffic_light():
    """Intersection cantilevered traffic signal with distinct Red/Yellow/Green lenses."""
    clear_scene()
    root = bpy.data.objects.new("TrafficLightRoot", None)
    bpy.context.collection.objects.link(root)

    mat_pole = make_mat("SignalPole", (0.18, 0.20, 0.22), metallic=0.65, roughness=0.42)
    mat_box = make_mat("SignalBox", (0.12, 0.13, 0.14), metallic=0.2, roughness=0.6)
    mat_r = make_mat("SignalRed", (0.95, 0.1, 0.1), emission=(1.0, 0.08, 0.06), emission_strength=3.5)
    mat_y = make_mat("SignalYellow", (0.95, 0.72, 0.08), emission=(1.0, 0.75, 0.08), emission_strength=1.5)
    mat_g = make_mat("SignalGreen", (0.08, 0.92, 0.35), emission=(0.1, 0.95, 0.38), emission_strength=3.5)

    add_cylinder("Pole", 0.14, 5.8, 10, (0, 0, 2.9), mat_pole, parent=root, radius2=0.10)
    add_cylinder("Boom", 0.09, 4.2, 10, (0, -2.0, 5.6), mat_pole, parent=root, rot=(math.pi / 2, 0, 0), radius2=0.065)
    add_beveled_box("SignalHousing", (0.38, 0.32, 1.08), (0, -3.5, 5.15), mat_box, bevel=0.04, parent=root)

    add_cylinder("Signal_Red", 0.11, 0.08, 12, (0, -3.66, 5.46), mat_r, parent=root, rot=(math.pi / 2, 0, 0))
    add_cylinder("Signal_Yellow", 0.11, 0.08, 12, (0, -3.66, 5.15), mat_y, parent=root, rot=(math.pi / 2, 0, 0))
    add_cylinder("Signal_Green", 0.11, 0.08, 12, (0, -3.66, 4.84), mat_g, parent=root, rot=(math.pi / 2, 0, 0))

    export_glb("traffic_light.glb")


def build_yacht():
    """Luxury Solaris Bay marina motor yacht with sculpted V-hull, teak deck & flybridge."""
    clear_scene()
    root = bpy.data.objects.new("YachtRoot", None)
    bpy.context.collection.objects.link(root)

    mat_white = make_mat("YachtHull", (0.95, 0.96, 0.97), metallic=0.1, roughness=0.20)
    mat_navy = make_mat("YachtStripe", (0.08, 0.22, 0.38), metallic=0.25, roughness=0.28)
    mat_teak = make_mat("YachtTeak", (0.64, 0.44, 0.26), roughness=0.65)
    mat_glass = make_mat("YachtGlass", (0.05, 0.12, 0.18), metallic=0.2, roughness=0.08)

    # Sculpted boat hull (bow at -Y)
    bm = bmesh.new()
    # Cross sections along Y from stern (+5.5) to bow (-6.5)
    sections = [
        (5.5, 1.9, 1.4, 0.0, 1.25),
        (2.0, 2.2, 1.7, -0.3, 1.35),
        (-2.0, 1.9, 1.2, -0.25, 1.45),
        (-5.0, 0.85, 0.35, -0.1, 1.60),
        (-6.8, 0.06, 0.02, 0.25, 1.75),
    ]
    rings = []
    for y, w_top, w_bot, z_bot, z_top in sections:
        ring = [
            bm.verts.new((0, y, z_bot)),
            bm.verts.new((w_bot, y, z_bot + 0.35)),
            bm.verts.new((w_top, y, z_top)),
            bm.verts.new((-w_top, y, z_top)),
            bm.verts.new((-w_bot, y, z_bot + 0.35)),
        ]
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(5):
            kn = (k + 1) % 5
            bm.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
    # Cap stern
    bm.faces.new(rings[0])
    add_mesh_obj("YachtHullMesh", bm, mat_white, parent=root)

    # Teak deck + navy accent stripe + cabin + flybridge
    add_beveled_box("TeakDeck", (3.2, 8.6, 0.12), (0, 0.8, 1.42), mat_teak, bevel=0.04, parent=root, taper_top=(0.95, 0.95))
    add_beveled_box("Cabin", (2.8, 5.2, 1.35), (0, 0.5, 2.10), mat_white, bevel=0.14, parent=root, taper_top=(0.82, 0.72))
    add_beveled_box("CabinWindows", (2.86, 4.4, 0.58), (0, 0.2, 2.22), mat_glass, bevel=0.06, parent=root, taper_top=(0.88, 0.78))
    add_beveled_box("Flybridge", (2.1, 2.6, 0.58), (0, 0.9, 3.00), mat_white, bevel=0.10, parent=root)
    add_beveled_box("RadarArch", (2.3, 0.32, 1.15), (0, 2.1, 3.65), mat_navy, bevel=0.06, parent=root, rot=(-0.28, 0, 0))

    export_glb("yacht.glb")


def build_harbor_crane():
    """Monumental Port Solaris industrial gantry crane."""
    clear_scene()
    root = bpy.data.objects.new("CraneRoot", None)
    bpy.context.collection.objects.link(root)

    mat_yellow = make_mat("CraneYellow", (0.90, 0.58, 0.08), metallic=0.35, roughness=0.45)
    mat_dark = make_mat("CraneSteel", (0.18, 0.21, 0.25), metallic=0.6, roughness=0.5)
    mat_white = make_mat("CraneCab", (0.92, 0.92, 0.90), roughness=0.35)

    # 4 tall portal legs spanning road/container yard
    for sx in (-6.5, 6.5):
        for sy in (-5.0, 5.0):
            add_beveled_box(f"Leg_{sx}_{sy}", (1.1, 1.1, 22.0), (sx, sy, 11.0), mat_yellow, bevel=0.06, parent=root)
    # Cross beams
    for sy in (-5.0, 5.0):
        add_beveled_box(f"BeamX_{sy}", (14.2, 1.0, 1.4), (0, sy, 16.5), mat_yellow, bevel=0.05, parent=root)
        add_beveled_box(f"TopX_{sy}", (14.2, 1.1, 1.4), (0, sy, 22.0), mat_yellow, bevel=0.05, parent=root)
    for sx in (-6.5, 6.5):
        add_beveled_box(f"BeamY_{sx}", (1.0, 11.2, 1.2), (sx, 0, 16.5), mat_yellow, bevel=0.05, parent=root)
        add_beveled_box(f"TopY_{sx}", (1.1, 11.2, 1.4), (sx, 0, 22.0), mat_yellow, bevel=0.05, parent=root)

    # Long overhanging gantry boom
    add_beveled_box("MainBoom", (34.0, 3.2, 1.8), (5.0, 0, 23.2), mat_yellow, bevel=0.08, parent=root)
    # Apex A-frame tower & tension stays
    add_beveled_box("ApexTower", (2.4, 8.6, 8.0), (0, 0, 27.0), mat_yellow, bevel=0.08, parent=root, taper_top=(0.5, 0.6))
    # Operator cab & suspended spreader
    add_beveled_box("Cab", (3.6, 2.8, 2.4), (10.5, 0, 20.8), mat_white, bevel=0.10, parent=root)
    add_beveled_box("Spreader", (6.4, 2.5, 0.65), (10.5, 0, 13.5), mat_dark, bevel=0.05, parent=root)
    for sx in (-2.5, 2.5):
        add_cylinder(f"Cable_{sx}", 0.08, 7.2, 8, (10.5 + sx, 0, 17.1), mat_dark, parent=root)

    export_glb("harbor_crane.glb")


def build_fountain():
    """Central Palma Park tiered travertine & turquoise water fountain monument."""
    clear_scene()
    root = bpy.data.objects.new("FountainRoot", None)
    bpy.context.collection.objects.link(root)

    mat_stone = make_mat("Travertine", (0.86, 0.81, 0.72), roughness=0.58)
    mat_bronze = make_mat("Bronze", (0.45, 0.34, 0.20), metallic=0.82, roughness=0.34)
    mat_water = make_mat("FountainWater", (0.10, 0.66, 0.72), metallic=0.05, roughness=0.06, alpha=0.84)

    # Outer octagonal basin rim & pool
    add_cylinder("BasinOuter", 5.6, 0.85, 16, (0, 0, 0.425), mat_stone, parent=root)
    add_cylinder("BasinWater", 5.05, 0.14, 16, (0, 0, 0.72), mat_water, parent=root)
    # Central column & 2 bowls
    add_cylinder("Pedestal1", 1.15, 2.1, 14, (0, 0, 1.35), mat_stone, parent=root, radius2=0.85)
    add_cylinder("Bowl1", 2.7, 0.45, 16, (0, 0, 2.35), mat_stone, parent=root, radius2=2.95)
    add_cylinder("Pedestal2", 0.68, 1.5, 14, (0, 0, 3.25), mat_stone, parent=root, radius2=0.46)
    add_cylinder("Bowl2", 1.55, 0.35, 14, (0, 0, 4.05), mat_stone, parent=root, radius2=1.72)
    # Solaris golden sun finial
    add_sphere("Finial", 0.48, (0, 0, 4.85), mat_bronze, parent=root)

    export_glb("fountain.glb")


def build_relic():
    """Golden Solaris Sun-Compass collectible artifact."""
    clear_scene()
    root = bpy.data.objects.new("RelicRoot", None)
    bpy.context.collection.objects.link(root)

    mat_gold = make_mat("RelicGold", (1.0, 0.76, 0.18), metallic=0.95, roughness=0.18, emission=(1.0, 0.72, 0.12), emission_strength=0.6)
    mat_core = make_mat("RelicCore", (0.15, 0.92, 0.88), metallic=0.1, roughness=0.08, emission=(0.15, 0.95, 0.90), emission_strength=3.0)

    # Faceted octahedron core
    add_sphere("Core", 0.28, (0, 0, 0.75), mat_core, parent=root, segs=6, rings=4)
    # Outer ring made of 8 compass spikes
    for i in range(8):
        ang = i * math.pi * 0.25
        add_beveled_box(
            f"Ray_{i}",
            (0.09, 0.09, 0.38 if i % 2 == 0 else 0.24),
            (math.cos(ang) * 0.48, 0, 0.75 + math.sin(ang) * 0.48),
            mat_gold,
            bevel=0.015,
            parent=root,
            rot=(0, -ang + math.pi / 2, 0),
        )

    export_glb("relic.glb")


if __name__ == "__main__":
    print("=== SOLARIS BAY Blender 4.0 Asset Pipeline ===")
    # 6 distinct vehicle classes
    build_vehicle("car_sports.glb", 4.55, 1.96, 0.74, 2.15, 1.56, 0.56, 0.28, 0.37, 0.28, 2.74, (0.86, 0.26, 0.08), style="sports")
    build_vehicle("car_sedan.glb", 4.70, 1.92, 0.80, 2.48, 1.62, 0.62, 0.14, 0.36, 0.25, 2.86, (0.14, 0.38, 0.54), style="sedan")
    build_vehicle("car_police.glb", 4.82, 1.98, 0.82, 2.52, 1.66, 0.64, 0.14, 0.38, 0.27, 2.92, (0.07, 0.09, 0.12), style="police")
    build_vehicle("car_truck.glb", 5.20, 2.12, 0.94, 1.85, 1.80, 0.78, -0.58, 0.46, 0.34, 3.24, (0.18, 0.42, 0.32), style="truck")
    build_vehicle("car_compact.glb", 3.85, 1.80, 0.76, 2.35, 1.54, 0.64, 0.22, 0.33, 0.23, 2.42, (0.90, 0.68, 0.14), style="compact")
    build_vehicle("car_hyper.glb", 4.68, 2.10, 0.62, 2.05, 1.52, 0.48, 0.16, 0.38, 0.32, 2.78, (0.08, 0.74, 0.76), style="hyper")

    # Articulated humanoid character
    build_humanoid()

    # Environment & Landmark hero props
    build_palm_tree()
    build_park_tree()
    build_streetlight()
    build_traffic_light()
    build_yacht()
    build_harbor_crane()
    build_fountain()
    build_relic()
    print("=== Asset generation complete! ===")
