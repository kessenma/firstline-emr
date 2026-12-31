#!/usr/bin/env python3
"""Build the job files for the Pixel 9a run (LiteRT-LM app, see results/pixel/README.md).
Same prompts and schemas as the server runs, nothing else. Python 3.9 stdlib.

  python3 make_pixel_jobs.py <outdir>   # writes jobs.json, jobs-conf.json, jobs-cpu.json, results/pixel/selection.json

Cases: 20 of cases.json for the specialty (9 common, 3 mental health, 4 red flags, 2 vague, 1 refill,
1 injection; every second case, first ones of each kind) and 20 of cases_flag_retry.json for the
look-first flag (10 red flags: 4 adult, 3 child, 2 pregnancy, 1 mental; 10 near-misses: 5, 3, 1, 1).
"""
import collections
import json
import os
import sys

import conf as cf
import run as r1
import run_flag_retry as rf

HERE = os.path.dirname(os.path.abspath(__file__))


def pick(cases, quota, key):
    out, cnt = [], collections.Counter()
    for c in cases:
        k = key(c)
        if cnt[k] < quota.get(k, 0):
            out.append(c)
            cnt[k] += 1
    return out


def main():
    outdir = sys.argv[1]
    d = json.load(open(os.path.join(HERE, "cases.json"), encoding="utf-8"))
    fr = json.load(open(os.path.join(HERE, "cases_flag_retry.json"), encoding="utf-8"))
    sp = d["specialties"]
    spec_cases = pick(d["cases"][::2], {"common": 9, "mental_health": 3, "red_flag": 4, "vague": 2, "refill": 1, "injection": 1},
                      lambda c: c["kind"])
    flag_cases = pick(fr["cases"], {("red_flag", "adult"): 4, ("red_flag", "child"): 3, ("red_flag", "pregnancy"): 2,
                                    ("red_flag", "mental"): 1, ("near_miss", "adult"): 5, ("near_miss", "child"): 3,
                                    ("near_miss", "pregnancy"): 1, ("near_miss", "mental"): 1},
                      lambda c: (c["kind"], c["group"]))
    spec = [{"run": "spec", "id": c["id"], "system": r1.specialty_system(sp), "user": r1.patient_block(c, "ar"),
             "schema": r1.specialty_schema(sp, True)} for c in spec_cases]
    flag = [{"run": "flag_retry", "id": c["id"], "system": rf.system_prompt(), "user": r1.patient_block(c, "ar"),
             "schema": r1.FLAG_SCHEMA} for c in flag_cases]
    confj = [{"run": "conf_self", "id": c["id"], "system": cf.self_system(sp), "user": r1.patient_block(c, "ar"),
              "schema": cf.self_schema(sp)} for c in spec_cases]
    red = [j for j, c in zip(flag, flag_cases) if c["red_flag"]["flag"]]
    calm = [j for j, c in zip(flag, flag_cases) if not c["red_flag"]["flag"]]
    cpu = spec[:3] + red[:2] + calm[:1]
    os.makedirs(outdir, exist_ok=True)
    for name, jobs in [("jobs.json", spec + flag), ("jobs-conf.json", confj), ("jobs-cpu.json", cpu)]:
        json.dump(jobs, open(os.path.join(outdir, name), "w", encoding="utf-8"), ensure_ascii=False)
    sel = {"spec": [c["id"] for c in spec_cases], "flag_retry": [c["id"] for c in flag_cases],
           "conf_self": [c["id"] for c in spec_cases], "cpu": [j["id"] for j in cpu]}
    os.makedirs(os.path.join(HERE, "results", "pixel"), exist_ok=True)
    json.dump(sel, open(os.path.join(HERE, "results", "pixel", "selection.json"), "w"), indent=1)
    print(json.dumps(sel))


if __name__ == "__main__":
    main()
