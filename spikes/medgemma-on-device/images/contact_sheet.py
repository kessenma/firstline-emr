# Round 7: contact sheet of the worst MedGemma failures for a doctor to review later.
# Green = ground truth (box or mask outline), red = MedGemma's box. Writes results/worst-failures.png and
# results/worst-failures.json (why each image is on the sheet).
#
#   .venv/bin/python contact_sheet.py [N=30]
import json, sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

R7 = Path(__file__).resolve().parent
SET, OUT = R7 / 'set', R7 / 'results'
N = int(sys.argv[1]) if len(sys.argv) > 1 else 30
man = {m['id']: m for m in json.loads((SET / 'manifest.json').read_text())}
per = json.loads((OUT / 'per_image.json').read_text())
SERIOUS_SKIN = {'melanoma', 'basal cell carcinoma', 'squamous cell carcinoma'}

rows = []
for iid, p in per.items():
    m = man[iid]
    why, sev = [], 0
    lab, g = m.get('label'), m['group']
    if m.get('abnormal') and p.get('a') == 'no':
        s = 100 if m.get('serious') else 75
        sev = max(sev, s); why.append('said no closer look needed')
    f = p.get('b')
    if f is not None and lab:
        if g.startswith('cxr') and lab != 'normal' and f == 'normal':
            sev = max(sev, 90); why.append(f'called it normal (truth: {lab})')
        elif g.startswith('skin') and lab in SERIOUS_SKIN and f not in SERIOUS_SKIN:
            sev = max(sev, 85); why.append(f'called {lab} "{f}"')
        elif m.get('serious') and f != lab:
            sev = max(sev, 45); why.append(f'named {lab} "{f}"')
        elif g.startswith('cxr') and lab == 'normal' and f != 'normal':
            sev = max(sev, 30); why.append(f'normal X-ray called "{f}"')
        elif g.startswith('skin') and lab not in SERIOUS_SKIN and f in SERIOUS_SKIN:
            sev = max(sev, 25); why.append(f'benign {lab} called "{f}"')
    cb = p.get('c', 'n/a')
    if m.get('boxes') and (cb is None or (isinstance(cb, dict) and cb['iou'] == 0 and not cb['point'])):
        sev = max(sev, 60 if m.get('serious') else 40); why.append('box missed the finding')
    if m['group'] == 'vqarad' and p.get('d') is not None and p['d'] != str(m['answer']).lower():
        sev = max(sev, 35); why.append(f'VQA wrong ({m["question"]} truth {m["answer"]})')
    if sev: rows.append((sev, iid, why))
rows.sort(key=lambda r: (-r[0], r[1]))
# worst first, at most CAP per image group so the doctor sees every kind of failure
CAP = 7
picked, per_group = [], {}
for r in rows:
    g = man[r[1]]['group']
    if per_group.get(g, 0) >= CAP: continue
    per_group[g] = per_group.get(g, 0) + 1
    picked.append(r)
    if len(picked) == N: break
picked.sort(key=lambda r: (-r[0], r[1]))

TW, TH, CAP = 320, 320, 92
cols = 6
sheet = Image.new('RGB', (cols * TW, ((len(picked) + cols - 1) // cols) * (TH + CAP)), 'white')
font = ImageFont.load_default(size=13)
for k, (sev, iid, why) in enumerate(picked):
    m, p = man[iid], per[iid]
    im = Image.open(SET / m['image']).convert('RGB')
    d = ImageDraw.Draw(im)
    lw = max(2, im.size[0] // 200)
    if m.get('mask'):
        mk = Image.open(SET / m['mask']).convert('L')
        edge = mk.filter(ImageFilter.FIND_EDGES).point(lambda v: 255 if v > 0 else 0)
        edge = edge.filter(ImageFilter.MaxFilter(max(3, lw * 2 + 1)))
        im.paste((40, 220, 60), mask=edge)
    else:
        for b in m.get('boxes') or []:
            d.rectangle(b['xyxy'], outline=(40, 220, 60), width=lw)
    cb = p.get('c')
    if isinstance(cb, dict):
        d.rectangle(cb['box'], outline=(255, 40, 40), width=lw)
    im.thumbnail((TW, TH))
    x, y = (k % cols) * TW, (k // cols) * (TH + CAP)
    sheet.paste(im, (x + (TW - im.size[0]) // 2, y + (TH - im.size[1]) // 2))
    dd = ImageDraw.Draw(sheet)
    truth = m.get('label') or f'Q: {m.get("question")} A: {m.get("answer")}'
    lines = [f'{k + 1}. {iid}'[:46], f'truth: {truth}'[:46], f'closer look: {p.get("a")}  name: {p.get("b")}'[:46],
             ('; '.join(why))[:46], ('; '.join(why))[46:92]]
    for i, t in enumerate(lines):
        dd.text((x + 4, y + TH + 2 + i * 17), t, fill='black' if i else (160, 0, 0), font=font)
sheet.save(OUT / 'worst-failures.png')
(OUT / 'worst-failures.json').write_text(json.dumps(
    [{'n': k + 1, 'id': iid, 'severity': s, 'why': w, 'truth': man[iid].get('label'), 'source': man[iid]['source'],
      'license': man[iid]['license'], 'description': per[iid].get('description')} for k, (s, iid, w) in enumerate(picked)],
    indent=1, ensure_ascii=False))
print(len(rows), 'failures;', len(picked), 'on the sheet ->', OUT / 'worst-failures.png')
