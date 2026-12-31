"""Shared helpers for the research site's Blender scenes (see README.md in this folder).

Every scene script imports this module, builds its objects from code and calls `render()`.
Nothing here reads or writes a .blend file: the scripts are the source.

Run a scene (from apps/research):
    /Applications/Blender.app/Contents/MacOS/Blender -b -P art/hero-clay.py -- --width 1600

Arguments after `--`:
    --out PATH       PNG to write (default: art/.renders/<scene>.png)
    --width N        width in px; height follows the scene's aspect (default 1600)
    --samples N      Cycles samples before denoising (default per scene)
    --gpu            render on the GPU (Metal). The CPU is the default: these scenes take seconds
                     there, and Metal spends minutes compiling its kernels on first use.
"""

import argparse
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector

ART_DIR = os.path.dirname(os.path.abspath(__file__))

# Firstline palette (packages/shared/src/theme/palette.ts), plus a few soft neutrals.
PALETTE = {
    'teal-50': '#f2fbfa',
    'teal-100': '#d5f2ee',
    'teal-200': '#abe4dd',
    'teal-300': '#79cfc7',
    'teal-400': '#4db4ad',
    'teal-500': '#359d98',
    'teal-600': '#277a78',
    'teal-700': '#236261',
    'teal-800': '#204f4f',
    'teal-900': '#1e4342',
    'blue-100': '#e6eef8',
    'blue-200': '#c8daef',
    'blue-300': '#98bce1',
    'blue-400': '#4f8ec9',
    'blue-500': '#3d7dba',
    'navy-300': '#a5c4eb',
    'navy-800': '#374a96',
    'navy-900': '#2a3867',
    'red-200': '#f9cfd1',
    'red-300': '#f3aeb1',
    'orange-100': '#ffe6d4',
    'orange-200': '#fecaa8',
    'cream': '#f7f1e8',
    'paper': '#fbfaf7',
    'stone': '#d9d4cc',
    'slate': '#3b4652',
    'ink': '#1d2630',
}


# --------------------------------------------------------------------------- arguments

def parse_args(default_samples=96, extra=None):
    """extra: {'--flag': argparse kwargs} for a script's own arguments."""
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--out')
    p.add_argument('--width', type=int, default=1600)
    p.add_argument('--samples', type=int, default=default_samples)
    p.add_argument('--gpu', action='store_true',
                   help='render with Metal (first use compiles kernels for several minutes)')
    for flag, kw in (extra or {}).items():
        p.add_argument(flag, **kw)
    return p.parse_args(argv)


def scene_name():
    """File name of the scene script that is running, without .py."""
    for i, a in enumerate(sys.argv):
        if a in ('-P', '--python') and i + 1 < len(sys.argv):
            return os.path.splitext(os.path.basename(sys.argv[i + 1]))[0]
    return 'scene'


# --------------------------------------------------------------------------- scene setup

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hex_rgba(h, alpha=1.0):
    """sRGB hex to linear RGBA, the space Blender's colour sockets use."""
    h = PALETTE.get(h, h).lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, alpha)


def setup_render(args, aspect=2.0, transparent=True, exposure=0.0, look='AgX - Base Contrast'):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    cy = scene.cycles
    if args.gpu:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'METAL'
        cy.device = 'GPU'
    cy.samples = args.samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.02
    cy.use_denoising = True
    cy.denoiser = 'OPENIMAGEDENOISE'
    cy.max_bounces = 6
    cy.transmission_bounces = 6
    cy.glossy_bounces = 3
    cy.diffuse_bounces = 3
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.blur_glossy = 1.0

    r = scene.render
    r.resolution_x = args.width
    r.resolution_y = round(args.width / aspect)
    r.resolution_percentage = 100
    r.film_transparent = transparent
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    r.image_settings.color_depth = '8'
    r.image_settings.compression = 15

    vs = scene.view_settings
    vs.view_transform = 'AgX'
    for name in (look, look.replace('AgX - ', ''), 'None'):
        try:
            vs.look = name
            break
        except TypeError:
            continue
    print(f'[art] view {vs.view_transform} / {vs.look}')
    vs.exposure = exposure
    return scene


def world(color='#ffffff', strength=0.5):
    w = bpy.data.worlds.new('World')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = hex_rgba(color)
    bg.inputs['Strength'].default_value = strength
    return w


# --------------------------------------------------------------------------- materials

