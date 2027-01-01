"""The MedGemma article's figures, polished (the drafts they came from: art/drafts/).

    blender -b -P art/article-scenes.py -- --scene all            # every scene and layer
    blender -b -P art/article-scenes.py -- --scene routing

Each scene can render several layers with the same camera, for the small CSS animations in
components/ArticleFigures.tsx. A layer is a full-frame transparent PNG, so the layers stack
exactly:

    intake        intake                       bubble, half-way shape, form card (one layer)
    routing       routing, routing-unlit       the middle tray lit / all trays dark
    look-first    look-first, look-first-card  the stack and glass / the lifted card and flag
    unsure        unsure, unsure-mark          the tray and glass / the question mark
    two-models    two-models, two-models-teal, two-models-coral
                                               the patient list / each magnifying glass

Every render also writes art/.renders/<scene>.json: where the animated parts sit in the frame
(0-1 from the top left), which the figure components use to place their overlays.

Needs the lens circuit textures first: node art/drafts/textures.mjs
The shapes come from the draft scripts (art/drafts/lofi.py, lofi3.py); REMAP deepens their
pastels so the images hold up on the white page and the dark page.
"""

import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, 'drafts'))
import _common as c  # noqa: E402
import lofi as L  # noqa: E402
import lofi3 as L3  # noqa: E402

# Deeper values than the drafts: pale clay disappeared on the white page.
L.REMAP.update({
    '#d9d4cc': '#9aa3a8',   # tray rims, form labels
    '#ece8e1': '#c3cacc',   # unlit tray floors
    '#e3ded6': '#aab2b5',
    '#e9e4dc': '#b3bec2',   # patient list panel
    '#abe4dd': '#79cfc7',   # form fields
    '#79cfc7': '#4db4ad',
    '#4db4ad': '#359d98',
    '#359d98': '#277a78',
    '#f7f1e8': '#e3cfae',   # bone
    '#f3aeb1': '#e5777c',   # brain
    '#c8daef': '#7fa8d6',
    '#98bce1': '#4f8ec9',
    '#fecaa8': '#f4a06a',   # unsure peach
})
L3.MODEL.update({
    'teal': ('#277a78', '#79cfc7', '#1e4342'),
    'coral': ('#d9585e', '#f3aeb1', '#75272a'),
})
GLASS = 'c'  # Kyle's pick: the circuit in the lens

clay = L.clay
FORM = L.FORM


# --------------------------------------------------------------------------- layers

def tag(obj, layer):
    """Mark an object (and everything parented to it) as part of a layer."""
    for o in [obj, *obj.children_recursive]:
        o['layer'] = layer
    return obj


def apply_pass(layer, base_hidden=(), base_removed=()):
    """layer None = the base image: parts in base_hidden are invisible to the camera but still
    cast shadows; parts in base_removed are left out. Otherwise only that layer is drawn."""
    for o in bpy.context.scene.objects:
        own = o.get('layer')
        if layer is None:
            if own in base_removed:
                o.hide_render = True
            elif own in base_hidden:
                o.visible_camera = False
        else:
            if o.name == 'shadow-catcher':
                o.hide_render = True
            elif own != layer:
                if own is not None and own != layer and own in base_removed:
                    o.hide_render = True
                else:
                    o.visible_camera = False


def lights():
    c.area_light('key', (-3.5, -4.0, 6.0), (0, 0, 0.3), energy=620, size=6.0, color='#fff6ec')
    c.area_light('fill', (4.5, -3.0, 3.0), (0, 0, 0.3), energy=200, size=6.0, color='#eaf4ff')
    # a strong back light draws a bright edge round each shape, which carries them on the
    # dark page where the contact shadows vanish
    # (no shadows from these: they'd throw grey blobs toward the camera)
    for light in (c.area_light('rim', (0.5, 5.5, 3.5), (0, 0, 0.3), energy=650, size=3.0),
                  c.area_light('rim-2', (-4.5, 3.5, 2.5), (0, 0, 0.3), energy=250, size=3.0,
                               color='#eaf4ff')):
        light.data.use_shadow = False


def frame_point(p):
    """World point to (x, y) in the frame, 0-1 from the top left."""
    scene = bpy.context.scene
    v = world_to_camera_view(scene, scene.camera, Vector(p))
    return [round(v.x, 4), round(1 - v.y, 4)]


# --------------------------------------------------------------------------- scenes

