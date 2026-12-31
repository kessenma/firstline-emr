"""Article header for medgemma-vs-falcon-arabic, direction (a): soft clay.

Two small reading machines, one teal and one coral, lean over the same intake form and light
it from either side: two models reading one Arabic form. Matte pastel clay on a transparent
background, so it sits on both the light and the dark theme.

    blender -b -P art/article-two-readers.py -- --width 1600
"""

import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _common as c  # noqa: E402


def clay(name, color, rough=0.62, **kw):
    return c.material(name, color, rough=rough, sss=0.05, sheen=0.15, **kw)


def reader(name, base, head, target, body, accent, glow_hex, light_hex):
    """A desk-lamp-like reader: round base, a bent arm, a head that points at the target with a
    glowing ring underneath, and a spot light of its own colour."""
    bx, by = base
    c.cylinder(f'{name}-base', 0.38, 0.14, mat=body, loc=(bx, by, 0), edge=0.05)
    c.cylinder(f'{name}-base-top', 0.22, 0.05, mat=accent, loc=(bx, by, 0.14), edge=0.02)
    hx, hy, hz = head
    elbow = (bx + (hx - bx) * 0.3, by + (hy - by) * 0.3, hz + 0.35)
    c.tube(f'{name}-arm', [(bx, by, 0.15), (bx, by, 0.8), elbow,
                           (hx - (hx - bx) * 0.12, hy, hz + 0.3), (hx, hy, hz + 0.12)],
           0.055, mat=body)

    # Head: a rounded cylinder aimed at the target.
    d = Vector(target) - Vector(head)
    rot = d.to_track_quat('-Z', 'Y').to_euler()
    head_o = c.cylinder(f'{name}-head', 0.34, 0.24, mat=accent, edge=0.07)
    ring = c.cylinder(f'{name}-ring', 0.24, 0.02, mat=clay(f'{name}-glow', glow_hex,
                                                            emission=glow_hex,
                                                            emission_strength=4.0),
                      loc=(0, 0, -0.012), edge=0.008)
    lens = c.cylinder(f'{name}-lens', 0.18, 0.03, mat=c.material(f'{name}-lens', '#ffffff',
                                                                   rough=0.05, transmission=1.0),
                      loc=(0, 0, -0.03), edge=0.01)
    ring.parent = head_o
    lens.parent = head_o
    # cylinders are built base-down; flip so the ring faces the target
    head_o.location = head
    head_o.rotation_euler = rot
    head_o.rotation_mode = 'XYZ'

    light = c.bpy.data.lights.new(f'{name}-spot', 'SPOT')
    light.energy = 420
    light.spot_size = math.radians(38)
    light.spot_blend = 0.8
    light.shadow_soft_size = 0.15
    light.color = c.hex_rgba(light_hex)[:3]
    lo = c.bpy.data.objects.new(f'{name}-spot', light)
    c.bpy.context.scene.collection.objects.link(lo)
    lo.location = Vector(head) + d.normalized() * 0.1
    c.look_at(lo, target)


def main():
    args = c.parse_args(default_samples=96)
    c.reset()
    c.setup_render(args, aspect=2.0, exposure=-0.4, look='AgX - Medium High Contrast')
    c.world('#f4f1ec', strength=0.4)

    mats = {
        'paper': clay('paper', '#fbfaf7'),
        'accent': clay('accent', '#4db4ad'),
        'line': clay('line', '#d9d4cc'),
        'field': clay('field', '#abe4dd'),
        'button': clay('button', '#359d98'),
    }
    # One form, lying flat in the middle (three fields, rows right-aligned as Arabic reads).
    c.intake_form(mats, loc=(0.0, 0.05, 0.0), rot=(0, 0, 6), w=1.45, h=1.95, fields=3,
                  thick=0.06)

    teal_body = clay('teal-body', '#79cfc7')
    teal_acc = clay('teal-acc', '#359d98')
    coral_body = clay('coral-body', '#f3aeb1')
    coral_acc = clay('coral-acc', '#ea7f83')
    reader('reader-teal', base=(-1.85, 0.6), head=(-0.72, 0.3, 1.05), target=(-0.15, 0.05, 0.05),
           body=teal_body, accent=teal_acc, glow_hex='#abe4dd', light_hex='#bfeee8')
    reader('reader-coral', base=(1.85, 0.8), head=(0.72, 0.45, 1.05), target=(0.15, 0.0, 0.05),
           body=coral_body, accent=coral_acc, glow_hex='#fecaa8', light_hex='#ffe2cf')

    # A few beads for rhythm.
    c.sphere('bead-1', 0.13, mat=clay('b1', '#98bce1'), loc=(-1.55, -0.95, 0.13))
    c.sphere('bead-2', 0.09, mat=clay('b2', '#fecaa8'), loc=(1.45, -1.05, 0.09))
    c.sphere('bead-3', 0.07, mat=clay('b3', '#79cfc7'), loc=(-0.95, 1.35, 0.07))

    c.shadow_catcher()
    c.camera(loc=(0.5, -6.2, 4.4), target=(0.0, 0.3, 0.45), lens=46)
    c.area_light('key', (-3.0, -4.0, 6.5), (0, 0, 0), energy=380, size=6.0, color='#fff6ec')
    c.area_light('fill', (4.0, -3.0, 3.0), (0, 0, 0), energy=160, size=6.0, color='#eaf4ff')
    c.area_light('rim', (0.0, 5.0, 4.0), (0, 0, 0), energy=260, size=4.0)
    c.render(args)


main()
