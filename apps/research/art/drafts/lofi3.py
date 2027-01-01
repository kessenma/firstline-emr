"""Lo-fi drafts, round 3: the magnifying glass as the AI model, specialty icons, and the article
scenes redone with the glass. Same quick settings as lofi.py (16 samples, 800 px).

    blender -b -P art/drafts/lofi3.py -- --scene all
    blender -b -P art/drafts/lofi3.py -- --scene glass-a-teal,icon-spine

Scenes (art/.renders/lofi3-<scene>.png):
    glass-{a,b,c,ac}-{teal,coral}  the AI glass: (a) chip on the handle, (b) traces round the rim,
                                 (c) a circuit inside the lens, (ac) both. Teal = MedGemma,
                                 coral = Falcon.
    icon-<kind>                  one specialty icon in a tray, at the routing scene's angle
    routing-set1, routing-set2   b1 with the AI glass; trays: spine/brain/mask, bone/head/IV bag
    look-first, unsure           c and d with the glass
    two-glasses-list             a teal and a coral glass over the same short patient list

The lens circuit (variant c) needs the textures first: node art/drafts/textures.mjs
"""

import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, HERE)
import _common as c  # noqa: E402
import lofi as L  # noqa: E402

clay = L.clay
group = L.group
place = L.place

MODEL = {  # rim, light, dark
    'teal': ('#359d98', '#abe4dd', '#204f4f'),
    'coral': ('#ea7f83', '#f9cfd1', '#8c282c'),
}

# Best variant so far (see the round-3 notes); the article scenes use it.
GLASS = os.environ.get('GLASS', 'c')


def clear(name, color, alpha=0.35):
    """A see-through tint. Alpha, not refraction: refraction in a thin disc shows a dark smear."""
    return c.material(name, L.REMAP.get(color, color), rough=0.2, alpha=alpha)


# --------------------------------------------------------------------------- the AI glass

def _annulus(name, r_out, r_in, depth, mat):
    outer = c.cylinder(name, r_out, depth, edge=0.015, verts=96)
    inner = c.cylinder(f'{name}-hole', r_in, depth + 0.2, loc=(0, 0, -0.1), verts=96)
    mod = outer.modifiers.new('hole', 'BOOLEAN')
    mod.object = inner
    mod.operation = 'DIFFERENCE'
    c.apply_modifiers(outer)
    bpy.data.objects.remove(inner)
    return c.assign(outer, mat)


