"""Index hero, direction (b): clinical glass.

Frosted acrylic and tinted glass in Firstline's teal and navy on a white plinth: a phone, an
intake form standing in front of it, a heart-trace line, a glass capsule. Transparent
background around the plinth, so it sits on both the light and the dark theme.

    blender -b -P art/hero-glass.py -- --width 1600
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _common as c  # noqa: E402


def main():
    args = c.parse_args(default_samples=160)
    c.reset()
    c.setup_render(args, aspect=2.0, exposure=-0.2, look='AgX - Medium High Contrast')
    c.world('#eef3f5', strength=0.6)

    plinth_m = c.material('plinth', '#e9eceb', rough=0.45)
    acrylic_teal = c.material('acrylic-teal', '#79cfc7', rough=0.1, transmission=1.0, ior=1.49)
    frosted = c.material('frosted', '#f2fbfa', rough=0.3, transmission=1.0, ior=1.49)
    block = c.material('block', '#f2fbfa', rough=0.04, transmission=1.0, ior=1.49)
    glass = c.material('glass', '#ffffff', rough=0.02, transmission=1.0, ior=1.5)
    navy = c.material('navy', '#2a3867', rough=0.35, coat=0.6)
    screen = c.material('screen', '#d5f2ee', rough=0.4, emission='#abe4dd', emission_strength=0.5)
    teal = c.material('teal', '#359d98', rough=0.3, coat=0.5)
    teal_light = c.material('teal-light', '#79cfc7', rough=0.35, coat=0.3)
    glow = c.material('glow', '#359d98', rough=0.3, emission='#4db4ad', emission_strength=3.0)
    line = c.material('line', '#98bce1', rough=0.35)
    chrome = c.material('chrome', '#e6e8ea', rough=0.12, metallic=1.0)

    top = 0.18
    c.cylinder('plinth', 2.35, top, mat=plinth_m, loc=(0, 0, 0), edge=0.04, verts=96)

    # Phone: navy body, softly lit screen, standing a little turned.
    phone = c.slab('phone', 1.0, 2.0, 0.09, 0.16, edge=0.03, mat=navy)
    face = c.slab('phone-face', 0.9, 1.9, 0.02, 0.12, edge=0.006, mat=screen, loc=(0, 0, 0.09))
    face.parent = phone
    phone.location = (-0.55, 0.45, top + 1.0)
    phone.rotation_euler = (math.radians(82), 0, math.radians(16))

    # Intake form: a frosted acrylic sheet in front of the phone, rows as solid bars.
    mats = {'paper': frosted, 'accent': teal, 'line': line, 'field': teal_light, 'button': navy}
    c.intake_form(mats, loc=(0.05, -0.35, top + 0.88), rot=(86, 0, 8), w=0.95, h=1.4,
                  thick=0.06)
    c.cylinder('stand', 0.3, 0.05, mat=chrome, loc=(0.08, -0.33, top), edge=0.02)

    # Heart trace set in a clear acrylic block, right of the phone.
    bx, by = 1.25, 0.25
    c.slab('block', 1.15, 0.95, 0.22, 0.06, edge=0.02, mat=block, loc=(bx, by + 0.11, top),
           rot=(90, 0, -12))
    pts = []
    for x, z in [(-0.42, 0.45), (-0.15, 0.45), (-0.06, 0.34), (0.03, 0.75), (0.12, 0.2),
                 (0.2, 0.45), (0.42, 0.45)]:
        a = math.radians(-12)
        pts.append((bx + x * math.cos(a), by + x * math.sin(a), top + z))
    cu = c.tube('trace', pts, 0.025, mat=glow)
    cu.data.splines[0].order_u = 2  # straight segments, like a monitor trace

    # Glass capsule and spheres on the plinth.
    c.capsule('capsule', 0.15, 0.7, glass, acrylic_teal, loc=(1.0, -1.05, top + 0.15),
              rot=(0, 0, -20))
    c.sphere('orb', 0.26, mat=glass, loc=(-1.6, -0.6, top + 0.26))
    c.sphere('orb-2', 0.13, mat=acrylic_teal, loc=(-1.05, -1.3, top + 0.13))

    c.shadow_catcher()
    c.camera(loc=(1.6, -9.6, 4.4), target=(0.1, 0.0, 0.7), lens=48)
    c.area_light('key', (-4.0, -4.0, 6.0), (0, 0, 0.8), energy=1200, size=5.0)
    c.area_light('fill', (5.0, -3.0, 2.5), (0, 0, 0.8), energy=350, size=6.0, color='#eaf4ff')
    c.area_light('rim', (0.5, 5.0, 4.5), (0, 0, 0.8), energy=900, size=3.0)
    c.render(args)


main()
