"""Lo-fi drafts for the MedGemma article's images (round 2): quick clay sketches to choose from
before anything is polished. Low samples, 800 px, a few seconds each.

    blender -b -P art/drafts/lofi.py -- --scene intake-1            # one scene
    blender -b -P art/drafts/lofi.py -- --scene all                 # every scene

Scenes (art/.renders/lofi-<scene>.png):
    intake-1, intake-2      a chat bubble turning into a tidy form card
    routing-1, routing-2    the card passes a lens; three trays light up, one brighter, with icons
    look-first              one card lifted off a stack, with a small flag
    unsure                  a tray with a dim glow and a soft question mark
    two-glasses             glasses over an Arabic form: Arabic on one lens, English on the other
    two-printers            one form into two small printers that print the same specialty

two-glasses and two-printers need the text textures first: node art/drafts/textures.mjs
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import _common as c  # noqa: E402

TEXTURES = os.path.join(c.ART_DIR, '.renders', 'textures')


# --------------------------------------------------------------------------- materials

_mats = {}

# Colour swaps applied by clay(): the polished scenes (art/article-scenes.py) set this to deepen
# the draft pastels without copying every shape.
REMAP = {}


def clay(color, glow=0.0, rough=0.62):
    """Matte clay in a palette colour; glow > 0 makes it emit its own colour."""
    color = REMAP.get(color, color)
    key = (color, glow, rough)
    if key not in _mats:
        _mats[key] = c.material(f'clay-{color}-{glow}', color, rough=rough, sss=0.05, sheen=0.15,
                                emission=color if glow else None, emission_strength=glow)
    return _mats[key]


def glass():
    if 'glass' not in _mats:
        _mats['glass'] = c.material('glass', '#ffffff', rough=0.05, transmission=1.0, ior=1.45)
    return _mats['glass']


FORM = lambda: {  # noqa: E731
    'paper': clay('#fbfaf7'), 'accent': clay('#4db4ad'), 'line': clay('#d9d4cc'),
    'field': clay('#abe4dd'), 'button': clay('#359d98'),
}


# --------------------------------------------------------------------------- shapes

def place(obj, loc=(0, 0, 0), rot=(0, 0, 0)):
    obj.location = loc
    obj.rotation_euler = [math.radians(a) for a in rot]
    return obj


def group(name, children, loc=(0, 0, 0), rot=(0, 0, 0)):
    g = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(g)
    for ch in children:
        ch.parent = g
    return place(g, loc, rot)


def prism(name, pts2d, depth, mat):
    """Extrude a 2D polygon (in XY) by depth along Z."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new((x, y, 0)) for x, y in pts2d])
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in ext['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.z += depth
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    for p in o.data.polygons:
        p.use_smooth = False
    return c.assign(o, mat)


def bubble(name, w=1.4, h=0.85, color='#79cfc7', bars=(0.9, 0.6, 0.75), tail='right',
           radius=0.32, loc=(0, 0, 0), rot=(90, 0, 0), bar_align='right'):
    """A chat bubble lying in XY (face up), with a tail and a few 'text' bars. rot=(90,0,0)
    stands it up facing the camera (-Y)."""
    t = 0.12
    body = c.slab(f'{name}-body', w, h, t, radius, edge=0.03, mat=clay(color))
    sx = 1 if tail == 'right' else -1
    tail_o = prism(f'{name}-tail', [(sx * (w / 2 - 0.42), -h / 2 + 0.05),
                                    (sx * (w / 2 - 0.12), -h / 2 + 0.05),
                                    (sx * (w / 2 - 0.02), -h / 2 - 0.22)], t, clay(color))
    parts = [body, tail_o]
    n = len(bars)
    gap = (h - 0.3) / max(n, 1)
    for i, frac in enumerate(bars):
        bw = (w - 0.4) * frac
        y = h / 2 - 0.15 - gap * (i + 0.5)
        x = (w / 2 - 0.2 - bw / 2) if bar_align == 'right' else (-w / 2 + 0.2 + bw / 2)
        parts.append(c.slab(f'{name}-bar{i}', bw, 0.09, 0.025, 0.045, mat=clay('#fbfaf7'),
                            loc=(x, y, t)))
    return group(name, parts, loc, rot)


def tray(name, w=1.1, d=0.8, h=0.22, color='#d9d4cc', glow_color='#79cfc7', glow=0.0,
         loc=(0, 0, 0), rot_z=0.0):
    """A shallow clay tray; its floor glows when glow > 0."""
    outer = c.slab(f'{name}-outer', w, d, h, 0.14, edge=0.03, mat=clay(color))
    inner = c.slab(f'{name}-cut', w - 0.16, d - 0.16, h, 0.08, loc=(0, 0, 0.06))
    mod = outer.modifiers.new('cut', 'BOOLEAN')
    mod.object = inner
    mod.operation = 'DIFFERENCE'
    c.apply_modifiers(outer)
    bpy.data.objects.remove(inner)
    floor = c.slab(f'{name}-floor', w - 0.18, d - 0.18, 0.02, 0.07, loc=(0, 0, 0.065),
                   mat=clay(glow_color, glow=glow) if glow else clay('#ece8e1'))
    parts = [outer, floor]
    if glow:
        light = bpy.data.lights.new(f'{name}-light', 'POINT')
        light.energy = 25 * glow
        glow_color = REMAP.get(glow_color, glow_color)
        light.color = c.hex_rgba(glow_color)[:3]
        light.shadow_soft_size = 0.4
        lo = bpy.data.objects.new(f'{name}-light', light)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = (0, 0, 0.35)
        parts.append(lo)
    return group(name, parts, loc, (0, 0, rot_z))


def lens(name, radius=0.55, color='#5eaab2', loc=(0, 0, 0), rot=(0, 0, 0)):
    """A magnifier-like ring with a glass disc; the ring's axis is local Z."""
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=0.07, major_segments=64,
                                     minor_segments=16)
    ring = bpy.context.active_object
    ring.name = f'{name}-ring'
    c.assign(ring, clay(color))
    bpy.ops.object.shade_smooth()
    disc = c.cylinder(f'{name}-disc', radius - 0.02, 0.03, mat=glass(), loc=(0, 0, -0.015))
    return group(name, [ring, disc], loc, rot)


