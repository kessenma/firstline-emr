# Round 7: build the ~200-image open evaluation set (permissive licences only, no data-use agreements).
# Everything lands in round7/set/: images resized to max 1024 px (JPEG/PNG), ground-truth masks as PNG
# (same size as the image), and manifest.json with per-image source, licence, labels, boxes (pixel
# xyxy on the stored image) and mask path.
#
#   . ./env.sh && .venv/bin/python build_set.py
import csv, io, json, os, random, re, sys, urllib.parse, urllib.request, zipfile
from collections import Counter, defaultdict
from pathlib import Path

import fsspec
from PIL import Image

R7 = Path(__file__).resolve().parent
DATA, SET = R7 / 'data', R7 / 'set'
(SET / 'img').mkdir(parents=True, exist_ok=True)
(SET / 'mask').mkdir(parents=True, exist_ok=True)
random.seed(7)
UA = {'User-Agent': 'firstline-research/0.1'}
MAX = 1024


def _open(u, timeout):
    import time, urllib.error
    for k in range(8):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=timeout).read()
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503): raise
            time.sleep(10 * (k + 1))
    raise RuntimeError('gave up on ' + u)


def get_json(u):
    return json.loads(_open(u, 120))


def get_bytes(u):
    return _open(u, 180)


def store(img: Image.Image, name: str, mask: Image.Image | None = None, boxes=None):
    """Resize to max MAX px, save; scale boxes (xyxy, original px) and mask the same way."""
    img = img.convert('RGB')
    W, H = img.size
    s = min(1.0, MAX / max(W, H))
    if s < 1:
        img = img.resize((round(W * s), round(H * s)), Image.LANCZOS)
    p = SET / 'img' / (name + '.jpg')
    img.save(p, quality=92)
    out = {'image': str(p.relative_to(SET)), 'width': img.size[0], 'height': img.size[1], 'orig_size': [W, H]}
    if mask is not None:
        m = mask.convert('L').resize(img.size, Image.NEAREST)
        m = m.point(lambda v: 255 if v > 127 else 0)
        mp = SET / 'mask' / (name + '.png')
        m.save(mp)
        out['mask'] = str(mp.relative_to(SET))
    if boxes:
        out['boxes'] = [{'label': b['label'], 'xyxy': [round(v * s, 1) for v in b['xyxy']]} for b in boxes]
    return out


manifest = []
man_path = SET / 'manifest.json'
if man_path.exists():
    manifest = json.loads(man_path.read_text())
have = {m['id'] for m in manifest}


def add(rec):
    manifest.append(rec)
    have.add(rec['id'])
    man_path.write_text(json.dumps(manifest, indent=1, ensure_ascii=False))


def skin_class(dx: str) -> str | None:
    d = (dx or '').lower()
    if 'melanoma' in d: return 'melanoma'
    if 'basal cell' in d: return 'basal cell carcinoma'
    if 'squamous cell' in d: return 'squamous cell carcinoma'
    if 'actinic' in d or 'solar keratosis' in d: return 'actinic keratosis'
    if 'seborrheic' in d or 'seborrhoeic' in d: return 'seborrheic keratosis'
    if 'nevus' in d or 'naevus' in d: return 'naevus'
    return 'other' if d else None


def isic_dx(im):
    cl = (im.get('metadata') or {}).get('clinical') or {}
    return cl.get('diagnosis_3') or cl.get('diagnosis_2') or cl.get('diagnosis_1') or cl.get('diagnosis') or ''


# ---------- 1. ISIC 2016 Part 1 test: CC-0 challenge data with lesion masks ----------
def isic2016(n_mel=28, n_other=32):
    z = zipfile.ZipFile(DATA / 'isic2016' / 'gt.zip')
    masks = {re.search(r'(ISIC_\d+)', n).group(1): n for n in z.namelist() if n.endswith('.png')}
    ids = sorted(masks)
    random.shuffle(ids)
    got = Counter()
    for iid in ids:
        if got['melanoma'] >= n_mel and got['other'] >= n_other: break
        rid = f'isic2016-{iid}'
        if rid in have: got['melanoma' if 'melanoma' in json.dumps([m for m in manifest if m['id'] == rid]) else 'other'] += 1; continue
        im = get_json(f'https://api.isic-archive.com/api/v2/images/{iid}/')
        lic = im.get('copyright_license')
        if lic not in ('CC-0', 'CC-BY'): continue
        cls = skin_class(isic_dx(im))
        if cls is None: continue
        bucket = 'melanoma' if cls == 'melanoma' else 'other'
        if got[bucket] >= (n_mel if bucket == 'melanoma' else n_other): continue
        img = Image.open(io.BytesIO(get_bytes(im['files']['full']['url'])))
        mask = Image.open(io.BytesIO(z.read(masks[iid])))
        rec = {'id': rid, 'group': 'skin-dermoscopy', 'source': f'ISIC Archive {iid}; ISIC 2016 Challenge Part 1 test mask',
               'source_url': f'https://api.isic-archive.com/images/{iid}/', 'license': lic,
               'attribution': im.get('attribution'), 'diagnosis_raw': isic_dx(im), 'label': cls,
               'abnormal': True, 'serious': cls in ('melanoma', 'basal cell carcinoma', 'squamous cell carcinoma')}
        rec.update(store(img, rid, mask=mask))
        # box from mask
        m = Image.open(SET / rec['mask']).getbbox()
        if m: rec['boxes'] = [{'label': 'lesion', 'xyxy': list(m)}]
        add(rec)
        got[bucket] += 1
        print(rid, lic, cls, flush=True)


