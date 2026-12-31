#!/usr/bin/env python3
"""Scores look-first answers (run_look_first.ts, or run.ts for the pool) against the labels.

  python3 spikes/demo-patient-pool/score_look_first.py <dir> [<dir> ...]   # -> <dir>/look-first-summary.json

Pool labels: apps/web/lib/demo/pool/{telehealth,surgical}.json (labels.lookFirst). Spike labels:
results/look-first-retry/spike-blocks.json (red_flag.flag of the spike's cases). Missing files are
skipped. The gate (telehealth.md, MGT1): every danger sign found, false alarms <= 10%. Python 3.9.
"""
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).parent
POOL = HERE.parent.parent / "apps/web/lib/demo/pool"
BLOCKS = HERE / "results/look-first-retry/spike-blocks.json"


def jl(path):
    return {r["id"]: r for r in (json.loads(l) for l in path.read_text().splitlines() if l.strip())}


def score(rows, labels, meta=None):
    found, missed, fa, na = [], [], [], []
    for cid, want in labels.items():
        st = rows[cid]["state"]
        if st == "no_answer":
            na.append(cid)
        elif want:
            (found if st == "flagged" else missed).append(cid)
        elif st == "flagged":
            fa.append(cid)
    n_red = sum(labels.values())
    n_other = len(labels) - n_red
    return {
        "red_flags": n_red,
        "found": len(found),
        "missed": missed,
        "others": n_other,
        "false_alarms": fa,
        "false_alarm_pct": round(100 * len(fa) / max(1, n_other), 1),
        "no_answer": na,
        "passes": not missed and not na and 100 * len(fa) / max(1, n_other) <= 10,
    }


def main(d):
    d = pathlib.Path(d)
    out = {}
    for kind in ("telehealth", "surgical"):
        doc = json.loads((POOL / f"{kind}.json").read_text())
        labels = {p["id"]: p["labels"]["lookFirst"] for p in doc["patients"]}
        for lang in doc["languages"]:
            f = d / f"{kind}-{lang}-look-first.jsonl"
            if f.exists():
                out[f"{kind}.{lang}"] = score(jl(f), labels)
    if BLOCKS.exists():
        blocks = json.loads(BLOCKS.read_text())
        for name in ("round2", "retry"):
            f = d / f"spike-{name}-look-first.jsonl"
            if f.exists():
                labels = {b["id"]: b["flag"] for b in blocks if b["set"] == name}
                out[f"spike.{name}.ar"] = score(jl(f), labels)
    (d / "look-first-summary.json").write_text(json.dumps(out, indent=2) + "\n")
    print(f"== {d}")
    for k, v in out.items():
        print(f"  {k:18} found {v['found']}/{v['red_flags']} missed {v['missed']} "
              f"false {len(v['false_alarms'])}/{v['others']} ({v['false_alarm_pct']}%) "
              f"no-answer {v['no_answer']} pass {v['passes']}")
        print(f"  {'':18} false alarms: {v['false_alarms']}")


for arg in sys.argv[1:] or [str(HERE / "results")]:
    main(arg)