def ai_glass(name, variant='a', model='teal', loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    """A clay magnifying glass that reads as AI.

    Local frame: the lens faces -Y (toward a camera in front), centred on the origin, radius
    about 0.5; the handle runs down and to the right at 45 degrees.
    variant a: a CPU chip on a flat handle, with traces running up to the rim.
    variant b: a flat rim with circuit traces and pads running round it.
    variant c: a plain rim; the lens shows a faint circuit.
    Letters combine: 'ac' is the chip handle and the circuit lens.
    """
    rim_hex, light_hex, dark_hex = MODEL[model]
    rim_m, light_m, dark_m = clay(rim_hex), clay(light_hex), clay(dark_hex)
    parts = []
    R = 0.5

    # Rim: a round torus (a, c) or a flat wide ring (b).
    if 'b' in variant:
        ring = _annulus(f'{name}-rim', R + 0.13, R - 0.02, 0.1, rim_m)
        place(ring, (0, 0.05, 0), (90, 0, 0))
        parts.append(ring)
    else:
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=0.075, major_segments=72,
                                         minor_segments=16, rotation=(math.radians(90), 0, 0))
        ring = bpy.context.active_object
        ring.name = f'{name}-rim'
        bpy.ops.object.shade_smooth()
        parts.append(c.assign(ring, rim_m))

    # Glass.
    disc = c.cylinder(f'{name}-glass', R - 0.01, 0.03, mat=clear(f'{name}-glassmat', light_hex,
                                                                  0.3), verts=72)
    parts.append(place(disc, (0, 0.015, 0), (90, 0, 0)))

    if 'c' in variant:
        tex = os.path.join(L.TEXTURES, f'lens-circuit-{model}.png')
        parts.append(c.image_plane(f'{name}-circuit', tex, 2 * R - 0.06, loc=(0, -0.005, 0),
                                   rot=(90, 0, 0), emission=0.2))

    if 'b' in variant:
        # Traces round the ring's front face: short arcs ending in pads, and stubs to the edge.
        y = -0.052
        rr = R + 0.055
        for k in range(12):
            a0 = math.radians(k * 30 + 8)
            span = math.radians(14 if k % 3 else 20)
            pts = [(rr * math.cos(a0 + span * t / 5), y, rr * math.sin(a0 + span * t / 5))
                   for t in range(6)]
            parts.append(c.tube(f'{name}-tr{k}', pts, 0.012, mat=light_m))
            end = pts[-1]
            pad = c.cylinder(f'{name}-pad{k}', 0.026, 0.012, mat=light_m, verts=16)
            parts.append(place(pad, (end[0], y + 0.006, end[2]), (90, 0, 0)))
            if k % 2 == 0:
                a = a0
                parts.append(c.tube(f'{name}-st{k}', [
                    ((R + 0.0) * math.cos(a), y, (R + 0.0) * math.sin(a)),
                    ((R + 0.06) * math.cos(a), y, (R + 0.06) * math.sin(a)),
                    ((R + 0.12) * math.cos(a), y, (R + 0.12) * math.sin(a))], 0.011, mat=light_m))

    # Handle: an empty whose +Z runs down-right along the handle.
    handle = bpy.data.objects.new(f'{name}-handle', None)
    bpy.context.scene.collection.objects.link(handle)
    d = Vector((math.sqrt(0.5), 0, -math.sqrt(0.5)))
    start = R + (0.12 if 'b' in variant else 0.06)
    handle.location = d * start
    handle.rotation_euler = (0, math.radians(135), 0)
    hp = []
    hp.append(c.cylinder(f'{name}-collar', 0.085, 0.2, mat=rim_m, edge=0.02))
    if 'a' in variant:
        # A flat paddle with a chip on its front face.
        paddle = c.slab(f'{name}-paddle', 0.36, 0.95, 0.14, 0.14, edge=0.04, mat=rim_m)
        hp.append(place(paddle, (0, 0.07, 0.18 + 0.475), (90, 0, 0)))
        zc = 0.18 + 0.56
        chip = c.slab(f'{name}-chip', 0.24, 0.24, 0.05, 0.03, edge=0.01, mat=dark_m)
        hp.append(place(chip, (0, -0.07, zc), (90, 0, 0)))
        die = c.slab(f'{name}-die', 0.11, 0.11, 0.02, 0.015, mat=light_m)
        hp.append(place(die, (0, -0.12, zc), (90, 0, 0)))
        for i in range(4):  # pins on the two long sides
            for sx in (-1, 1):
                pin = c.slab(f'{name}-pin{i}{sx}', 0.06, 0.025, 0.015, 0.01, mat=light_m)
                hp.append(place(pin, (sx * 0.145, -0.07, zc - 0.09 + i * 0.06), (90, 0, 0)))
        for i, x in enumerate((-0.06, 0.0, 0.06)):  # traces from the chip up to the rim
            hp.append(c.tube(f'{name}-trace{i}', [(x, -0.072, zc - 0.13), (x, -0.072, 0.35),
                                                  (x * 0.6, -0.09, 0.2), (x * 0.5, -0.09, 0.02)],
                             0.013, mat=light_m))
            pad = c.cylinder(f'{name}-tpad{i}', 0.022, 0.01, mat=light_m, verts=16)
            hp.append(place(pad, (x, -0.075, zc - 0.13), (90, 0, 0)))
    else:
        hp.append(c.cylinder(f'{name}-grip', 0.11, 0.85, mat=rim_m, loc=(0, 0, 0.18), edge=0.05))
        hp.append(c.cylinder(f'{name}-band', 0.115, 0.06, mat=dark_m, loc=(0, 0, 0.32)))
    for p in hp:
        p.parent = handle
    parts.append(handle)
    g = group(name, parts, loc, rot)
    g.scale = (scale, scale, scale)
    return g