def material(name, color, rough=0.6, metallic=0.0, transmission=0.0, ior=1.45, coat=0.0,
             coat_rough=0.1, sss=0.0, alpha=1.0, emission=None, emission_strength=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hex_rgba(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    b.inputs['IOR'].default_value = ior
    b.inputs['Transmission Weight'].default_value = transmission
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = coat_rough
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Sheen Weight'].default_value = sheen
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.4, 0.25, 0.2)
        b.inputs['Subsurface Scale'].default_value = 0.05
    if emission:
        b.inputs['Emission Color'].default_value = hex_rgba(emission)
        b.inputs['Emission Strength'].default_value = emission_strength
    return m


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


# --------------------------------------------------------------------------- geometry

def _link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _finish(obj, smooth_angle=None, flat=False):
    if flat:
        for p in obj.data.polygons:
            p.use_smooth = False
    elif smooth_angle is not None:
        bpy.context.view_layer.objects.active = obj
        for o in bpy.context.selected_objects:
            o.select_set(False)
        obj.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=smooth_angle)
    return obj


def apply_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    return obj


def rounded_rect_points(w, h, r, seg=10):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    pts = []
    corners = [(w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90),
               (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)]
    for cx, cy, a0 in corners:
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def slab(name, w, h, depth, radius, edge=0.0, mat=None, loc=(0, 0, 0), rot=(0, 0, 0),
         seg=10, edge_seg=4, flat=False):
    """A rounded-rectangle slab (phone, card, form field, pill button) with its base at z=0."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, 0)) for x, y in rounded_rect_points(w, h, radius, seg)]
    face = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in ext['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z += depth
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = _link(bpy.data.objects.new(name, me))
    if edge > 0:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = edge
        mod.segments = edge_seg
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(60)
        apply_modifiers(obj)
    _finish(obj, smooth_angle=math.radians(35), flat=flat)
    obj.location = loc
    obj.rotation_euler = [math.radians(a) for a in rot]
    if mat:
        assign(obj, mat)
    return obj


def cylinder(name, radius, depth, mat=None, loc=(0, 0, 0), rot=(0, 0, 0), edge=0.0,
             verts=48, flat=False):
    """Cylinder with its base at z=0 (before rotation)."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth,
                                        location=(0, 0, depth / 2))
    obj = bpy.context.active_object
    obj.name = name
    # move origin to the base
    obj.data.transform(Matrix.Translation((0, 0, depth / 2)))
    obj.location = (0, 0, 0)
    if edge > 0:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = edge
        mod.segments = 4
        mod.limit_method = 'ANGLE'
        apply_modifiers(obj)
    _finish(obj, smooth_angle=math.radians(35), flat=flat)
    obj.location = loc
    obj.rotation_euler = [math.radians(a) for a in rot]
    if mat:
        assign(obj, mat)
    return obj


def sphere(name, radius, mat=None, loc=(0, 0, 0), scale=(1, 1, 1), flat=False, subdiv=None):
    if flat:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv or 1, radius=radius, location=loc)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    _finish(obj, smooth_angle=math.radians(180), flat=flat)
    if mat:
        assign(obj, mat)
    return obj


def capsule(name, radius, length, mat_a, mat_b=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    """A two-tone pill capsule along local X, centred on loc."""
    parent = bpy.data.objects.new(name, None)
    _link(parent)
    half = length / 2 - radius
    for i, (m, sgn) in enumerate(((mat_a, -1), (mat_b or mat_a, 1))):
        cyl = cylinder(f'{name}-body{i}', radius, half, mat=m, rot=(0, 90 * sgn, 0), verts=48)
        cap = sphere(f'{name}-cap{i}', radius, mat=m, loc=(sgn * half, 0, 0))
        cyl.parent = parent
        cap.parent = parent
    parent.location = loc
    parent.rotation_euler = [math.radians(a) for a in rot]
    return parent


def tube(name, points, radius, mat=None, resolution=24, closed=False):
    """A smooth tube through 3D points (stethoscope tubing, cables)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 6
    cu.resolution_u = resolution
    cu.use_fill_caps = True
    sp = cu.splines.new('NURBS')
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1)
    sp.use_endpoint_u = True
    sp.order_u = 4
    sp.use_cyclic_u = closed
    obj = _link(bpy.data.objects.new(name, cu))
    if mat:
        cu.materials.append(mat)
    return obj


def image_plane(name, path, width, loc=(0, 0, 0), rot=(0, 0, 0), emission=0.0):
    """A flat plane showing a PNG (with alpha), `width` wide, height from the image's aspect.
    Used for text, which Blender can't shape in Arabic: the PNG is drawn outside Blender."""
    img = bpy.data.images.load(path)
    w_px, h_px = img.size
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = name
    o.scale = (width, width * h_px / w_px, 1)
    bpy.ops.object.transform_apply(scale=True)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.6
    if emission:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emission
    assign(o, m)
    o.location = loc
    o.rotation_euler = [math.radians(a) for a in rot]
    return o


def shadow_catcher(size=40, z=0.0):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z))
    p = bpy.context.active_object
    p.name = 'shadow-catcher'
    p.is_shadow_catcher = True
    assign(p, material('catcher', '#ffffff', rough=1.0))
    return p