def scene_intake():
    """A chat bubble, a half-way shape, the tidy form card, left to right."""
    L.bubble('bubble', 1.35, 0.95, bars=(0.95, 0.55, 0.8), loc=(-1.75, 0.35, 0.95),
             rot=(90, 0, 12))
    L.bubble('half', 1.1, 1.15, color='#abe4dd', bars=(0.5, 0.85, 0.5, 0.85), radius=0.2,
             loc=(-0.05, 0.1, 0.95), rot=(90, 0, 6))
    c.intake_form(FORM(), loc=(1.65, -0.1, 0.95), rot=(90, 0, -4), w=1.05, h=1.45)
    for i, (a, b) in enumerate((((-0.95, 0.25, 0.95), (-0.65, 0.2, 0.95)),
                                ((0.65, 0.0, 0.95), (0.95, -0.05, 0.95)))):
        L.beads(f'trail{i}-', L.lerp_pts(a, b, 3), 0.035)
    c.shadow_catcher()
    c.camera(loc=(0.6, -6.4, 2.4), target=(0.0, 0.05, 0.9), lens=47)
    lights()
    points = {'bubble': (-1.75, 0.35, 0.95), 'half': (-0.05, 0.1, 0.95),
              'card': (1.65, -0.1, 0.95), 'gap1': (-0.8, 0.22, 0.95), 'gap2': (0.8, -0.02, 0.95)}
    return 3 / 2, points, {}


def scene_routing(lit=True):
    """The form passes the AI glass; three trays (spine, brain, anaesthesia mask)."""
    c.intake_form(FORM(), loc=(-2.05, 0.1, 0.9), rot=(90, 0, 28), w=0.85, h=1.2)
    L3.ai_glass('glass', GLASS, 'teal', loc=(-0.9, 0.0, 1.05), rot=(0, 0, -30), scale=0.85)
    xs = [0.35, 1.6, 2.85]
    ys = [0.75, -0.25, 0.75]
    points = {}
    for i, (x, y, kind) in enumerate(zip(xs, ys, ('spine', 'brain', 'mask'))):
        g = 5.0 if (lit and i == 1) else 0.0
        L.tray(f'tray{i}', glow=g, loc=(x, y, 0))
        L3.ICONS[kind](f'icon{i}', L3.ICON_SIZE, (x, y, 0.1))
        points[f'tray{i}'] = (x, y, 0.1)
    L.beads('path-', L.lerp_pts((-0.55, 0.0, 0.95), (1.45, -0.25, 0.75), 6, lift=0.2), 0.04)
    c.shadow_catcher()
    c.camera(loc=(0.3, -6.9, 3.5), target=(0.35, 0.1, 0.75), lens=41)
    lights()
    return 3 / 2, points, {}


def scene_look_first():
    stack = ['#f3aeb1', '#c3cacc', '#79cfc7', '#98bce1', '#c3cacc']  # a pile of other forms
    for i in range(5):
        L.plain_card(f'card{i}', 1.1, 1.5, color=stack[i],
                     loc=(0.06 * (i % 2) - 0.1, -0.05 * i - 0.2, 0.055 * i), rot=(0, 0, -8 + 4 * i))
    lifted = c.intake_form(FORM(), loc=(0.3, 0.2, 1.0), rot=(16, -8, 12), w=1.0, h=1.4)
    f = L.flag('flag', (0.38, 0.62, 0.05), height=0.7, color='#da4248')
    f.parent = lifted
    tag(lifted, 'card')
    L3.ai_glass('glass', GLASS, 'teal', loc=(-0.75, -0.55, 1.35), rot=(0, 0, 25), scale=0.7)
    c.shadow_catcher()
    c.camera(loc=(1.4, -5.6, 2.9), target=(-0.1, 0.0, 0.85), lens=56)
    lights()
    points = {'card': (0.3, 0.2, 1.0), 'flag': (0.55, 0.75, 1.75)}
    return 1.0, points, {'card': ('hidden',)}


def scene_unsure():
    L.tray('tray', 1.4, 1.0, glow=0.9, glow_color='#fecaa8', loc=(0.2, 0.1, 0))
    L.plain_card('card', 0.8, 1.1, color='#c8daef', loc=(0.3, 0.1, 0.1), rot=(0, 0, 12))
    q = L.question_mark('q', 0.6, color='#fecaa8', loc=(0.75, 0.2, 0.75), rot=(80, 0, -8))
    tag(q, 'mark')
    L3.ai_glass('glass', GLASS, 'teal', loc=(-1.0, -0.4, 1.15), rot=(-10, 0, 25), scale=0.65)
    c.shadow_catcher()
    c.camera(loc=(1.0, -5.4, 3.0), target=(-0.15, 0.0, 0.62), lens=58)
    lights()
    return 1.0, {'mark': (0.75, 0.2, 1.0)}, {'mark': ('hidden',)}


