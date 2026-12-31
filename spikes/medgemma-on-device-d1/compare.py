#!/usr/bin/env python3
"""Spike tooling (on-device-d1.md): compares the app's answers (bench-<label>.jsonl, written by
apps/mobile/src/services/medgemmaOnDevice/bench.ts) with the server's (results/server-reference.jsonl,
llama-server with the same Q4_K_M GGUF on the Mac).

  python3 spikes/medgemma-on-device-d1/compare.py results/bench-pixel-20.jsonl [--meta results/bench-pixel-20.meta.json]
      [--server results/server-mac-cpu.jsonl]   # another reference (default: server-reference.jsonl)
"""
import json
import statistics as st
import sys
from pathlib import Path

HERE = Path(__file__).parent
phone = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
ref = sys.argv[sys.argv.index('--server') + 1] if '--server' in sys.argv else HERE / 'results' / 'server-reference.jsonl'
server = {(r['id'], r['request']): r for r in map(json.loads, open(ref))}


def med(xs, scale=1.0, nd=2):
    xs = [x for x in xs if x]
    return round(st.median(xs) / scale, nd) if xs else None


def unwrap(a):
    # The app's rows hold {request, answer}; the server's rows the answer itself.
    return a['answer'] if 'state' not in a and 'answer' in a else a


def names(a):
    a = unwrap(a)
    return a.get('suggestions') if a.get('state') == 'suggested' else []


def flag(a):
    return unwrap(a).get('state')


out = {'answers': len(phone), 'specialty': {}, 'look_first': {}, 'differs': []}
spec = [r for r in phone if r['request'] == 'triage_specialty' and r.get('run', 0) == 0]
look = [r for r in phone if r['request'] == 'look_first' and r.get('run', 0) == 0]
same_text = sum(1 for r in phone if r.get('run', 0) == 0 and r['text'].strip() == server[(r['id'], r['request'])]['text'].strip())
s_first = s_three = s_order = s_conf = 0
for r in spec:
    a, b = unwrap(r['answer']), unwrap(server[(r['id'], r['request'])]['answer'])
    pa, pb = names(a), names(b)
    s_first += bool(pa[:1]) and pa[:1] == pb[:1]
    s_three += set(pa) == set(pb)
    s_order += pa == pb
    s_conf += a.get('confidence') == b.get('confidence')
    if pa != pb:
        out['differs'].append({'id': r['id'], 'request': r['request'], 'phone': pa, 'server': pb})
f_same = 0
for r in look:
    a, b = unwrap(r['answer']), unwrap(server[(r['id'], r['request'])]['answer'])
    f_same += flag(a) == flag(b)
    if flag(a) != flag(b):
        out['differs'].append({'id': r['id'], 'request': r['request'], 'phone': flag(a), 'server': flag(b)})
n = len(spec)
out['same_text'] = f'{same_text}/{len(spec) + len(look)}'
out['specialty'] = {
    'cases': n,
    'same_first': f'{s_first}/{n}',
    'same_three_any_order': f'{s_three}/{n}',
    'same_three_same_order': f'{s_order}/{n}',
    'same_confidence': f'{s_conf}/{n}',
    'median_s': med([r['ms'] for r in spec], 1000),
    'max_s': round(max(r['ms'] for r in spec) / 1000, 2) if spec else None,
    'median_write_tps': med([r.get('writeTokensPerSecond') for r in spec], 1, 1),
    'median_read_tps': med([r.get('readTokensPerSecond') for r in spec], 1, 1),
    'median_first_token_s': med([r.get('firstTokenMs') for r in spec], 1000),
}
out['look_first'] = {
    'cases': len(look),
    'same_flag': f'{f_same}/{len(look)}',
    'median_s': med([r['ms'] for r in look], 1000),
}
if '--meta' in sys.argv:
    meta = json.load(open(sys.argv[sys.argv.index('--meta') + 1]))
    samples = meta.get('samples', [])
    app = [s['appBytes'] for s in samples if s.get('appBytes')]
    avail = [s['availableBytes'] for s in samples if s.get('availableBytes')]
    out['load_ms'] = meta.get('load', {}).get('ms')
    out['load_gpu'] = meta.get('load', {}).get('gpu')
    out['free_before_load_gb'] = round((meta.get('load', {}).get('memoryBefore', {}).get('availableBytes') or 0) / 1e9, 2)
    out['app_peak_gb'] = round(max(app) / 1e9, 2) if app else None
    out['free_min_gb'] = round(min(avail) / 1e9, 2) if avail else None
    out['thermal'] = sorted({s.get('thermal') for s in samples})
    out['wall_s'] = round(meta.get('wallMs', 0) / 1000, 1)
    out['check'] = meta.get('check')
print(json.dumps(out, indent=1, ensure_ascii=False))