# --------------------------------------------------------------------------- icons

def spine(name, s, loc):
    """Five stacked vertebrae with discs between, a slight curve, spurs at the back."""
    s *= 0.72
    parts = []
    for i in range(5):
        z = i * s * 0.27
        x = s * 0.06 * math.sin(i * 0.9)
        body = c.cylinder(f'{name}-v{i}', s * 0.2, s * 0.19, mat=clay('#f7f1e8'), edge=s * 0.04,
                          loc=(x, 0, z))
        spur = c.slab(f'{name}-sp{i}', s * 0.09, s * 0.26, s * 0.12, s * 0.04, edge=s * 0.02,
                      mat=clay('#f7f1e8'), loc=(x, s * 0.27, z + s * 0.03), rot=(-20, 0, 0))
        wings = c.slab(f'{name}-w{i}', s * 0.44, s * 0.08, s * 0.09, s * 0.04,
                       mat=clay('#f7f1e8'), loc=(x, s * 0.17, z + s * 0.05))
        parts += [body, spur, wings]
        if i < 4:
            parts.append(c.cylinder(f'{name}-d{i}', s * 0.17, s * 0.08, mat=clay('#79cfc7'),
                                    loc=(x, 0, z + s * 0.19)))
    return group(name, parts, loc, (0, 0, 65))


def bone(name, s, loc):
    """A classic bone shape, lying across the tray, raised a little."""
    L_ = s * 0.9
    m = clay('#f7f1e8')
    shaft = c.cylinder(f'{name}-shaft', s * 0.08, L_, mat=m, loc=(-L_ / 2, 0, 0), rot=(0, 90, 0))
    knobs = [c.sphere(f'{name}-k{i}', s * 0.12, mat=m,
                      loc=(sx * L_ / 2, sy * s * 0.09, 0)) for i, (sx, sy) in
             enumerate(((-1, -1), (-1, 1), (1, -1), (1, 1)))]
    return group(name, [shaft, *knobs], (loc[0], loc[1], loc[2] + s * 0.14), (0, -12, 30))


def knee(name, s, loc):
    """Thigh bone above, shin bone below, a kneecap in front."""
    m = clay('#f7f1e8')
    femur = c.cylinder(f'{name}-fem', s * 0.09, s * 0.45, mat=m, loc=(0, 0, s * 0.62))
    cond = [c.sphere(f'{name}-c{i}', s * 0.12, mat=m, loc=(sx * s * 0.09, 0, s * 0.58))
            for i, sx in enumerate((-1, 1))]
    plateau = c.cylinder(f'{name}-plat', s * 0.2, s * 0.08, mat=m, loc=(0, 0, s * 0.38),
                         edge=s * 0.03)
    tibia = c.cylinder(f'{name}-tib', s * 0.09, s * 0.38, mat=m, loc=(0, 0, 0))
    cart = c.cylinder(f'{name}-cart', s * 0.18, s * 0.04, mat=clay('#79cfc7'), loc=(0, 0, s * 0.46))
    patella = c.sphere(f'{name}-pat', s * 0.09, mat=clay('#fecaa8'), loc=(0, -s * 0.15, s * 0.55),
                       scale=(1, 0.6, 1.2))
    return group(name, [femur, *cond, plateau, tibia, cart, patella], loc)