def intake_form(mats, loc=(0, 0, 0), rot=(0, 0, 0), w=1.0, h=1.45, fields=2, thick=0.045):
    """A short intake form card: a header bar, labelled fields, a row of choices and a button.
    Rows are right-aligned, the way an Arabic form reads. No text: labels are plain bars.

    mats needs: paper (card), accent (header, picked choice), line (labels), field, button.
    Returns the card object; the rows are parented to it.
    """
    card = slab('form-card', w, h, thick, 0.09, edge=0.012, mat=mats['paper'])
    m = 0.12                      # side margin
    right = w / 2 - m
    rows = [('head', 0.11, 0.12)]
    for i in range(fields):
        rows += [(f'label{i}', 0.05, 0.05), (f'field{i}', 0.13, 0.1)]
    rows += [('choices', 0.09, 0.1), ('button', 0.13, 0.0)]
    total = sum(r[1] + r[2] for r in rows)
    y = total / 2                 # centred vertically on the card
    label_widths = [0.34, 0.24, 0.42, 0.3]
    parts = []
    for name, rh, gap in rows:
        cy = y - rh / 2
        if name == 'head':
            parts.append(slab(name, 0.5, rh, 0.02, rh / 2, edge=0.006, mat=mats['accent'],
                              loc=(right - 0.25, cy, thick)))
        elif name.startswith('label'):
            lw = label_widths[int(name[5:]) % len(label_widths)]
            parts.append(slab(name, lw, rh, 0.012, rh / 2, mat=mats['line'],
                              loc=(right - lw / 2, cy, thick)))
        elif name.startswith('field'):
            parts.append(slab(name, w - 2 * m, rh, 0.018, 0.04, edge=0.005, mat=mats['field'],
                              loc=(0, cy, thick)))
        elif name == 'choices':
            for i in range(3):
                parts.append(cylinder(f'choice{i}', rh / 2, 0.02,
                                      mat=mats['accent'] if i == 0 else mats['field'],
                                      loc=(right - rh / 2 - i * 0.16, cy, thick), edge=0.006))
        elif name == 'button':
            parts.append(slab(name, 0.42, rh, 0.03, rh / 2, edge=0.01, mat=mats['button'],
                              loc=(-w / 2 + m + 0.21, cy, thick)))
        y -= rh + gap
    for p in parts:
        p.parent = card
    card.location = loc
    card.rotation_euler = [math.radians(a) for a in rot]
    return card


# --------------------------------------------------------------------------- camera and lights

def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def camera(loc, target, lens=50, ortho_scale=None, dof=None):
    cam_data = bpy.data.cameras.new('camera')
    cam = _link(bpy.data.objects.new('camera', cam_data))
    cam.location = loc
    look_at(cam, target)
    if ortho_scale:
        cam_data.type = 'ORTHO'
        cam_data.ortho_scale = ortho_scale
    else:
        cam_data.lens = lens
    if dof:
        cam_data.dof.use_dof = True
        cam_data.dof.focus_distance = (Vector(target) - Vector(loc)).length
        cam_data.dof.aperture_fstop = dof
    bpy.context.scene.camera = cam
    return cam


def area_light(name, loc, target, energy, size=4.0, color='#ffffff', shape='DISK'):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = energy
    ld.size = size
    ld.shape = shape
    ld.color = hex_rgba(color)[:3]
    obj = _link(bpy.data.objects.new(name, ld))
    obj.location = loc
    look_at(obj, target)
    return obj


def sun_light(name, rot_deg, energy=3.0, angle=5.0, color='#ffffff'):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = energy
    ld.angle = math.radians(angle)
    ld.color = hex_rgba(color)[:3]
    obj = _link(bpy.data.objects.new(name, ld))
    obj.rotation_euler = [math.radians(a) for a in rot_deg]
    return obj


# --------------------------------------------------------------------------- render

def render(args):
    out = args.out or os.path.join(ART_DIR, '.renders', f'{scene_name()}.png')
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    scene = bpy.context.scene
    scene.render.filepath = os.path.abspath(out)
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[art] wrote {out} ({scene.render.resolution_x}x{scene.render.resolution_y}, '
          f'{scene.cycles.samples} samples) in {time.time() - t0:.1f}s')