# ---------- 2. PAD-UFES-20 (smartphone clinical photos) via ISIC collection 406, per-image licence ----------
def padufes(per_class=6):
    classes = ['basal cell carcinoma', 'squamous cell carcinoma', 'melanoma', 'naevus', 'actinic keratosis', 'seborrheic keratosis']
    pool = defaultdict(list)
    u = 'https://api.isic-archive.com/api/v2/images/search/?collections=406&limit=100'
    lic_count = Counter()
    while u:
        r = get_json(u)
        for im in r['results']:
            lic_count[im.get('copyright_license')] += 1
            if im.get('copyright_license') not in ('CC-0', 'CC-BY'): continue
            c = skin_class(isic_dx(im))
            if c in classes: pool[c].append(im)
        u = r.get('next')
    print('PAD-UFES-20 licences in ISIC:', dict(lic_count), {k: len(v) for k, v in pool.items()}, flush=True)
    want = {c: per_class for c in classes}
    want['actinic keratosis'] = want['seborrheic keratosis'] = 4
    want['basal cell carcinoma'] = want['melanoma'] = 8
    for c in classes:
        random.shuffle(pool[c])
        for im in pool[c][:want[c]]:
            iid = im['isic_id']
            rid = f'padufes-{iid}'
            if rid in have: continue
            img = Image.open(io.BytesIO(get_bytes(im['files']['full']['url'])))
            rec = {'id': rid, 'group': 'skin-phone', 'source': f'PAD-UFES-20 via ISIC Archive {iid}',
                   'source_url': f'https://api.isic-archive.com/images/{iid}/', 'license': im.get('copyright_license'),
                   'attribution': im.get('attribution'), 'diagnosis_raw': isic_dx(im), 'label': c,
                   'abnormal': True, 'serious': c in ('melanoma', 'basal cell carcinoma', 'squamous cell carcinoma')}
            rec.update(store(img, rid))
            add(rec)
            print(rid, c, flush=True)
    return dict(lic_count)


# ---------- 3. NIH ChestX-ray14 with its boxes (no restrictions; attribution) ----------
NIH_REPO = 'https://huggingface.co/datasets/alkzar90/NIH-Chest-X-ray-dataset/resolve/main/data'
CXR_MAP = {'Atelectasis': 'atelectasis', 'Cardiomegaly': 'cardiomegaly', 'Effusion': 'pleural effusion',
           'Infiltrate': 'infiltrate', 'Infiltration': 'infiltrate', 'Mass': 'mass or nodule', 'Nodule': 'mass or nodule',
           'Pneumonia': 'pneumonia', 'Pneumothorax': 'pneumothorax'}