def patient_row(name, y, w=2.6, accent='#d9d4cc'):
    row = c.slab(name, w, 0.5, 0.06, 0.12, edge=0.012, mat=clay('#fbfaf7'), loc=(0, y, 0.08))
    parts = [
        c.cylinder(f'{name}-av', 0.15, 0.035, mat=clay('#7fa8d6'), loc=(w / 2 - 0.3, 0, 0.06)),
        c.slab(f'{name}-t1', 1.0, 0.1, 0.025, 0.05, mat=clay('#5f6b72'),
               loc=(w / 2 - 0.55 - 0.5, 0.08, 0.06)),
        c.slab(f'{name}-t2', 0.6, 0.08, 0.025, 0.04, mat=clay('#9aa3a8'),
               loc=(w / 2 - 0.55 - 0.3, -0.1, 0.06)),
        c.slab(f'{name}-tag', 0.42, 0.15, 0.03, 0.075, mat=clay(accent),
               loc=(-w / 2 + 0.35, 0, 0.06)),
    ]
    for p in parts:
        p.parent = row
    return row


ROW_Y = [1.2 - i * 0.6 for i in range(5)]


def scene_two_models():
    """A short patient list; a teal glass (MedGemma) and a coral glass (Falcon) over it."""
    c.slab('panel', 3.0, 3.3, 0.08, 0.18, edge=0.02, mat=clay('#e9e4dc'))
    for i in range(5):
        accent = ['#4db4ad', '#9aa3a8', '#e5777c', '#9aa3a8', '#79cfc7'][i]
        patient_row(f'row{i}', ROW_Y[i], accent=accent)
    # final resting places: teal over row 1, coral over row 3 (0 = top)
    tag(L3.ai_glass('glass-teal', GLASS, 'teal', loc=(0.25, ROW_Y[1] - 0.05, 0.75),
                    rot=(-62, 0, -12), scale=0.75), 'teal')
    tag(L3.ai_glass('glass-coral', GLASS, 'coral', loc=(-0.45, ROW_Y[3] - 0.05, 0.75),
                    rot=(-62, 0, 14), scale=0.75), 'coral')
    c.shadow_catcher()
    c.camera(loc=(0.3, -5.4, 5.2), target=(0.0, -0.05, 0.25), lens=54)
    lights()
    points = {f'row{i}': (0.0, y, 0.15) for i, y in enumerate(ROW_Y)}
    points['teal'] = (0.25, ROW_Y[1] - 0.05, 0.75)
    points['coral'] = (-0.45, ROW_Y[3] - 0.05, 0.75)
    return 4 / 3, points, {'teal': ('removed',), 'coral': ('removed',)}


# name -> (builder, [(output name, layer or None), ...])
SCENES = {
    'intake': (scene_intake, [('intake', None)]),
    'routing': (None, [('routing', None), ('routing-unlit', None)]),
    'look-first': (scene_look_first, [('look-first', None), ('look-first-card', 'card')]),
    'unsure': (scene_unsure, [('unsure', None), ('unsure-mark', 'mark')]),
    'two-models': (scene_two_models, [('two-models', None), ('two-models-teal', 'teal'),
                                      ('two-models-coral', 'coral')]),
}


def render_one(scene_name, out_name, layer, args, width):
    L._mats.clear()
    c.reset()
    c.world('#f4f1ec', strength=0.45)
    if scene_name == 'routing':
        aspect, points, parts = scene_routing(lit=out_name == 'routing')
    else:
        aspect, points, parts = SCENES[scene_name][0]()
    hidden = [k for k, v in parts.items() if 'hidden' in v]
    removed = [k for k, v in parts.items() if 'removed' in v]
    apply_pass(layer, base_hidden=hidden, base_removed=removed)
    args.width = width
    c.setup_render(args, aspect=aspect, exposure=-0.3, look='AgX - Medium High Contrast')
    args.out = os.path.join(c.ART_DIR, '.renders', f'{out_name}.png')
    c.render(args)
    if layer is None:
        meta = {k: frame_point(p) for k, p in points.items()}
        meta['aspect'] = aspect
        with open(os.path.join(c.ART_DIR, '.renders', f'{scene_name}.json'), 'w') as f:
            json.dump(meta, f, indent=1)


def main():
    args = c.parse_args(default_samples=128, extra={'--scene': {'default': 'all'}})
    width = args.width
    names = list(SCENES) if args.scene == 'all' else args.scene.split(',')
    for n in names:
        for out_name, layer in SCENES[n][1]:
            render_one(n, out_name, layer, args, width)


main()