def heart(name, size=0.3, color='#ea7f83', loc=(0, 0, 0), rot=(90, 0, 0)):
    """A puffy heart in XY (face up)."""
    s = size
    pts = []
    for i in range(64):
        t = 2 * math.pi * i / 64
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x * s / 32, y * s / 32))
    o = prism(name, pts, s * 0.35, clay(color))
    mod = o.modifiers.new('bevel', 'BEVEL')
    mod.width = s * 0.12
    mod.segments = 4
    c.apply_modifiers(o)
    bpy.ops.object.shade_smooth()
    return place(o, loc, rot)


def bottle(name, size=0.3, loc=(0, 0, 0)):
    """A baby bottle (paediatrics)."""
    s = size
    body = c.cylinder(f'{name}-body', s * 0.32, s * 0.85, mat=clay('#c8daef'), edge=s * 0.08)
    ring = c.cylinder(f'{name}-ring', s * 0.35, s * 0.14, mat=clay('#4f8ec9'), loc=(0, 0, s * 0.85),
                      edge=s * 0.03)
    teat = c.sphere(f'{name}-teat', s * 0.17, mat=clay('#fecaa8'), loc=(0, 0, s * 1.05),
                    scale=(1, 1, 1.5))
    return group(name, [body, ring, teat], loc)


def tooth(name, size=0.3, loc=(0, 0, 0)):
    """A tooth (dentistry): a rounded crown and two roots."""
    s = size
    crown = c.sphere(f'{name}-crown', s * 0.38, mat=clay('#fbfaf7'), loc=(0, 0, s * 0.62),
                     scale=(1.15, 0.9, 0.8))
    roots = [c.sphere(f'{name}-root{i}', s * 0.16, mat=clay('#fbfaf7'),
                      loc=(sx * s * 0.2, 0, s * 0.3), scale=(1, 1, 2.0)) for i, sx in enumerate((-1, 1))]
    return group(name, [crown, *roots], loc)


