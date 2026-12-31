"""Index hero, direction (c): isometric small world.

A square of ground with a clinic tent, a big phone showing an intake form, a small server box
with a cable to the tent, trees and stones. Flat-shaded low-poly, orthographic camera.
Transparent background around the tile, so it sits on both the light and the dark theme.

    blender -b -P art/hero-iso.py -- --width 1600
"""

import math
import os
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _common as c  # noqa: E402


def flat(name, color, rough=0.85):
    return c.material(name, color, rough=rough)


def box(name, size, loc, mat, rot_z=0.0, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    o.data.transform(c.Matrix.Translation((0, 0, size[2] / 2)))
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width = bevel
        m.segments = 1
        c.apply_modifiers(o)
    for p in o.data.polygons:
        p.use_smooth = False
    o.location = loc
    o.rotation_euler = (0, 0, math.radians(rot_z))
    return c.assign(o, mat)


def tent(name, w, d, h, loc, mat, mat_door, mat_stripe, rot_z=0.0):
    """A ridge tent: a triangular prism along Y, a door on the front, a stripe on the roof."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    v = [bm.verts.new(p) for p in [(-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (0, -d / 2, h),
                                   (-w / 2, d / 2, 0), (w / 2, d / 2, 0), (0, d / 2, h)]]
    for f in [(0, 1, 2), (5, 4, 3), (0, 2, 5, 3), (1, 4, 5, 2), (0, 3, 4, 1)]:
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    c.assign(o, mat)
    parts = [o]
    # door: a small dark triangle just in front of the front gable
    me2 = bpy.data.meshes.new(name + '-door')
    bm = bmesh.new()
    dv = [bm.verts.new(p) for p in [(-w * 0.17, -d / 2 - 0.01, 0.0), (w * 0.17, -d / 2 - 0.01, 0.0),
                                    (0, -d / 2 - 0.01, h * 0.55)]]
    bm.faces.new(dv)
    bm.to_mesh(me2)
    bm.free()
    door = bpy.data.objects.new(name + '-door', me2)
    bpy.context.scene.collection.objects.link(door)
    c.assign(door, mat_door)
    door.parent = o
    # a teal band along the ridge
    band = box(name + '-band', (0.16, d + 0.02, 0.06), (0, 0, h - 0.04), mat_stripe)
    band.parent = o
    o.location = loc
    o.rotation_euler = (0, 0, math.radians(rot_z))
    return o


def tree(name, loc, h, crown, mat_trunk, mat_leaf):
    box(name + '-trunk', (0.08, 0.08, h * 0.45), loc, mat_trunk)
    c.sphere(name + '-crown', crown, mat=mat_leaf, flat=True, subdiv=1,
             loc=(loc[0], loc[1], loc[2] + h * 0.45 + crown * 0.8), scale=(1, 1, 1.25))


def main():
    args = c.parse_args(default_samples=64)
    c.reset()
    c.setup_render(args, aspect=2.0, exposure=-0.15, look='AgX - Punchy')
    c.world('#eef2f4', strength=0.55)

    m = {
        'soil': flat('soil', '#b9a58b'),
        'soil-dark': flat('soil-dark', '#a8977f'),
        'ground': flat('ground', '#abe4dd'),
        'path': flat('path', '#f7f1e8'),
        'tent': flat('tent', '#fbfaf7'),
        'door': flat('door', '#236261'),
        'teal': flat('teal', '#359d98'),
        'teal-light': flat('teal-light', '#79cfc7'),
        'navy': flat('navy', '#2a3867', rough=0.6),
        'phone': flat('phone', '#22446a', rough=0.5),
        'screen': flat('screen', '#f2fbfa', rough=0.5),
        'field': flat('field', '#abe4dd'),
        'line': flat('line', '#c8daef'),
        'led': c.material('led', '#79cfc7', emission='#79cfc7', emission_strength=4.0),
        'trunk': flat('trunk', '#8b6f55'),
        'leaf': flat('leaf', '#4db4ad'),
        'leaf-2': flat('leaf-2', '#79cfc7'),
        'stone': flat('stone', '#d9d4cc'),
        'cable': flat('cable', '#3b4652'),
    }

    # The tile: a soil block with a grass-teal top, long enough to fill a wide frame.
    TW, TD = 5.6, 3.0
    box('tile-soil', (TW, TD, 0.45), (0, 0, -0.45), m['soil'], bevel=0.02)
    box('tile-top', (TW, TD, 0.12), (0, 0, 0.0), m['ground'], bevel=0.02)
    g = 0.12
    # A path from the front edge to the tent door.
    for i, (x, y) in enumerate([(-0.15, -1.3), (-0.25, -0.95), (-0.3, -0.6)]):
        box(f'path-{i}', (0.34, 0.24, 0.03), (x, y, g), m['path'], rot_z=8 * i - 8)

    tent('tent', 1.6, 1.5, 0.9, (-0.3, 0.45, g), m['tent'], m['door'], m['teal'])

    # The phone, standing like a sign, with a form on its screen.
    ph = (-1.85, -0.25, g)
    pw, phh = 0.8, 1.5
    box('phone-base', (0.55, 0.4, 0.06), (ph[0], ph[1] + 0.02, g), m['stone'])
    box('phone', (pw, 0.12, phh), (ph[0], ph[1], g + 0.06), m['phone'], bevel=0.035)
    box('screen', (pw - 0.12, 0.02, phh - 0.16), (ph[0], ph[1] - 0.065, g + 0.14), m['screen'])
    rows = [(0.34, 0.06, 'line', 1.36), (0.56, 0.12, 'field', 1.16), (0.24, 0.06, 'line', 0.98),
            (0.56, 0.12, 'field', 0.78), (0.3, 0.12, 'teal', 0.42)]
    for i, (w, hgt, mk, z) in enumerate(rows):
        right_aligned = mk != 'field'
        x = ph[0] + ((pw - 0.24) / 2 - w / 2 if right_aligned else 0)
        if mk == 'teal':
            x = ph[0] - (pw - 0.24) / 2 + w / 2
        box(f'row-{i}', (w, 0.02, hgt), (x, ph[1] - 0.08, g + z), m[mk])
    for i in range(3):
        box(f'choice-{i}', (0.08, 0.02, 0.08),
            (ph[0] + 0.2 - i * 0.13, ph[1] - 0.08, g + 0.6), m['teal' if i == 0 else 'field'])

    # Server box with status lights, cabled to the tent.
    sv = (1.45, 0.25, g)
    box('server', (0.6, 0.75, 0.85), sv, m['navy'], bevel=0.02)
    for i in range(3):
        box(f'server-slot-{i}', (0.46, 0.02, 0.07), (sv[0], sv[1] - 0.38, g + 0.18 + i * 0.22),
            m['line'])
        box(f'server-led-{i}', (0.06, 0.02, 0.06), (sv[0] + 0.16, sv[1] - 0.39, g + 0.18 + i * 0.22),
            m['led'])
    c.tube('cable', [(sv[0] - 0.3, sv[1] + 0.15, g + 0.03), (1.0, 0.6, g + 0.03),
                     (0.75, 0.75, g + 0.03), (0.45, 0.7, g + 0.03)], 0.03, mat=m['cable'])

    # Trees and stones.
    tree('tree-1', (-2.4, 1.0, g), 0.55, 0.3, m['trunk'], m['leaf'])
    tree('tree-2', (-1.75, 1.15, g), 0.38, 0.22, m['trunk'], m['leaf-2'])
    tree('tree-3', (2.35, 0.95, g), 0.5, 0.28, m['trunk'], m['leaf'])
    tree('tree-4', (2.4, -0.95, g), 0.36, 0.2, m['trunk'], m['leaf-2'])
    tree('tree-5', (0.85, 1.15, g), 0.32, 0.18, m['trunk'], m['leaf-2'])
    for i, (x, y, r) in enumerate([(-0.95, -1.15, 0.12), (0.75, -0.85, 0.09), (-2.5, -0.9, 0.1),
                                   (1.9, -1.2, 0.07), (0.3, -1.25, 0.06)]):
        c.sphere(f'stone-{i}', r, mat=m['stone'], flat=True, subdiv=1, loc=(x, y, g + r * 0.4),
                 scale=(1.2, 1, 0.6))

    c.shadow_catcher(z=-0.45)
    # Isometric-style view: 30 degrees round from the front, ~35 degrees down, orthographic.
    d, el, az = 14.0, math.radians(35.264), math.radians(30)
    cam_loc = (d * math.cos(el) * math.sin(az), -d * math.cos(el) * math.cos(az), d * math.sin(el))
    c.camera(loc=cam_loc, target=(0, 0, -0.05), ortho_scale=9.2)
    c.sun_light('sun', (50, 0, 35), energy=3.2, angle=3, color='#fff7ee')
    c.area_light('fill', (-6, -4, 5), (0, 0, 0), energy=300, size=8, color='#eaf4ff')
    c.render(args)


main()
