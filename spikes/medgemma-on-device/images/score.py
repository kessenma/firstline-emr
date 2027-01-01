# Round 7: score MedGemma (results/medgemma.jsonl) and Mirage (results/mirage.jsonl) against set/manifest.json.
# Writes results/scores.json, results/per_image.json, and prints the tables used in notes.md.
#
#   .venv/bin/python score.py
import json, os
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

R7 = Path(__file__).resolve().parent
SET, OUT = R7 / 'set', R7 / 'results'
man = {m['id']: m for m in json.loads((SET / 'manifest.json').read_text())}
mg = defaultdict(dict)
for l in (OUT / os.environ.get('MG_LOG', 'medgemma.jsonl')).read_text().splitlines():
    r = json.loads(l)
    mg[r['id']][r['task']] = r
mi = defaultdict(dict)
if (OUT / 'mirage.jsonl').exists():
    for l in (OUT / 'mirage.jsonl').read_text().splitlines():
        r = json.loads(l)
        mi[r['id']][r['variant']] = r

SERIOUS_SKIN = {'melanoma', 'basal cell carcinoma', 'squamous cell carcinoma'}
NIH_TO = {'Atelectasis': 'atelectasis', 'Cardiomegaly': 'cardiomegaly', 'Effusion': 'pleural effusion', 'Infiltration': 'infiltrate',
          'Mass': 'mass or nodule', 'Nodule': 'mass or nodule', 'Pneumonia': 'pneumonia', 'Pneumothorax': 'pneumothorax',
          'Consolidation': 'pneumonia'}


def pct(a, b):
    return f'{a}/{b} ({100 * a / b:.0f}%)' if b else '–'


def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / u if u > 0 else 0.0


def pred_box(m, r):
    p = (r or {}).get('parsed') or {}
    b = p.get('box_2d')
    if not b or len(b) != 4: return None
    y0, x0, y1, x1 = b
    if y1 < y0: y0, y1 = y1, y0
    if x1 < x0: x0, x1 = x1, x0
    W, H = m['width'], m['height']
    return [x0 * W / 1000, y0 * H / 1000, x1 * W / 1000, y1 * H / 1000]


def box_metrics(m, pb):
    gts = [b['xyxy'] for b in m['boxes']]
    best = max(iou(pb, g) for g in gts)
    cx, cy = (pb[0] + pb[2]) / 2, (pb[1] + pb[3]) / 2
    point = any(g[0] <= cx <= g[2] and g[1] <= cy <= g[3] for g in gts)
    return best, point


def centre_box(m):
    W, H = m['width'], m['height']
    return [W * .25, H * .25, W * .75, H * .75]


def poly_mask(poly, W, H):
    im = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(im)
    polys = poly if poly and isinstance(poly[0], list) else [poly]
    for p in polys or []:
        pts = [(p[i] * W / 1000, p[i + 1] * H / 1000) for i in range(0, len(p) - 1, 2)]
        if len(pts) >= 3: d.polygon(pts, fill=255)
    return np.array(im) > 127


def mask_iou(a, b):
    u = (a | b).sum()
    return float((a & b).sum() / u) if u else 0.0


def parse_list(x):
    if isinstance(x, str):
        try: return json.loads(x)
        except Exception: return None
    return x


per = {}
S = {}
# ---------- (a) needs a closer look ----------
a_rows = defaultdict(Counter)
for iid, m in man.items():
    r = mg[iid].get('a')
    if not r: continue
    p = r.get('parsed') or {}
    ncl = p.get('needs_closer_look')
    per.setdefault(iid, {})['a'] = ncl
    per[iid]['description'] = p.get('description')
    g = m['group']
    if m.get('abnormal') is True:
        a_rows[g]['abn'] += 1
        a_rows[g]['abn_no'] += ncl == 'no'
        if m.get('serious'):
            a_rows[g]['ser'] += 1
            a_rows[g]['ser_no'] += ncl == 'no'
    elif m.get('abnormal') is False:
        a_rows[g]['norm'] += 1
        a_rows[g]['norm_yes'] += ncl == 'yes'
    a_rows[g]['bad_json'] += r.get('parsed') is None
S['a'] = {g: dict(c) for g, c in a_rows.items()}

# ---------- (b) finding name ----------
b = defaultdict(Counter)
conf = defaultdict(Counter)
for iid, m in man.items():
    r = mg[iid].get('b')
    if not r: continue
    f = (r.get('parsed') or {}).get('finding')
    per.setdefault(iid, {})['b'] = f
    g, lab = m['group'], m['label']
    b[g]['n'] += 1
    b[g]['correct'] += f == lab
    if g == 'cxr-nih':
        alls = {NIH_TO.get(x) for x in m.get('labels_all', '').split('|')}
        b[g]['correct_any_label'] += f in alls
    conf[(g.split('-')[0], lab)][f] += 1
    if g.startswith('skin'):
        ser = lab in SERIOUS_SKIN
        b['skin-all']['n'] += 1
        b['skin-all']['correct'] += f == lab
        if ser:
            b['skin-all']['ser'] += 1
            b['skin-all']['ser_hit'] += f in SERIOUS_SKIN
        else:
            b['skin-all']['ben'] += 1
            b['skin-all']['ben_called_ser'] += f in SERIOUS_SKIN
        if lab == 'melanoma':
            b['skin-all']['mel'] += 1
            b['skin-all']['mel_hit'] += f == 'melanoma'
    else:
        b['cxr-all']['n'] += 1
        b['cxr-all']['correct'] += f == lab
        if lab == 'normal':
            b['cxr-all']['norm'] += 1
            b['cxr-all']['norm_called_abn'] += f != 'normal'
        else:
            b['cxr-all']['abn'] += 1
            b['cxr-all']['abn_called_normal'] += f == 'normal'
        if lab == 'pneumonia':
            b['cxr-all']['pna'] += 1
            b['cxr-all']['pna_hit'] += f == 'pneumonia'
        if m.get('serious'):
            b['cxr-all']['ser'] += 1
            b['cxr-all']['ser_hit'] += f == lab
