# Round 7: MedGemma 2 E4B image evaluation (server Q4_K_M GGUF + Q8_0 mmproj, llama-server, temperature 0,
# JSON answer format). Tasks per image (resumable; one JSON line per request in results/medgemma.jsonl):
#   a  describe + needs_closer_look (all images)
#   b  finding from a fixed list (skin and chest X-ray images)
#   c  one box for the main finding (images with ground-truth boxes or masks)
#   d  the VQA-RAD yes/no question (VQA-RAD only)
#
#   .venv/bin/python eval_medgemma.py http://127.0.0.1:8197
import base64, io, json, os, sys, time, urllib.request
from pathlib import Path

from PIL import Image

R7 = Path(__file__).resolve().parent
SET, OUT = R7 / 'set', R7 / 'results'
OUT.mkdir(exist_ok=True)
server = sys.argv[1]
only = set(sys.argv[2].split(',')) if len(sys.argv) > 2 else {'a', 'b', 'c', 'd'}

SKIN = ['melanoma', 'naevus', 'basal cell carcinoma', 'squamous cell carcinoma', 'actinic keratosis',
        'seborrheic keratosis', 'other benign lesion']
CXR = ['normal', 'pneumonia', 'pleural effusion', 'mass or nodule', 'cardiomegaly', 'atelectasis',
       'pneumothorax', 'infiltrate', 'other abnormality']
SYSTEM = ('You help a doctor look at images attached to a patient chart. Be brief and factual. '
          'You suggest; the doctor decides.')

PROMPTS = {
    'a': ('A doctor attached this image to a patient chart. In one or two short sentences, say what kind of image '
          'it is and the main visible finding, if any. Then say whether it needs a closer look by a doctor: "yes" '
          'if anything looks abnormal or uncertain, "no" only if it looks normal.',
          {'type': 'object', 'properties': {'description': {'type': 'string'},
                                            'needs_closer_look': {'type': 'string', 'enum': ['yes', 'no']}},
           'required': ['description', 'needs_closer_look']}, 220),
    'c': ('Mark the main abnormal finding in this image with one box. Give a short label and the box as '
          '[ymin, xmin, ymax, xmax] on a 0-1000 scale (0,0 is the top-left corner).',
          {'type': 'object', 'properties': {'label': {'type': 'string'},
                                            'box_2d': {'type': 'array', 'items': {'type': 'integer', 'minimum': 0, 'maximum': 1000},
                                                       'minItems': 4, 'maxItems': 4}},
           'required': ['label', 'box_2d']}, 80),
}


def prompt_b(group):
    opts = SKIN if group.startswith('skin') else CXR
    kind = 'skin lesion' if group.startswith('skin') else 'chest X-ray'
    text = (f'This is a {kind}. Which one of these best names the main finding? Choose exactly one: '
            + '; '.join(opts) + '.')
    return text, {'type': 'object', 'properties': {'finding': {'type': 'string', 'enum': opts}}, 'required': ['finding']}, 30


def prompt_d(q):
    return (f'Answer this question about the image with yes or no: {q}',
            {'type': 'object', 'properties': {'answer': {'type': 'string', 'enum': ['yes', 'no']}}, 'required': ['answer']}, 20)


def ask(b64, text, schema, max_tokens):
    body = {'messages': [{'role': 'system', 'content': SYSTEM},
                         {'role': 'user', 'content': [{'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + b64}},
                                                      {'type': 'text', 'text': text}]}],
            'temperature': 0, 'max_tokens': max_tokens, 'stream': False,
            'response_format': {'type': 'json_schema', 'json_schema': {'name': 'answer', 'schema': schema}}}
    t = time.time()
    req = urllib.request.Request(server + '/v1/chat/completions', data=json.dumps(body).encode(),
                                 headers={'content-type': 'application/json'})
    j = json.load(urllib.request.urlopen(req, timeout=600))
    txt = j['choices'][0]['message']['content']
    try:
        parsed = json.loads(txt)
    except Exception:
        parsed = None
    return {'raw': txt, 'parsed': parsed, 'seconds': round(time.time() - t, 3), 'timings': j.get('timings'),
            'finish': j['choices'][0].get('finish_reason')}


manifest = json.loads((SET / 'manifest.json').read_text())
log = OUT / os.environ.get('MG_LOG', 'medgemma.jsonl')
groups = os.environ.get('MG_GROUPS')
done = set()
if log.exists():
    for line in log.read_text().splitlines():
        r = json.loads(line)
        done.add((r['id'], r['task']))
t0 = time.time()
n = 0
with log.open('a') as f:
    for m in manifest:
        if groups and not m['group'].startswith(tuple(groups.split(','))): continue
        img = Image.open(SET / m['image']).convert('RGB')
        img.thumbnail((896, 896))
        buf = io.BytesIO()
        img.save(buf, format='JPEG', quality=90)
        b64 = base64.b64encode(buf.getvalue()).decode()
        tasks = ['a']
        if m['group'].startswith(('skin', 'cxr')): tasks.append('b')
        if m.get('boxes'): tasks.append('c')
        if m['group'] == 'vqarad': tasks.append('d')
        for t in tasks:
            if t not in only or (m['id'], t) in done: continue
            text, schema, mt = PROMPTS[t] if t in PROMPTS else prompt_b(m['group']) if t == 'b' else prompt_d(m['question'])
            r = ask(b64, text, schema, mt)
            r.update({'id': m['id'], 'task': t, 'sent_size': list(img.size)})
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
            f.flush()
            n += 1
            print(m['id'], t, r['seconds'], (r['raw'] or '')[:110].replace('\n', ' '), flush=True)
print('requests', n, 'wall', round(time.time() - t0), 's')
