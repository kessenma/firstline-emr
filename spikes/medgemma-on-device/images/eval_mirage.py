# Round 7: Cactus Mirage outlines on the evaluation set (cactus-compute 4.x, CPU). For every image with a
# ground-truth mask (ISIC 2016 lesions, SLAKE CT/MRI lesions) or box (NIH / SLAKE chest X-rays):
# describe() with polygon masks, default and with a keyword hint; saves raw objects to results/mirage.jsonl.
#
#   ../round6/cactus4/.venv/bin/python eval_mirage.py
import json, time
from pathlib import Path

from PIL import Image

import cactus

R7 = Path(__file__).resolve().parent
SET, OUT = R7 / 'set', R7 / 'results'
HINT = {'skin': ['skin lesion', 'mole'], 'cxr': ['lung opacity', 'heart', 'nodule'], 'ctmri': ['tumor', 'lesion']}

manifest = json.loads((SET / 'manifest.json').read_text())
log = OUT / 'mirage.jsonl'
done = {json.loads(l)['id'] + json.loads(l)['variant'] for l in log.read_text().splitlines()} if log.exists() else set()
t = time.time()
v = cactus.Mirage()
print('load', round(time.time() - t, 2), flush=True)
with log.open('a') as f:
    for m in manifest:
        if not (m.get('mask') or m.get('boxes')): continue
        img = Image.open(SET / m['image']).convert('RGB')
        kind = m['group'].split('-')[0]
        for variant, kw in (('default', None), ('hint', HINT.get(kind))):
            if m['id'] + variant in done: continue
            t = time.time()
            res = v.describe(img, mask_format='polygons', max_objects=8, **({'keywords': kw} if kw else {}))
            s = time.time() - t
            objs = [{k: o.get(k) for k in ('name', 'score', 'bbox', 'mask', 'position')} for o in res.get('objects') or []]
            f.write(json.dumps({'id': m['id'], 'variant': variant, 'seconds': round(s, 3), 'objects': objs,
                                'scene': res.get('scene')}, ensure_ascii=False) + '\n')
            f.flush()
            print(m['id'], variant, round(s, 3), [o['name'] for o in objs][:5], flush=True)