def shoe(name, s, loc):
    """A generic running shoe: thick sole, rounded upper, a few laces. No brand marks."""
    sole = c.slab(f'{name}-sole', s * 0.95, s * 0.36, s * 0.1, s * 0.16, edge=s * 0.03,
                  mat=clay('#fbfaf7'))
    heel = c.slab(f'{name}-heel', s * 0.35, s * 0.34, s * 0.06, s * 0.15, edge=s * 0.02,
                  mat=clay('#fbfaf7'), loc=(-s * 0.28, 0, s * 0.1))
    upper_b = c.sphere(f'{name}-ub', s * 0.5, mat=clay('#4f8ec9'), loc=(-s * 0.18, 0, s * 0.18),
                       scale=(0.55, 0.34, 0.5))
    upper_t = c.sphere(f'{name}-ut', s * 0.5, mat=clay('#4f8ec9'), loc=(s * 0.18, 0, s * 0.1),
                       scale=(0.6, 0.33, 0.28))
    laces = [c.cylinder(f'{name}-l{i}', s * 0.018, s * 0.2, mat=clay('#fbfaf7'),
                        loc=(s * (0.02 + i * 0.09), -s * 0.1, s * (0.33 - i * 0.045)),
                        rot=(-90, 0, 0)) for i in range(3)]
    return group(name, [sole, heel, upper_b, upper_t, *laces], loc, (0, 0, -25))


def brain(name, s, loc):
    """Two hemispheres; a marble texture displaces the surface into winding folds."""
    m = clay('#f3aeb1')
    tex = bpy.data.textures.get('brain-folds') or bpy.data.textures.new('brain-folds', 'MARBLE')
    tex.marble_type = 'SHARPER'
    tex.noise_scale = 0.09
    tex.turbulence = 9.0
    tex.noise_depth = 2
    parts = []
    r = s * 0.3
    for side in (-1, 1):
        h = c.sphere(f'{name}-h{side}', r, mat=m, loc=(side * r * 0.53, 0, r * 0.78),
                     scale=(0.55, 1.0, 0.75))
        sub = h.modifiers.new('sub', 'SUBSURF')
        sub.levels = sub.render_levels = 2
        disp = h.modifiers.new('folds', 'DISPLACE')
        disp.texture = tex
        disp.texture_coords = 'GLOBAL'
        disp.strength = s * 0.05
        disp.mid_level = 0.5
        parts.append(h)
    return group(name, parts, loc, (0, 0, 25))


def head_speech(name, s, loc):
    """A plain head and shoulders (no face) with a small speech bubble beside it."""
    m = clay('#c8daef')
    shoulders = c.sphere(f'{name}-sh', s * 0.3, mat=m, loc=(0, 0, 0), scale=(1.0, 0.6, 0.55))
    neck = c.cylinder(f'{name}-neck', s * 0.07, s * 0.15, mat=m, loc=(0, 0, s * 0.12))
    head = c.sphere(f'{name}-head', s * 0.17, mat=m, loc=(0, 0, s * 0.38), scale=(0.9, 0.95, 1.05))
    b = L.bubble(f'{name}-bub', s * 0.5, s * 0.32, color='#79cfc7', bars=(0.8, 0.5),
                 radius=s * 0.12, tail='left', loc=(s * 0.42, -s * 0.05, s * 0.78), rot=(90, 0, 0))
    b.scale = (0.9, 0.9, 0.9)
    return group(name, [shoulders, neck, head, b], (loc[0] - s * 0.12, loc[1], loc[2]))


