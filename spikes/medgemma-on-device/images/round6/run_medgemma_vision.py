# Round 6 spike: MedGemma 2 E4B's own vision (the server's Q4_K_M GGUF + Q8_0 vision projector,
# llama-server on 8197, temperature 0, thinking closed) on the same open-licence images as Mirage.
# Asks for (1) a short description and (2) boxes in Gemma's 0-1000 [ymin, xmin, ymax, xmax] form, then
# draws the boxes. Spike only; not the app's prompt.
#
#   python3 run_medgemma_vision.py http://127.0.0.1:8197 images medgemma-vision-out
import base64, json, sys, time, urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

server, src, out = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
SYSTEM = 'You are helping a doctor look at a clinical image. Be brief and factual. Do not diagnose with certainty.'
BOX_SCHEMA = {
    'type': 'object',
    'properties': {
        'findings': {
            'type': 'array', 'maxItems': 5,
            'items': {
                'type': 'object',
                'properties': {
                    'label': {'type': 'string'},
                    'box_2d': {'type': 'array', 'items': {'type': 'integer', 'minimum': 0, 'maximum': 1000}, 'minItems': 4, 'maxItems': 4},
                },
                'required': ['label', 'box_2d'],
            },
        },
    },
    'required': ['findings'],
}


def ask(img_b64, text, schema=None, max_tokens=300):
    body = {
        'messages': [
            {'role': 'system', 'content': SYSTEM},
            {'role': 'user', 'content': [{'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + img_b64}}, {'type': 'text', 'text': text}]},
        ],
        'temperature': 0, 'max_tokens': max_tokens, 'stream': False,
    }
    if schema:
        body['response_format'] = {'type': 'json_schema', 'json_schema': {'name': 'boxes', 'schema': schema}}
    t = time.time()
    req = urllib.request.Request(server + '/v1/chat/completions', data=json.dumps(body).encode(), headers={'content-type': 'application/json'})
    j = json.load(urllib.request.urlopen(req, timeout=300))
    return j['choices'][0]['message']['content'], round(time.time() - t, 2), j.get('timings')


rows = []
for p in sorted(src.glob('*.jpg')):
    img = Image.open(p).convert('RGB')
    small = img.copy()
    small.thumbnail((896, 896))
    tmp = out / ('_' + p.name)
    small.save(tmp, quality=90)
    b64 = base64.b64encode(tmp.read_bytes()).decode()
    tmp.unlink()
    desc, t1, _ = ask(b64, 'What kind of medical image is this, and what is the main finding, if any? Two sentences.')
    boxes_txt, t2, timings = ask(b64, 'Mark the clinically relevant findings (for example a lesion, wound, opacity or fracture). '
                                    'Give each a short label and a box as [ymin, xmin, ymax, xmax] on a 0-1000 scale.', BOX_SCHEMA)
    try:
        findings = json.loads(boxes_txt).get('findings', [])
    except Exception:
        findings = []
    W, H = img.size
    draw = ImageDraw.Draw(img, 'RGBA')
    font = ImageFont.load_default(size=max(14, W // 40))
    for i, f in enumerate(findings):
        b = f.get('box_2d') or []
        if len(b) != 4:
            continue
        y0, x0, y1, x1 = b[0] * H / 1000, b[1] * W / 1000, b[2] * H / 1000, b[3] * W / 1000
        c = ['#ff3b30', '#34c759', '#007aff', '#ff9500', '#af52de'][i % 5]
        draw.rectangle([x0, y0, x1, y1], outline=c, width=max(2, W // 250))
        draw.text((x0 + 4, max(0, y0 - font.size - 4)), f.get('label', '?')[:40], fill=c, font=font)
    draw.rectangle([0, H - font.size - 12, W, H], fill=(0, 0, 0, 170))
    draw.text((6, H - font.size - 8), 'MedGemma 2 E4B: ' + desc.replace('\n', ' ')[:110], fill='white', font=font)
    img.save(out / (p.stem + '-medgemma.jpg'), quality=88)
    rows.append({'file': p.name, 'describe': desc, 'describe_s': t1, 'boxes_raw': boxes_txt, 'findings': findings, 'boxes_s': t2})
    print(p.name, t1, t2, '|', desc.replace('\n', ' ')[:160], '|', [(f.get('label'), f.get('box_2d')) for f in findings], flush=True)
(out / 'summary.json').write_text(json.dumps(rows, indent=1, ensure_ascii=False))