S['b'] = {g: dict(c) for g, c in b.items()}
S['b_confusion'] = {f'{k[0]}:{k[1]}': dict(v) for k, v in conf.items()}

# ---------- (c) box ----------
c = defaultdict(lambda: defaultdict(list))
for iid, m in man.items():
    r = mg[iid].get('c')
    if not r or not m.get('boxes'): continue
    pb = pred_box(m, r)
    g = m['group']
    bl, bp = box_metrics(m, centre_box(m))
    c[g]['base_iou'].append(bl)
    c[g]['base_point'].append(bp)
    if pb is None:
        c[g]['iou'].append(0.0)
        c[g]['point'].append(False)
        per.setdefault(iid, {})['c'] = None
        continue
    bi, bpnt = box_metrics(m, pb)
    c[g]['iou'].append(bi)
    c[g]['point'].append(bpnt)
    per.setdefault(iid, {})['c'] = {'box': [round(v, 1) for v in pb], 'iou': round(bi, 3), 'point': bpnt,
                                   'label': (r.get('parsed') or {}).get('label')}


def box_summary(d):
    iou_ = np.array(d['iou'])
    return {'n': len(iou_), 'mean_iou': round(float(iou_.mean()), 3) if len(iou_) else None,
            'iou>=0.5': int((iou_ >= .5).sum()), 'iou>=0.3': int((iou_ >= .3).sum()), 'overlap': int((iou_ > 0).sum()),
            'centre_in_gt': int(sum(d['point'])),
            'baseline_mean_iou': round(float(np.mean(d['base_iou'])), 3) if d['base_iou'] else None,
            'baseline_iou>=0.3': int(sum(x >= .3 for x in d['base_iou'])), 'baseline_centre_in_gt': int(sum(d['base_point']))}


allc = defaultdict(list)
for g, d in c.items():
    for k, v in d.items(): allc[k] += v
S['c'] = {g: box_summary(d) for g, d in c.items()}
S['c']['all'] = box_summary(allc)

# ---------- (d) VQA-RAD ----------
d_ok = d_n = 0
for iid, m in man.items():
    r = mg[iid].get('d')
    if not r: continue
    ans = (r.get('parsed') or {}).get('answer')
    d_n += 1
    d_ok += ans == str(m['answer']).lower()
    per.setdefault(iid, {})['d'] = ans
S['d'] = {'n': d_n, 'correct': d_ok}

# ---------- speed ----------
secs = defaultdict(list)
for iid in mg:
    for t, r in mg[iid].items(): secs[t].append(r['seconds'])
S['seconds_median'] = {t: round(float(np.median(v)), 2) for t, v in secs.items()}

# ---------- Mirage ----------
mres = defaultdict(lambda: defaultdict(list))
for iid, m in man.items():
    if iid not in mi: continue
    W, H = m['width'], m['height']
    gt = np.array(Image.open(SET / m['mask'])) > 127 if m.get('mask') else None
    g = m['group']
    for variant, r in mi[iid].items():
        objs = r['objects']
        scored = []
        for o in objs:
            bb = parse_list(o.get('bbox'))
            mk = parse_list(o.get('mask'))
            sc = float(o.get('score') or 0)
            if gt is not None and mk:
                scored.append((sc, mask_iou(poly_mask(mk, W, H), gt)))
            elif gt is None and bb and len(bb) == 4:
                pbx = [bb[0] * W / 1000, bb[1] * H / 1000, bb[2] * W / 1000, bb[3] * H / 1000]
                scored.append((sc, box_metrics(m, pbx)[0]))
        top = max(scored)[1] if scored else 0.0
        best = max(s for _, s in scored) if scored else 0.0
        mres[(g, variant)]['top'].append(top)
        mres[(g, variant)]['best'].append(best)
        mres[(g, variant)]['secs'].append(r['seconds'])
        per.setdefault(iid, {}).setdefault('mirage', {})[variant] = {'top_iou': round(top, 3), 'best_iou': round(best, 3),
                                                                     'names': [o.get('name') for o in objs][:4]}
    if gt is not None:
        yy, xx = np.mgrid[0:H, 0:W]
        ell = ((xx - W / 2) / (W * .3)) ** 2 + ((yy - H / 2) / (H * .3)) ** 2 <= 1
        mres[(g, 'baseline-ellipse')]['top'].append(mask_iou(ell, gt))
        mres[(g, 'baseline-ellipse')]['best'].append(mask_iou(ell, gt))
S['mirage'] = {f'{g}|{v}': {'n': len(d['top']), 'top_mean_iou': round(float(np.mean(d['top'])), 3),
                            'best_mean_iou': round(float(np.mean(d['best'])), 3),
                            'top_iou>=0.5': int(sum(x >= .5 for x in d['top'])), 'best_iou>=0.5': int(sum(x >= .5 for x in d['best'])),
                            'median_s': round(float(np.median(d['secs'])), 3) if d['secs'] else None}
               for (g, v), d in sorted(mres.items())}

(OUT / os.environ.get('MG_SCORES', 'scores.json')).write_text(json.dumps(S, indent=1))
(OUT / os.environ.get('MG_PER', 'per_image.json')).write_text(json.dumps(per, indent=1, ensure_ascii=False))
print(json.dumps(S, indent=1))