def mask(name, s, loc):
    """An anaesthesia mask: a soft dome with a cushion rim, a connector and a ribbed tube."""
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=s * 0.3, radius2=s * 0.1, depth=s * 0.26,
                                    location=(0, 0, s * 0.13))
    dome = bpy.context.active_object
    dome.name = f'{name}-dome'
    dome.scale = (1.0, 0.8, 1.0)
    mod = dome.modifiers.new('bevel', 'BEVEL')
    mod.width = s * 0.06
    mod.segments = 4
    c.apply_modifiers(dome)
    bpy.ops.object.shade_smooth()
    c.assign(dome, clear(f'{name}-dm', '#abe4dd', 0.8))
    bpy.ops.mesh.primitive_torus_add(major_radius=s * 0.3, minor_radius=s * 0.045,
                                     location=(0, 0, s * 0.03))
    cushion = bpy.context.active_object
    cushion.name = f'{name}-cush'
    cushion.scale = (1.0, 0.8, 1.0)
    bpy.ops.object.shade_smooth()
    c.assign(cushion, clay('#4db4ad'))
    conn = c.cylinder(f'{name}-conn', s * 0.08, s * 0.12, mat=clay('#359d98'), loc=(0, 0, s * 0.25),
                      edge=s * 0.02)
    pts = [(0, 0, s * 0.37), (0, 0, s * 0.5), (-s * 0.12, 0, s * 0.6), (-s * 0.3, 0, s * 0.62),
           (-s * 0.45, 0, s * 0.55)]
    tube = c.tube(f'{name}-tube', pts, s * 0.05, mat=clay('#98bce1'))
    ribs = []
    for i in range(1, 9):
        t = i / 9
        # sample along the control polygon for rib positions (good enough for a sketch)
        k = t * (len(pts) - 1)
        a, b = pts[int(k)], pts[min(int(k) + 1, len(pts) - 1)]
        f = k - int(k)
        ribs.append(c.sphere(f'{name}-rib{i}', s * 0.058, mat=clay('#c8daef'),
                             loc=tuple(a[j] + (b[j] - a[j]) * f for j in range(3)),
                             scale=(1, 1, 0.5)))
    # on its side, so the dome and the tube show in profile
    return group(name, [dome, cushion, conn, tube, *ribs], (loc[0] - s * 0.2, loc[1], loc[2] + s * 0.3),
                 (0, 90, -25))


def iv_bag(name, s, loc):
    """An IV drip bag on a small stand: a clear pouch with fluid, a drip chamber and a line."""
    pole = c.cylinder(f'{name}-pole', s * 0.025, s * 1.0, mat=clay('#d9d4cc'), loc=(-s * 0.3, 0, 0))
    foot = c.cylinder(f'{name}-foot', s * 0.12, s * 0.04, mat=clay('#d9d4cc'), loc=(-s * 0.3, 0, 0),
                      edge=s * 0.01)
    arm = c.cylinder(f'{name}-arm', s * 0.02, s * 0.3, mat=clay('#d9d4cc'),
                     loc=(-s * 0.3, 0, s * 0.98), rot=(0, 90, 0))
    pouch = c.slab(f'{name}-pouch', s * 0.34, s * 0.46, s * 0.1, s * 0.08, edge=s * 0.04,
                   mat=clear(f'{name}-pm', '#c8daef', 0.55),
                   loc=(0, s * 0.05, s * 0.72), rot=(90, 0, 0))
    fluid = c.slab(f'{name}-fluid', s * 0.27, s * 0.28, s * 0.07, s * 0.06, edge=s * 0.03,
                   mat=clay('#79cfc7'), loc=(0, s * 0.035, s * 0.66), rot=(90, 0, 0))
    tab = c.slab(f'{name}-tab', s * 0.08, s * 0.08, s * 0.02, s * 0.03, mat=clay('#d9d4cc'),
                 loc=(0, 0.01 * s, s * 0.97), rot=(90, 0, 0))
    chamber = c.cylinder(f'{name}-ch', s * 0.045, s * 0.12, mat=clay('#d5f2ee'),
                         loc=(0, 0, s * 0.38), edge=s * 0.01)
    line = c.tube(f'{name}-line', [(0, 0, s * 0.38), (0, 0, s * 0.2), (s * 0.15, -s * 0.1, s * 0.08),
                                   (s * 0.35, -s * 0.05, s * 0.03)], s * 0.018, mat=clay('#98bce1'))
    return group(name, [pole, foot, arm, pouch, fluid, tab, chamber, line], loc, (0, 0, 15))


def pill_bottle(name, s, loc):
    body = c.cylinder(f'{name}-b', s * 0.22, s * 0.45, mat=clay('#fecaa8'), edge=s * 0.04)
    label = c.cylinder(f'{name}-l', s * 0.225, s * 0.2, mat=clay('#79cfc7'), loc=(0, 0, s * 0.12))
    cap = c.cylinder(f'{name}-c', s * 0.24, s * 0.14, mat=clay('#359d98'), loc=(0, 0, s * 0.44),
                     edge=s * 0.03)
    return group(name, [body, label, cap], loc)