def icon(kind, name, size, loc):
    if kind == 'heart':
        return heart(name, size * 1.1, loc=(loc[0], loc[1], loc[2] + size * 0.5))
    if kind == 'bottle':
        return bottle(name, size, loc)
    return tooth(name, size, loc)


def flag(name, loc, color='#ea7f83', height=0.7, rot=(0, 0, 0)):
    """A small pin flag: a pole and a triangular pennant. Not any real flag."""
    pole = c.cylinder(f'{name}-pole', 0.018, height, mat=clay('#3b4652'))
    pennant = prism(f'{name}-pennant', [(0, 0), (0.34, -0.11), (0, -0.22)], 0.025, clay(color))
    place(pennant, (0, 0.0125, height - 0.02), (90, 0, 0))
    knob = c.sphere(f'{name}-knob', 0.035, mat=clay(color), loc=(0, 0, height))
    return group(name, [pole, pennant, knob], loc, rot)


def question_mark(name, size=0.6, color='#fecaa8', loc=(0, 0, 0), rot=(90, 0, 0)):
    """A soft question mark in XY (face up): an arc, a stem and a dot."""
    s = size
    pts = []
    for i in range(9):
        a = math.radians(160 - i * 37)
        pts.append((s * 0.3 * math.cos(a), s * 0.62 + s * 0.3 * math.sin(a), 0))
    pts += [(s * 0.02, s * 0.25, 0), (0, s * 0.15, 0)]
    arc = c.tube(f'{name}-arc', pts, s * 0.08, mat=clay(color))
    dot = c.sphere(f'{name}-dot', s * 0.09, mat=clay(color), loc=(0, -s * 0.08, 0))
    return group(name, [arc, dot], loc, rot)


def strip(name, p0, p1, width, mat, z=0.0, h=0.03):
    """A flat path segment from p0 to p1 (2D points on the ground)."""
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    length = math.hypot(dx, dy)
    o = c.slab(name, length + width, width, h, width / 2, mat=mat)
    return place(o, ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, z),
                 (0, 0, math.degrees(math.atan2(dy, dx))))


def beads(name, pts, radius=0.045, color='#79cfc7'):
    """A dotted trail through points, for motion."""
    return [c.sphere(f'{name}{i}', radius * (0.6 + 0.4 * i / max(len(pts) - 1, 1)),
                     mat=clay(color), loc=p) for i, p in enumerate(pts)]


def lerp_pts(a, b, n, lift=0.0):
    out = []
    for i in range(n):
        t = (i + 1) / (n + 1)
        p = Vector(a).lerp(Vector(b), t)
        p.z += lift * math.sin(math.pi * t)
        out.append(tuple(p))
    return out


def plain_card(name, w=1.0, h=1.4, color='#fbfaf7', loc=(0, 0, 0), rot=(0, 0, 0)):
    """A stack card: paper with a header bar and two lines."""
    card = c.slab(name, w, h, 0.05, 0.08, edge=0.01, mat=clay(color))
    bar = c.slab(f'{name}-bar', w * 0.45, 0.1, 0.015, 0.05, mat=clay('#79cfc7'),
                 loc=(w / 2 - 0.1 - w * 0.225, h / 2 - 0.18, 0.05))
    bar.parent = card
    return place(card, loc, rot)


# --------------------------------------------------------------------------- scenes

def lights(scale=1.0):
    c.area_light('key', (-3.5, -4.0, 6.0), (0, 0, 0.3), energy=650 * scale, size=6.0,
                 color='#fff6ec')
    c.area_light('fill', (4.5, -3.0, 3.0), (0, 0, 0.3), energy=220 * scale, size=6.0,
                 color='#eaf4ff')
    c.area_light('rim', (0.5, 5.0, 4.0), (0, 0, 0.3), energy=280 * scale, size=4.0)