def nih(per_class=5):
    entry = DATA / 'nih' / 'Data_Entry_2017_v2020.csv'
    if not entry.exists():
        entry.write_bytes(get_bytes(NIH_REPO + '/Data_Entry_2017_v2020.csv'))
    labels = {r['Image Index']: r['Finding Labels'] for r in csv.DictReader(open(entry))}
    boxes = defaultdict(list)
    for row in csv.reader(open(DATA / 'nih' / 'BBox_List_2017.csv')):
        if row[0] == 'Image Index': continue
        x, y, w, h = map(float, row[2:6])
        boxes[row[0]].append({'label': row[1], 'xyxy': [x, y, x + w, y + h]})
    byclass = defaultdict(list)
    for img, bs in boxes.items():
        byclass[bs[0]['label']].append(img)
    picks = []
    for c, imgs in sorted(byclass.items()):
        imgs = sorted(imgs)
        random.shuffle(imgs)
        picks += imgs[:per_class]
    picks = [p for p in picks if f'nih-{p[:-4]}' not in have]
    if not picks: return
    # map image -> zip by reading each zip's central directory over HTTP range requests
    where = {}
    for k in range(1, 13):
        zurl = f'{NIH_REPO}/images/images_{k:03d}.zip'
        f = fsspec.open(zurl, block_size=2 ** 20).open()
        z = zipfile.ZipFile(f)
        names = {os.path.basename(n): n for n in z.namelist()}
        for p in picks:
            if p in names and p not in where: where[p] = (zurl, names[p])
        for p in [p for p in picks if where.get(p, (None,))[0] == zurl]:
            data = z.read(where[p][1])
            img = Image.open(io.BytesIO(data))
            rid = f'nih-{p[:-4]}'
            main = boxes[p][0]['label']
            rec = {'id': rid, 'group': 'cxr-nih', 'source': f'NIH ChestX-ray14 {p} (images_{k:03d}.zip, BBox_List_2017.csv)',
                   'source_url': 'https://nihcc.app.box.com/v/ChestXray-NIHCC', 'license': 'NIH: no restrictions; attribution required',
                   'labels_all': labels.get(p, ''), 'label': CXR_MAP[main], 'abnormal': True,
                   'serious': CXR_MAP[main] in ('pneumonia', 'pneumothorax', 'pleural effusion', 'mass or nodule')}
            rec.update(store(img, rid, boxes=[{'label': CXR_MAP[b['label']], 'xyxy': b['xyxy']} for b in boxes[p]]))
            add(rec)
            print(rid, main, flush=True)
        f.close()
        if len(where) == len(picks): break


# ---------- 4. Kermany paediatric CXR (CC BY 4.0) via the HF datasets server ----------
def rows(ds, offset, length, cfg=None, split=None):
    if cfg is None:
        sp = get_json(f'https://datasets-server.huggingface.co/splits?dataset={ds}')['splits']
        tests = [s for s in sp if s['split'] == 'test'] or sp
        cfg, split = tests[0]['config'], tests[0]['split']
    q = urllib.parse.urlencode({'dataset': ds, 'config': cfg, 'split': split, 'offset': offset, 'length': length})
    return get_json('https://datasets-server.huggingface.co/rows?' + q), cfg, split


def kermany(per_class=15):
    got = Counter(m['label'] for m in manifest if m['group'] == 'cxr-kermany')
    names = {0: 'normal', 1: 'pneumonia'}
    r, cfg, split = rows('hf-vision/chest-xray-pneumonia', 0, 1)
    info = get_json('https://datasets-server.huggingface.co/info?dataset=hf-vision/chest-xray-pneumonia')
    feats = info['dataset_info'][cfg]['features']['label']
    names = dict(enumerate(feats.get('names', ['NORMAL', 'PNEUMONIA'])))
    total = get_json(f'https://datasets-server.huggingface.co/size?dataset=hf-vision/chest-xray-pneumonia')['size']['splits']
    n = next(s['num_rows'] for s in total if s['split'] == split and s['config'] == cfg)
    offsets = list(range(0, n, 20))
    random.shuffle(offsets)
    for off in offsets:
        if all(got[c] >= per_class for c in ('normal', 'pneumonia')): break
        r, _, _ = rows('hf-vision/chest-xray-pneumonia', off, 20, cfg, split)
        for row in r['rows']:
            lab = names[row['row']['label']].lower()
            if got[lab] >= per_class: continue
            rid = f'kermany-{split}-{row["row_idx"]}'
            if rid in have: continue
            img = Image.open(io.BytesIO(get_bytes(row['row']['image']['src'])))
            rec = {'id': rid, 'group': 'cxr-kermany', 'source': f'hf-vision/chest-xray-pneumonia {split} row {row["row_idx"]} (Kermany et al. 2018)',
                   'source_url': 'https://data.mendeley.com/datasets/rscbjbr9sj/2', 'license': 'CC BY 4.0', 'label': lab,
                   'abnormal': lab != 'normal', 'serious': lab == 'pneumonia'}
            rec.update(store(img, rid))
            add(rec)
            got[lab] += 1
            print(rid, lab, flush=True)
            break  # one per page for spread


# ---------- 5. SLAKE (CC BY 4.0): X-rays with finding boxes, CT/MRI with lesion masks ----------
SLAKE_LESION = {95: 'brain edema', 140: 'brain tumour', 185: 'brain tumour', 150: 'kidney cancer', 175: 'liver cancer', 245: 'lung cancer'}