def heart_icon(name, s, loc):
    return L.heart(name, s * 0.6, loc=(loc[0], loc[1], loc[2] + s * 0.3), rot=(80, 0, 0))


# Icons stand in a 1.1 x 0.8 tray; at this size they rise well above its rim.
ICON_SIZE = 0.95

ICONS = {
    'spine': spine, 'bone': bone, 'knee': knee, 'shoe': shoe, 'brain': brain,
    'head-speech': head_speech, 'mask': mask, 'iv-bag': iv_bag, 'heart': heart_icon,
    'pill-bottle': pill_bottle,
}


# --------------------------------------------------------------------------- scenes

def scene_glass(variant, model):
    ai_glass('glass', variant, model, loc=(-0.35, 0, 1.55), rot=(0, 0, 0))
    c.shadow_catcher()
    c.camera(loc=(0.3, -4.6, 1.5), target=(0.15, 0, 1.0), lens=60)
    L.lights()
    return 1.0


def scene_icon(kind):
    L.tray('tray', glow=0.0, loc=(0, 0, 0))
    ICONS[kind](kind, ICON_SIZE, (0, 0, 0.1))
    c.shadow_catcher()
    # the routing scene's angle, closer
    c.camera(loc=(0.12, -2.3, 1.45), target=(0, 0, 0.38), lens=50)
    L.lights()
    return 1.0


def scene_routing(icons):
    """b1 with the AI glass in place of the plain lens."""
    c.intake_form(L.FORM(), loc=(-2.3, 0.1, 0.9), rot=(90, 0, 28), w=0.85, h=1.2)
    ai_glass('glass', GLASS, 'teal', loc=(-1.0, 0.0, 1.05), rot=(0, 0, -30), scale=0.85)
    xs = [0.35, 1.6, 2.85]
    ys = [0.75, -0.25, 0.75]
    glows = [0.3, 5.0, 0.3]
    for i, (x, y, g, kind) in enumerate(zip(xs, ys, glows, icons)):
        L.tray(f'tray{i}', glow=g, loc=(x, y, 0))
        ICONS[kind](f'icon{i}', ICON_SIZE, (x, y, 0.1))
    L.beads('path-', L.lerp_pts((-0.55, 0.0, 0.95), (1.45, -0.25, 0.75), 6, lift=0.2), 0.04)
    c.shadow_catcher()
    c.camera(loc=(0.3, -6.9, 3.5), target=(0.25, 0.1, 0.85), lens=38)
    L.lights()
    return 4 / 3


def scene_look_first():
    for i in range(5):
        L.plain_card(f'card{i}', 1.1, 1.5, loc=(0.06 * (i % 2) - 0.1, -0.05 * i - 0.2, 0.055 * i),
                     rot=(0, 0, -8 + 4 * i))
    lifted = c.intake_form(L.FORM(), loc=(0.3, 0.2, 1.0), rot=(16, -8, 12), w=1.0, h=1.4)
    f = L.flag('flag', (0.38, 0.62, 0.05), height=0.7)
    f.parent = lifted
    ai_glass('glass', GLASS, 'teal', loc=(-0.75, -0.55, 1.35), rot=(0, 0, 25), scale=0.7)
    c.shadow_catcher()
    c.camera(loc=(1.4, -5.6, 2.9), target=(0.0, 0.0, 0.75), lens=42)
    L.lights()
    return 1.0


