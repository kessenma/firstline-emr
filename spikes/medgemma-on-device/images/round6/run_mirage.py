# Round 6 spike: Cactus Mirage (51M-parameter vision model, 21.6 MB .cact) on open-licence medical
# images, through the Cactus 4.x engine on this Mac (CPU). Saves the raw JSON and a copy of each image
# with Mirage's boxes, masks (polygons) and labels drawn on it. Also asks one form question per image.
#
#   .venv/bin/python run_mirage.py ../images ../mirage-out
import json, sys, time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

import cactus

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
meta = {m['file']: m for m in json.loads((src / 'images.json').read_text())}

t = time.time()
vision = cactus.Mirage()
load_s = time.time() - t

FORMS = {
    'cxr': {'finding': {'enum': ['normal chest x-ray', 'pneumonia', 'other abnormality']}},
    'vqarad': {'organ': {'enum': ['brain', 'chest', 'abdomen', 'other']}},
    'isic': {'lesion': {'enum': ['benign mole', 'melanoma', 'basal cell carcinoma', 'not a skin lesion']}},
}
COLORS = ['#ff3b30', '#34c759', '#007aff', '#ff9500', '#af52de', '#ffcc00']
summary = {'load_s': round(load_s, 2), 'images': []}
for p in sorted(src.glob('*.jpg')):
    img = Image.open(p).convert('RGB')
    t = time.time()
    res = vision.describe(img, mask_format='polygons', max_objects=8)
    desc_s = time.time() - t
    kind = 'cxr' if p.name.startswith('cxr') else 'vqarad' if p.name.startswith('vqarad') else 'isic'
    t = time.time()
    form = vision.extract(img, FORMS[kind])
    form_s = time.time() - t
    (out / (p.stem + '.json')).write_text(json.dumps({'describe': res, 'extract': form}, indent=1, ensure_ascii=False))

    W, H = img.size
    draw = ImageDraw.Draw(img, 'RGBA')
    font = ImageFont.load_default(size=max(14, W // 40))
    for i, o in enumerate(res.get('objects') or []):
        c = COLORS[i % len(COLORS)]
        mask = o.get('mask')
        polys = mask if isinstance(mask, list) else (mask or {}).get('polygons', []) if isinstance(mask, dict) else []
        for poly in polys or []:
            pts = [(x * W / 1000, y * H / 1000) for x, y in (poly if poly and isinstance(poly[0], (list, tuple)) else zip(poly[::2], poly[1::2]))]
            if len(pts) >= 3:
                draw.polygon(pts, outline=c, fill=c + '40')
        b = o.get('bbox')
        if b and len(b) == 4:
            x0, y0, x1, y1 = b[0] * W / 1000, b[1] * H / 1000, b[2] * W / 1000, b[3] * H / 1000
            draw.rectangle([x0, y0, x1, y1], outline=c, width=max(2, W // 300))
            label = f"{o.get('name', '?')} {o.get('score', 0):.2f}" if isinstance(o.get('score'), (int, float)) else str(o.get('name', '?'))
            draw.text((x0 + 4, max(0, y0 - font.size - 4)), label, fill=c, font=font)
    caption = (res.get('scene') or {}).get('setting') if isinstance(res.get('scene'), dict) else str(res.get('scene'))
    draw.rectangle([0, H - font.size - 12, W, H], fill=(0, 0, 0, 170))
    draw.text((6, H - font.size - 8), f"Mirage: {caption} | form: {json.dumps(form.get('form', form), ensure_ascii=False)[:90]}", fill='white', font=font)
    img.save(out / (p.stem + '-mirage.jpg'), quality=88)
    summary['images'].append({
        'file': p.name, 'truth': {k: v for k, v in meta.get(p.name, {}).items() if k in ('label', 'question', 'answer', 'diagnosis', 'image_type', 'license')},
        'describe_s': round(desc_s, 3), 'extract_s': round(form_s, 3),
        'scene': res.get('scene'), 'objects': [{k: o.get(k) for k in ('name', 'score', 'bbox', 'description')} for o in res.get('objects') or []],
        'text': [t_.get('string') for t_ in res.get('text') or []], 'reasoning': res.get('reasoning'), 'form': form,
    })
    print(p.name, round(desc_s, 2), 's', [o.get('name') for o in res.get('objects') or []], '| form', form.get('form', form), flush=True)
(out / 'summary.json').write_text(json.dumps(summary, indent=1, ensure_ascii=False))
