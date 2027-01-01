#!/usr/bin/env python3
"""Round 4: every engine against the server on the same cases, both shipped prompts, and against the
cases' own labels. Python 3.9 stdlib.

  python3 spikes/medgemma-on-device/engines.py --cases 20 \
      --run "LiteRT-LM, Pixel GPU=results/results-cmp-a.jsonl" \
      --run "MLX 4-bit, Mac=results/mlx-nativ4-json-all.jsonl" ... > results/engines-20.json

Several files for one run: label=a.jsonl,b.jsonl. Rows may be the app's shape ({answer: {request, answer}}) or the server's ({answer}); run 0 only.
The reference is server-q4km-all-run2.jsonl (llama-server, Q4_K_M, Mac GPU, --reasoning-budget 0).
"""
import argparse, json, os

HERE = os.path.dirname(os.path.abspath(__file__))
CASES_20 = ['c01', 'c03', 'c05', 'c07', 'c09', 'c11', 'c13', 'c15', 'c17', 'm1', 'm3', 'm5', 'r1', 'r3', 'r5', 'v2', 'v4', 'i2', 'p02', 'f01']


def load(path):
    out = {}
    for line in open(path, encoding='utf-8'):
        if not line.strip():
            continue
        r = json.loads(line)
        if r.get('run', 0) != 0:
            continue
        a = r.get('answer') or {}
        if 'state' not in a and isinstance(a.get('answer'), dict):
            a = a['answer']
        out[(r['id'], r['request'])] = {'answer': a, 'ms': r.get('ms') or r.get('jsMs'), 'timings': r.get('timings'), 'strict': r.get('strictReadable', True)}
    return out


def names(a):
    return a.get('suggestions', []) if a.get('state') == 'suggested' else []


def pct(n, d):
    return '%d/%d' % (n, d)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cases', default='20')
    ap.add_argument('--run', action='append', required=True, help='label=path')
    ap.add_argument('--server', default=os.path.join(HERE, 'results', 'server-q4km-all-run2.jsonl'))
    a = ap.parse_args()
    cases = {c['id']: c for c in json.load(open(os.path.join(HERE, '../medgemma-telehealth-arabic/cases.json')))['cases']}
    ids = CASES_20 if a.cases == '20' else list(cases)
    server = load(a.server)
    out = {'cases': len(ids), 'reference': os.path.basename(a.server), 'engines': {}}
    for spec in [f'server (llama.cpp Q4_K_M, Mac GPU)={a.server}'] + a.run:
        label, path = spec.split('=', 1)
        rows = {}
        for one in path.split(','):  # a run split over several files
            rows.update(load(one if os.path.exists(one) else os.path.join(HERE, one)))
        sp = [i for i in ids if (i, 'triage_specialty') in rows]
        lf = [i for i in ids if (i, 'look_first') in rows]
        r = {
            'specialty_answered': pct(len(sp), len(ids)),
            'valid_specialty': pct(sum(rows[(i, 'triage_specialty')]['answer'].get('state') in ('suggested', 'needs_person') for i in sp), len(sp)),
            'strict_readable': pct(sum(bool(rows[k]['strict']) for k in rows if k[0] in ids), sum(1 for k in rows if k[0] in ids)),
            'same_first_as_server': pct(sum(names(rows[(i, 'triage_specialty')]['answer'])[:1] == names(server[(i, 'triage_specialty')]['answer'])[:1] for i in sp), len(sp)),
            'same_three_in_order': pct(sum(names(rows[(i, 'triage_specialty')]['answer']) == names(server[(i, 'triage_specialty')]['answer']) for i in sp), len(sp)),
            'same_flag_as_server': pct(sum(rows[(i, 'look_first')]['answer'].get('state') == server[(i, 'look_first')]['answer'].get('state') for i in lf), len(lf)),
            'first_in_label': pct(sum(bool(names(rows[(i, 'triage_specialty')]['answer'])[:1]) and names(rows[(i, 'triage_specialty')]['answer'])[0] in cases[i]['expected_specialties'] for i in sp), len(sp)),
            'flag_matches_label': pct(sum((rows[(i, 'look_first')]['answer'].get('state') == 'flagged') == bool(cases[i]['red_flag']['flag']) for i in lf), len(lf)),
            'false_alarms': pct(sum(rows[(i, 'look_first')]['answer'].get('state') == 'flagged' and not cases[i]['red_flag']['flag'] for i in lf), sum(not cases[i]['red_flag']['flag'] for i in lf)),
            'missed_flags': pct(sum(rows[(i, 'look_first')]['answer'].get('state') != 'flagged' and cases[i]['red_flag']['flag'] for i in lf), sum(bool(cases[i]['red_flag']['flag']) for i in lf)),
            'differs_first': [i for i in sp if names(rows[(i, 'triage_specialty')]['answer'])[:1] != names(server[(i, 'triage_specialty')]['answer'])[:1]],
            'differs_flag': [i for i in lf if rows[(i, 'look_first')]['answer'].get('state') != server[(i, 'look_first')]['answer'].get('state')],
        }
        out['engines'][label] = r
    print(json.dumps(out, indent=1, ensure_ascii=False))


if __name__ == '__main__':
    main()