def slake(n_xray=20, n_lesion=10):
    S = DATA / 'slake'
    qs = json.load(open(S / 'train.json')) + json.load(open(S / 'validation.json')) + json.load(open(S / 'test.json'))
    byimg = {}
    for q in qs:
        byimg.setdefault(q['img_name'], q)
    xr = [n for n, q in byimg.items() if q['modality'] == 'X-Ray']
    ls = []
    for n, q in byimg.items():
        if q['modality'] == 'X-Ray': continue
        det = json.load(open(S / 'imgs' / os.path.dirname(n) / 'detection.json'))
        keys = [list(o)[0] for o in det]
        if any(k in ('Liver Cancer', 'Lung Cancer', 'Brain Enhancing Tumor', 'Brain Non-enhancing Tumor', 'Kidney Cancer') for k in keys):
            ls.append(n)
    random.shuffle(xr)
    random.shuffle(ls)
    for n in xr[:n_xray] + ls[:n_lesion]:
        d = os.path.dirname(n)
        rid = f'slake-{d}'
        if rid in have: continue
        q = byimg[n]
        det = json.load(open(S / 'imgs' / d / 'detection.json'))
        img = Image.open(S / 'imgs' / n)
        if q['modality'] == 'X-Ray':
            bs = [{'label': CXR_MAP.get(list(o)[0], list(o)[0].lower()), 'xyxy': [v[0], v[1], v[0] + v[2], v[1] + v[3]]}
                  for o in det for v in [list(o.values())[0]] if list(o)[0] in CXR_MAP]
            rec = {'id': rid, 'group': 'cxr-slake', 'label': bs[0]['label'], 'abnormal': True,
                   'serious': bs[0]['label'] in ('pneumonia', 'pneumothorax', 'pleural effusion', 'mass or nodule')}
            rec.update(store(img, rid, boxes=bs))
        else:
            m = Image.open(S / 'imgs' / d / 'mask.png').convert('L')
            lesion_vals = [v for v in SLAKE_LESION if v in set(m.getdata())]
            if not lesion_vals: continue
            lm = m.point(lambda v: 255 if v in lesion_vals else 0)
            lab = SLAKE_LESION[lesion_vals[0]]
            rec = {'id': rid, 'group': 'ctmri-slake', 'label': lab, 'modality': q['modality'], 'location': q.get('location'),
                   'abnormal': True, 'serious': True}
            rec.update(store(img, rid, mask=lm))
            bb = Image.open(SET / rec['mask']).getbbox()
            if bb: rec['boxes'] = [{'label': lab, 'xyxy': list(bb)}]
        rec.update({'source': f'SLAKE {n} (Liu et al., ISBI 2021)', 'source_url': 'https://www.med-vqa.com/slake/', 'license': 'CC BY 4.0'})
        add(rec)
        print(rid, rec['label'], flush=True)


# ---------- 6. VQA-RAD (CC0): a few with a yes/no abnormality answer ----------
def vqarad(n=10):
    got = sum(1 for m in manifest if m['group'] == 'vqarad')
    seen_img = set()
    for off in range(0, 500, 100):
        r, cfg, split = rows('flaviagiammarino/vqa-rad', off, 100) if off == 0 else rows('flaviagiammarino/vqa-rad', off, 100, cfg, split)
        for row in r['rows']:
            if got >= n: return
            qq, aa = row['row']['question'].lower(), str(row['row']['answer']).lower()
            if aa not in ('yes', 'no'): continue
            if not re.search(r'\b(normal|abnormal|abnormality|abnormalities|lesion|mass|fracture|pneumothorax|effusion)\b', qq): continue
            abnormal = (aa == 'yes') != bool(re.search(r'\bnormal\b', qq) and 'abnormal' not in qq)
            src = row['row']['image']['src']
            key = src.split('?')[0]
            img = Image.open(io.BytesIO(get_bytes(src)))
            h = hash(img.tobytes()[:20000])
            if h in seen_img: continue
            seen_img.add(h)
            rid = f'vqarad-{split}-{row["row_idx"]}'
            if rid in have: continue
            rec = {'id': rid, 'group': 'vqarad', 'source': f'flaviagiammarino/vqa-rad {split} row {row["row_idx"]} (Lau et al. 2018)',
                   'source_url': 'https://osf.io/89kps/', 'license': 'CC0 1.0', 'question': row['row']['question'],
                   'answer': row['row']['answer'], 'label': None, 'abnormal': abnormal, 'serious': None}
            rec.update(store(img, rid))
            add(rec)
            got += 1
            print(rid, qq, aa, '-> abnormal' if abnormal else '-> normal', flush=True)


if __name__ == '__main__':
    steps = sys.argv[1:] or ['isic2016', 'padufes', 'nih', 'kermany', 'slake', 'vqarad']
    for s in steps:
        print('==', s, flush=True)
        out = globals()[s]()
        if out: print(out)
    c = Counter(m['group'] for m in manifest)
    print(len(manifest), dict(c), dict(Counter(m['license'] for m in manifest)))
