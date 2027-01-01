"""Index hero, direction (a): soft clay.

A phone showing a short intake form, a pill bottle, two capsules and a stethoscope, in matte
pastel "clay" on a transparent background (soft contact shadows only), so it sits on both the
light and the dark theme.

    blender -b -P art/hero-clay.py -- --width 1600
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _common as c  # noqa: E402


def clay(name, color, rough=0.62):
    # A touch of subsurface and sheen keeps the matte surfaces from looking like plastic.
    return c.material(name, color, rough=rough, sss=0.05, sheen=0.15)


def main():
    args = c.parse_args(default_samples=96)
    c.reset()
    c.setup_render(args, aspect=2.0, exposure=-0.35, look='AgX - Medium High Contrast')
    c.world('#f4f1ec', strength=0.45)

    mats = {
        'phone': clay('phone', '#98bce1'),
        'screen': clay('screen', '#2a3867', rough=0.4),
        'paper': clay('paper', '#fbfaf7'),
        'teal': clay('teal', '#4db4ad'),
        'accent': clay('accent', '#4db4ad'),
        'line': clay('line', '#d9d4cc'),
        'field': clay('field', '#abe4dd'),
        'button': clay('button', '#359d98'),
        'bottle': clay('bottle', '#fecaa8'),
        'label': clay('label', '#79cfc7'),
        'cap': clay('cap', '#359d98', rough=0.55),
        'pink': clay('pink', '#f3aeb1'),
        'cream': clay('cream', '#fbfaf7'),
        'blue': clay('blue', '#4f8ec9'),
        'steth': clay('steth', '#5eaab2', rough=0.5),
        'metal': c.material('metal', '#e9e6e1', rough=0.35, metallic=0.6),
    }

    # Phone lying on the table, a little turned.
    phone = c.slab('phone', 1.05, 2.05, 0.11, 0.17, edge=0.035, mat=mats['phone'])
    screen = c.slab('screen', 0.93, 1.9, 0.012, 0.12, edge=0.004, mat=mats['screen'],
                    loc=(0, 0, 0.11))
    screen.parent = phone
    phone.location = (-0.55, 0.15, 0)
    phone.rotation_euler = (0, 0, math.radians(-16))

    # The form card floats just above the screen and casts a soft shadow on it.
    c.intake_form(mats, loc=(-0.25, 0.3, 0.55), rot=(8, -6, -6), w=1.0, h=1.45)

    # Pill bottle with a ridged cap.
    c.cylinder('bottle', 0.34, 0.78, mat=mats['bottle'], loc=(1.35, 0.55, 0), edge=0.06)
    c.cylinder('bottle-label', 0.345, 0.32, mat=mats['label'], loc=(1.35, 0.55, 0.2), edge=0.01)
    c.cylinder('bottle-cap', 0.37, 0.24, mat=mats['cap'], loc=(1.35, 0.55, 0.76), edge=0.05)

    # Capsules.
    c.capsule('capsule-1', 0.1, 0.5, mats['pink'], mats['cream'], loc=(0.95, -0.55, 0.1),
              rot=(0, 0, 25))
    c.capsule('capsule-2', 0.1, 0.5, mats['teal'], mats['cream'], loc=(1.55, -0.3, 0.1),
              rot=(0, 0, -50))

    # Stethoscope: chest piece, tubing curling round the front, the Y and two ear tubes.
    chest = (-2.0, -0.85, 0)
    c.cylinder('chest', 0.26, 0.1, mat=mats['metal'], loc=chest, edge=0.03)
    c.cylinder('chest-face', 0.22, 0.02, mat=mats['steth'], loc=(chest[0], chest[1], 0.1),
               edge=0.008)
    c.cylinder('chest-stem', 0.05, 0.22, mat=mats['metal'], loc=(chest[0] + 0.24, chest[1], 0.05),
               rot=(0, 90, 0))
    c.tube('tubing', [
        (chest[0] + 0.45, chest[1], 0.05), (-1.1, -1.15, 0.05), (-0.2, -1.35, 0.05),
        (0.4, -1.1, 0.05), (0.2, -0.85, 0.05), (-0.4, -1.0, 0.05), (-1.3, -0.4, 0.05),
        (-1.75, 0.35, 0.05), (-1.9, 0.75, 0.05),
    ], 0.05, mat=mats['steth'])
    yx, yy = -1.9, 0.78
    c.tube('ear-l', [(yx, yy, 0.05), (-2.25, 1.05, 0.05), (-2.45, 1.45, 0.06), (-2.3, 1.75, 0.07)],
           0.028, mat=mats['metal'])
    c.tube('ear-r', [(yx, yy, 0.05), (-1.65, 1.1, 0.05), (-1.6, 1.5, 0.06), (-1.8, 1.8, 0.07)],
           0.028, mat=mats['metal'])
    c.sphere('tip-l', 0.06, mat=mats['steth'], loc=(-2.3, 1.75, 0.07))
    c.sphere('tip-r', 0.06, mat=mats['steth'], loc=(-1.8, 1.8, 0.07))

    # A few soft beads for rhythm.
    c.sphere('bead-1', 0.16, mat=mats['blue'], loc=(2.3, -0.2, 0.16))
    c.sphere('bead-2', 0.1, mat=mats['pink'], loc=(0.3, 1.45, 0.1))
    c.sphere('bead-3', 0.12, mat=mats['label'], loc=(2.1, 1.35, 0.12))

    c.shadow_catcher()
    c.camera(loc=(2.6, -6.4, 5.4), target=(0.0, 0.2, 0.22), lens=52)
    c.area_light('key', (-3.5, -3.0, 6.0), (0, 0, 0), energy=700, size=6.0, color='#fff6ec')
    c.area_light('fill', (5.0, -2.0, 3.0), (0, 0, 0), energy=250, size=6.0, color='#eaf4ff')
    c.area_light('rim', (1.0, 5.0, 4.0), (0, 0, 0), energy=300, size=4.0)
    c.render(args)


main()