def scene_intake_1():
    """Left to right: a messy chat bubble, a half-way shape, the tidy form card."""
    bubble('bubble', 1.35, 0.95, bars=(0.95, 0.55, 0.8), loc=(-1.75, 0.35, 0.95), rot=(90, 0, 12))
    # half-way: squarer, bars starting to line up, a stub of a tail
    bubble('half', 1.1, 1.15, color='#abe4dd', bars=(0.5, 0.85, 0.5, 0.85), radius=0.2,
           loc=(-0.05, 0.1, 0.95), rot=(90, 0, 6))
    c.intake_form(FORM(), loc=(1.65, -0.1, 0.95), rot=(90, 0, -4), w=1.05, h=1.45)
    for i, (a, b) in enumerate((((-0.95, 0.25, 0.95), (-0.65, 0.2, 0.95)),
                                ((0.65, 0.0, 0.95), (0.95, -0.05, 0.95)))):
        beads(f'trail{i}-', lerp_pts(a, b, 3), 0.035)
    c.shadow_catcher()
    c.camera(loc=(0.6, -6.4, 2.4), target=(0.0, 0.0, 0.85), lens=42)
    lights()
    return 4 / 3


def scene_intake_2():
    """Three small chat bubbles above a form card; each drops into its field."""
    c.intake_form(FORM(), loc=(0.35, 0.0, 0.0), rot=(0, 0, 4), w=1.45, h=1.95, fields=3,
                  thick=0.06)
    targets = [(0.4, 0.45, 0.1), (0.45, 0.0, 0.1), (0.5, -0.45, 0.1)]
    starts = [(-1.6, 0.9, 1.7), (-1.9, 0.0, 1.25), (-1.5, -0.8, 0.85)]
    colors = ['#79cfc7', '#98bce1', '#fecaa8']
    for i, (s, t, col) in enumerate(zip(starts, targets, colors)):
        bubble(f'b{i}', 0.8, 0.5, color=col, bars=(0.8, 0.5), radius=0.2,
               loc=s, rot=(70, 0, 10 + i * 6), tail='right')
        beads(f'drop{i}-', lerp_pts((s[0] + 0.5, s[1], s[2] - 0.1), t, 4, lift=0.25), 0.035, col)
    c.shadow_catcher()
    c.camera(loc=(0.9, -6.2, 5.4), target=(-0.15, 0.05, 0.45), lens=46)
    lights()
    return 4 / 3


TRAY_ICONS = ('heart', 'bottle', 'tooth')


def scene_routing_1():
    """The card stands at the left and goes through a lens; three trays, the middle one lit."""
    c.intake_form(FORM(), loc=(-2.3, 0.1, 0.9), rot=(90, 0, 28), w=0.85, h=1.2)
    lens('lens', 0.62, loc=(-1.0, 0.0, 0.9), rot=(0, 90, 35))
    xs = [0.45, 1.5, 2.55]
    ys = [0.55, -0.15, 0.55]
    glows = [0.3, 8.0, 0.3]
    for i, (x, y, g, kind) in enumerate(zip(xs, ys, glows, TRAY_ICONS)):
        tray(f'tray{i}', glow=g, loc=(x, y, 0), rot_z=0)
        icon(kind, f'icon{i}', 0.45, (x, y, 0.12))
    beads('path-', lerp_pts((-0.6, 0.0, 0.9), (1.4, -0.15, 0.55), 6, lift=0.2), 0.04)
    c.shadow_catcher()
    c.camera(loc=(0.2, -6.6, 3.4), target=(0.05, 0.1, 0.6), lens=40)
    lights()
    return 4 / 3


