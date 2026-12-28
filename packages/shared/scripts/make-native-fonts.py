"""Static Inter / Geist Mono instances for the phone (design-system Phase 6).

fontTools 4 with brotli (any venv):
  python make-native-fonts.py <InterVariable.ttf> <GeistMono[wght].ttf> <outdir>
Sources: rsms/inter v4.1 InterVariable.ttf, google/fonts ofl/geistmono/GeistMono[wght].ttf.
Then copy <outdir>/*.ttf into packages/shared/assets/fonts/native/ and run sync:fonts.

Per instance: instancer (wght, Inter opsz pinned at 14) -> cv05/cv08 baked into cmap (Inter)
-> clean name table (family, style, PostScript name = file name) -> subset to the web files'
unicode ranges with every layout feature kept.
"""

import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

UNICODES = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0100-017F,"
    "U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+FEFF,U+FFFD"
)

INSTANCES = [
    # (source key, family, style, weight, PostScript name)
    ("inter", "Inter", "Regular", 400, "Inter-Regular"),
    ("inter", "Inter", "Medium", 500, "Inter-Medium"),
    ("inter", "Inter", "SemiBold", 600, "Inter-SemiBold"),
    ("inter", "Inter", "Bold", 700, "Inter-Bold"),
    ("mono", "Geist Mono", "Regular", 400, "GeistMono-Regular"),
    ("mono", "Geist Mono", "SemiBold", 600, "GeistMono-SemiBold"),
]

BAKE = {"inter": ["cv05", "cv08"], "mono": []}


def single_subst_map(gsub, tags):
    """glyph -> alternate for every single substitution in the named features."""
    table = gsub.table
    lookup_ids = set()
    for rec in table.FeatureList.FeatureRecord:
        if rec.FeatureTag in tags:
            lookup_ids.update(rec.Feature.LookupListIndex)
    mapping = {}
    for i in sorted(lookup_ids):
        lookup = table.LookupList.Lookup[i]
        for sub in lookup.SubTable:
            if lookup.LookupType == 7:  # extension
                sub = sub.ExtSubTable
            if getattr(sub, "LookupType", lookup.LookupType) != 1:
                raise SystemExit(f"lookup {i} for {tags} is not a single substitution")
            mapping.update(sub.mapping)
    return mapping


def bake_features(font, tags):
    if not tags:
        return {}
    mapping = single_subst_map(font["GSUB"], set(tags))
    changed = {}
    for cmap in font["cmap"].tables:
        if not cmap.isUnicode():
            continue
        for cp, glyph in list(cmap.cmap.items()):
            if glyph in mapping:
                cmap.cmap[cp] = mapping[glyph]
                changed[cp] = (glyph, mapping[glyph])
    return changed


def set_names(font, family, style, weight, ps_name):
    name = font["name"]
    version = name.getDebugName(5) or "Version 1.0"
    copyright_ = name.getDebugName(0) or ""
    keep = {0, 5, 7, 8, 9, 11, 12, 13, 14}
    name.names = [n for n in name.names if n.nameID in keep and n.platformID == 3]
    ribbi = style in ("Regular", "Bold")
    legacy_family = family if ribbi else f"{family} {style}"
    legacy_style = style if ribbi else "Regular"
    full = f"{family} {style}"
    for name_id, value in (
        (1, legacy_family),
        (2, legacy_style),
        (3, f"{version.split(';')[0].replace('Version ', '')};{ps_name}"),
        (4, full),
        (6, ps_name),
    ):
        name.setName(value, name_id, 3, 1, 0x409)
    if not ribbi:
        name.setName(family, 16, 3, 1, 0x409)
        name.setName(style, 17, 3, 1, 0x409)
    if copyright_:
        name.setName(copyright_, 0, 3, 1, 0x409)
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    sel = os2.fsSelection & ~((1 << 0) | (1 << 5) | (1 << 6))
    if style == "Regular":
        sel |= 1 << 6
    elif style == "Bold":
        sel |= 1 << 5
    os2.fsSelection = sel
    head = font["head"]
    head.macStyle = (head.macStyle & ~1) | (1 if style == "Bold" else 0)
    for tag in ("STAT",):
        if tag in font:
            del font[tag]


def make(src_path, key, family, style, weight, ps_name, outdir):
    font = TTFont(src_path)
    axes = {a.axisTag: a for a in font["fvar"].axes}
    location = {"wght": weight}
    if "opsz" in axes:
        location["opsz"] = 14
    font = instancer.instantiateVariableFont(font, location)
    changed = bake_features(font, BAKE[key])
    set_names(font, family, style, weight, ps_name)
    options = subset.Options()
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = [0x409]
    options.notdef_outline = True
    options.glyph_names = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=subset.parse_unicodes(UNICODES))
    subsetter.subset(font)
    out = os.path.join(outdir, f"{ps_name}.ttf")
    # Same input, same bytes: keep the source's head dates instead of "now".
    font.recalcTimestamp = False
    font.save(out)
    return out, changed


def main():
    inter, mono, outdir = sys.argv[1:4]
    os.makedirs(outdir, exist_ok=True)
    sources = {"inter": inter, "mono": mono}
    for key, family, style, weight, ps_name in INSTANCES:
        out, changed = make(sources[key], key, family, style, weight, ps_name, outdir)
        check = TTFont(out)
        names = {i: check["name"].getDebugName(i) for i in (1, 2, 4, 6, 16, 17)}
        best = check.getBestCmap()
        print(
            f"{os.path.basename(out)}: {os.path.getsize(out)} bytes, weight "
            f"{check['OS/2'].usWeightClass}, names {names}, l->{best.get(ord('l'))} "
            f"I->{best.get(ord('I'))} baked {len(changed)} code points"
        )
        if changed:
            sample = sorted(changed.items())[:12]
            print("   e.g. " + ", ".join(f"U+{cp:04X} {a}->{b}" for cp, (a, b) in sample))


if __name__ == "__main__":
    main()