def scene_unsure():
    L.tray('tray', 1.4, 1.0, glow=0.7, glow_color='#fecaa8', loc=(0.2, 0.1, 0))
    L.plain_card('card', 0.8, 1.1, color='#c8daef', loc=(0.3, 0.1, 0.1), rot=(0, 0, 12))
    L.question_mark('q', 0.6, color='#fecaa8', loc=(0.75, 0.2, 0.75), rot=(80, 0, -8))
    ai_glass('glass', GLASS, 'teal', loc=(-1.0, -0.4, 1.15), rot=(-10, 0, 25), scale=0.65)
    c.shadow_catcher()
    c.camera(loc=(1.0, -5.4, 3.0), target=(-0.05, 0.0, 0.6), lens=44)
    L.lights()
    return 1.0


def patient_row(name, y, w=2.6, accent='#d9d4cc'):
    row = c.slab(name, w, 0.5, 0.05, 0.12, edge=0.01, mat=clay('#fbfaf7'), loc=(0, y, 0.08))
    parts = [
        c.cylinder(f'{name}-av', 0.15, 0.03, mat=clay('#c8daef'), loc=(w / 2 - 0.3, 0, 0.05)),
        c.slab(f'{name}-t1', 1.0, 0.09, 0.02, 0.045, mat=clay('#d9d4cc'),
               loc=(w / 2 - 0.55 - 0.5, 0.08, 0.05)),
        c.slab(f'{name}-t2', 0.6, 0.07, 0.02, 0.035, mat=clay('#e3ded6'),
               loc=(w / 2 - 0.55 - 0.3, -0.1, 0.05)),
        c.slab(f'{name}-tag', 0.42, 0.14, 0.025, 0.07, mat=clay(accent),
               loc=(-w / 2 + 0.35, 0, 0.05)),
    ]
    for p in parts:
        p.parent = row
    return row


def scene_two_glasses_list():
    """A short patient list; a teal glass and a coral glass over different rows."""
    c.slab('panel', 3.0, 3.3, 0.08, 0.18, edge=0.02, mat=clay('#e9e4dc'))
    for i in range(5):
        accent = ['#79cfc7', '#d9d4cc', '#f3aeb1', '#d9d4cc', '#abe4dd'][i]
        patient_row(f'row{i}', 1.2 - i * 0.6, accent=accent)
    ai_glass('glass-teal', GLASS, 'teal', loc=(0.25, 0.55, 0.75), rot=(-62, 0, -12), scale=0.75)
    ai_glass('glass-coral', GLASS, 'coral', loc=(-0.45, -0.75, 0.75), rot=(-62, 0, 14), scale=0.75)
    c.shadow_catcher()
    c.camera(loc=(0.3, -5.4, 5.2), target=(0.0, -0.05, 0.2), lens=44)
    L.lights()
    return 4 / 3


SCENES = {}
for v in ('a', 'b', 'c', 'ac'):
    for m in ('teal', 'coral'):
        SCENES[f'glass-{v}-{m}'] = (lambda v=v, m=m: scene_glass(v, m))
for k in ICONS:
    SCENES[f'icon-{k}'] = (lambda k=k: scene_icon(k))
SCENES['routing-set1'] = lambda: scene_routing(('spine', 'brain', 'mask'))
SCENES['routing-set2'] = lambda: scene_routing(('bone', 'head-speech', 'iv-bag'))
SCENES['look-first'] = scene_look_first
SCENES['unsure'] = scene_unsure
SCENES['two-glasses-list'] = scene_two_glasses_list


def run(name, args, width):
    L._mats.clear()
    c.reset()
    c.world('#f4f1ec', strength=0.45)
    aspect = SCENES[name]()
    args.width = width
    c.setup_render(args, aspect=aspect, exposure=-0.35, look='AgX - Medium High Contrast')
    args.out = os.path.join(c.ART_DIR, '.renders', f'lofi3-{name}.png')
    c.render(args)


def main():
    args = c.parse_args(default_samples=16, extra={'--scene': {'default': 'all'}})
    width = 800 if args.width == 1600 else args.width
    names = list(SCENES) if args.scene == 'all' else args.scene.split(',')
    for n in names:
        # icons are judged small: 400 px is plenty
        run(n, args, 400 if n.startswith('icon-') else width)


if __name__ == '__main__':
    main()