def scene_routing_2():
    """Seen from above: a path through a lens arch splits three ways to three trays."""
    path = clay('#e3ded6')
    lit = clay('#79cfc7', glow=1.5)
    strip('p0', (-2.6, -1.1), (-0.6, -0.2), 0.32, path)
    ends = [(1.4, 1.35), (2.0, 0.0), (1.4, -1.35)]
    glows = [0.3, 0.3, 5.0]
    for i, (e, g, kind) in enumerate(zip(ends, glows, TRAY_ICONS)):
        strip(f'p{i + 1}', (-0.6, -0.2), (e[0] - 0.45, e[1]), 0.24, lit if g > 1 else path,
              z=0.002 * (i + 1))
        tray(f'tray{i}', glow=g, loc=(e[0] + 0.2, e[1], 0),
             rot_z=math.degrees(math.atan2(e[1] + 0.2, e[0] + 0.6)))
        icon(kind, f'icon{i}', 0.42, (e[0] + 0.2, e[1], 0.12))
    lens('lens', 0.5, loc=(-1.25, -0.5, 0.52), rot=(90, 0, -66))
    c.intake_form(FORM(), loc=(-2.35, -1.05, 0.06), rot=(0, 0, -66), w=0.75, h=1.05, thick=0.04)
    c.shadow_catcher()
    c.camera(loc=(-0.6, -6.0, 6.4), target=(0.0, 0.0, 0.1), lens=44)
    lights()
    return 4 / 3


def scene_look_first():
    """A stack of cards; one is lifted to the top with a small coral flag."""
    for i in range(5):
        plain_card(f'card{i}', 1.1, 1.5, loc=(0.06 * (i % 2) - 0.1, -0.05 * i - 0.2, 0.055 * i),
                   rot=(0, 0, -8 + 4 * i))
    lifted = c.intake_form(FORM(), loc=(0.3, 0.2, 1.0), rot=(16, -8, 12), w=1.0, h=1.4)
    f = flag('flag', (0.38, 0.62, 0.05), height=0.7)
    f.parent = lifted
    c.area_light('glow', (0.3, 0.2, 0.7), (0.3, 0.2, 2.5), energy=10, size=1.0,
                 color='#ea7f83')
    c.shadow_catcher()
    c.camera(loc=(1.6, -5.4, 2.8), target=(0.1, 0.0, 0.6), lens=46)
    lights()
    return 1.0


def scene_unsure():
    """One tray with a dim glow, a card half in it, and a soft question mark above."""
    tray('tray', 1.4, 1.0, glow=0.7, glow_color='#fecaa8', loc=(0, 0, 0))
    plain_card('card', 0.8, 1.1, color='#c8daef', loc=(0.1, 0.0, 0.1), rot=(0, 0, 12))
    question_mark('q', 0.75, color='#fecaa8', loc=(0.05, 0.1, 0.75), rot=(80, 0, -8))
    c.shadow_catcher()
    c.camera(loc=(1.2, -5.0, 3.0), target=(0.0, 0.0, 0.6), lens=50)
    lights()
    return 1.0


def scene_two_glasses():
    """Glasses over an Arabic form: one lens shows the Arabic, the other the English."""
    card = c.slab('form', 1.55, 2.05, 0.05, 0.1, edge=0.01, mat=clay('#fbfaf7'))
    place(card, (0.0, 0.25, 0.0), (0, 0, 4))
    c.image_plane('form-face', os.path.join(TEXTURES, 'form-ar.png'), 1.5,
                  loc=(0.0, 0.25, 0.053), rot=(0, 0, 4))
    # the glasses, hovering and tilted toward the camera
    rim = clay('#2a3867')
    parts = []
    for i, x in enumerate((-0.62, 0.62)):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.5, minor_radius=0.055, major_segments=64,
                                         minor_segments=12, location=(x, 0, 0))
        r = bpy.context.active_object
        r.name = f'rim{i}'
        r.scale = (1.0, 0.82, 1.0)
        c.assign(r, rim)
        bpy.ops.object.shade_smooth()
        parts.append(r)
        parts.append(c.cylinder(f'glass{i}', 0.47, 0.02, mat=glass(), loc=(x, 0, -0.01)))
        parts[-1].scale = (1.0, 0.82, 1.0)
        tex = 'lens-ar.png' if i == 0 else 'lens-en.png'
        parts.append(c.image_plane(f'text{i}', os.path.join(TEXTURES, tex), 0.74,
                                   loc=(x, 0, 0.03), emission=0.4))
    parts.append(c.tube('bridge', [(-0.13, 0.1, 0), (0, 0.2, 0), (0.13, 0.1, 0)], 0.04, mat=rim))
    parts.append(c.tube('temple0', [(-1.1, 0.1, 0), (-1.2, 0.2, -0.3), (-1.2, 0.3, -1.4)], 0.035,
                        mat=rim))
    parts.append(c.tube('temple1', [(1.1, 0.1, 0), (1.2, 0.2, -0.3), (1.2, 0.3, -1.4)], 0.035,
                        mat=rim))
    g = group('glasses', parts, loc=(0.0, -0.25, 1.25), rot=(52, 0, 0))
    g.scale = (0.8, 0.8, 0.8)
    c.shadow_catcher()
    c.camera(loc=(0.3, -5.8, 3.6), target=(0.0, 0.15, 0.75), lens=46)
    lights()
    return 2.0


def printer(name, color, loc, rot_z):
    body = c.slab(f'{name}-body', 1.25, 0.9, 0.62, 0.16, edge=0.05, mat=clay(color))
    slot = c.slab(f'{name}-slot', 0.85, 0.1, 0.02, 0.05, mat=clay('#3b4652'), loc=(0, 0.1, 0.62))
    tray_ = c.slab(f'{name}-out', 0.9, 0.5, 0.05, 0.06, edge=0.01, mat=clay('#ece8e1'),
                   loc=(0, -0.6, 0.18), rot=(-12, 0, 0))
    led = c.sphere(f'{name}-led', 0.04, mat=clay('#79cfc7', glow=4.0), loc=(0.45, -0.45, 0.45))
    paper = c.image_plane(f'{name}-paper', os.path.join(TEXTURES, 'paper-cardiology.png'), 0.72,
                          loc=(0, 0.02, 0.62 + 0.4), rot=(72, 0, 0))
    return group(name, [body, slot, tray_, led, paper], loc, (0, 0, rot_z))


def scene_two_printers():
    """One Arabic form in the middle; two small printers print the same specialty."""
    card = c.slab('form', 1.0, 1.33, 0.05, 0.08, edge=0.01, mat=clay('#fbfaf7'))
    place(card, (0.0, 0.3, 0.75), (78, 0, 0))
    c.image_plane('form-face', os.path.join(TEXTURES, 'form-ar.png'), 0.97,
                  loc=(0.0, 0.3 - 0.053, 0.75), rot=(78, 0, 0))
    c.cylinder('stand', 0.3, 0.05, mat=clay('#d9d4cc'), loc=(0.0, 0.42, 0), edge=0.02)
    printer('printer-teal', '#79cfc7', (-2.0, 0.1, 0), 18)
    printer('printer-coral', '#f3aeb1', (2.0, 0.1, 0), -18)
    beads('to-l-', lerp_pts((-0.6, 0.25, 0.85), (-1.45, 0.2, 0.85), 4, lift=0.2), 0.035)
    beads('to-r-', lerp_pts((0.6, 0.25, 0.85), (1.45, 0.2, 0.85), 4, lift=0.2), 0.035, '#f3aeb1')
    c.shadow_catcher()
    c.camera(loc=(0.0, -6.4, 3.0), target=(0.0, 0.2, 0.75), lens=42)
    lights()
    return 2.0


SCENES = {
    'intake-1': scene_intake_1, 'intake-2': scene_intake_2,
    'routing-1': scene_routing_1, 'routing-2': scene_routing_2,
    'look-first': scene_look_first, 'unsure': scene_unsure,
    'two-glasses': scene_two_glasses, 'two-printers': scene_two_printers,
}


def run(name, args):
    global _mats
    _mats = {}
    c.reset()
    c.world('#f4f1ec', strength=0.45)
    aspect = SCENES[name]()
    c.setup_render(args, aspect=aspect, exposure=-0.35, look='AgX - Medium High Contrast')
    args.out = os.path.join(c.ART_DIR, '.renders', f'lofi-{name}.png')
    c.render(args)


def main():
    args = c.parse_args(default_samples=16, extra={'--scene': {'default': 'all'}})
    if args.width == 1600:  # drafts default to 800 px unless asked
        args.width = 800
    names = list(SCENES) if args.scene == 'all' else args.scene.split(',')
    for n in names:
        run(n, args)


# Blender runs this file as __main__; lofi3.py imports it for the shapes.
if __name__ == '__main__':
    main()
