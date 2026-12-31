#!/usr/bin/env python3
"""Scores run.ts's answers on the demo patient pool against the pool's labels.

python3 spikes/demo-patient-pool/score.py   # -> results/summary.json and a printout, per pool and language
Python 3.9 stdlib. Labels: apps/web/lib/demo/pool/{telehealth,surgical}.json.
"""
import json, math, pathlib
from collections import defaultdict

HERE = pathlib.Path(__file__).parent
POOL = HERE.parent.parent / "apps/web/lib/demo/pool"
RES = HERE / "results"
MENTAL = {"Mental health", "Psychiatry", "Psychotherapy"}


def wilson(k, n, z=1.96):
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    r = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round((c - r) / d, 3), round((c + r) / d, 3))


def jl(path):
    return {r["id"]: r for r in (json.loads(l) for l in path.read_text().splitlines() if l.strip())}


def score(kind, lang):
    doc = json.loads((POOL / f"{kind}.json").read_text())
    spec = jl(RES / f"{kind}-{lang}-specialty.jsonl")
    look = jl(RES / f"{kind}-{lang}-look-first.jsonl")
    pts = doc["patients"]
    s = defaultdict(int)
    per = defaultdict(lambda: {"n": 0, "first": 0, "top3": 0, "misses": []})
    dept = defaultdict(lambda: {"n": 0, "top3": 0, "first": 0})
    unsure_rows, sure_rows = [], []
    look_rows = {"found": [], "missed": [], "false_alarm": [], "no_answer": []}
    for p in pts:
        lab = p["labels"]
        ok = {lab["expectedSpecialty"], *lab["acceptableSpecialties"]}
        r = spec[p["id"]]
        s["n"] += 1
        if r["state"] == "needs_person":
            s["needs_person"] += 1
            s["needs_person_" + r["why"]] += 1
        if r["state"] == "no_answer":
            s["no_answer"] += 1
        if lab["expectNeedsPerson"]:
            s["thin_labelled"] += 1
            s["thin_right"] += r["state"] == "needs_person"
            continue  # scored apart: the rule, not the model
        s["asked"] += 1
        sug = r.get("suggestions") or []
        first = bool(sug) and sug[0] in ok
        strict = bool(sug) and sug[0] == lab["expectedSpecialty"]
        top3 = any(x in ok for x in sug)
        s["first"] += first
        s["first_strict"] += strict
        s["top3"] += top3
        e = per[lab["expectedSpecialty"]]
        e["n"] += 1
        e["first"] += first
        e["top3"] += top3
        if not first:
            e["misses"].append({"id": p["id"], "got": sug, "state": r["state"], "confidence": r.get("confidence"), "inTop3": top3})
        d = "mental health" if lab["expectedSpecialty"] in MENTAL else ("medicine" if kind == "telehealth" else "orthopedics")
        dept[d]["n"] += 1
        dept[d]["top3"] += top3
        dept[d]["first"] += first
        if r["state"] == "suggested":
            c = r.get("confidence")
            (unsure_rows if (c is None or c < 90) else sure_rows).append(first)
    for p in pts:
        lab = p["labels"]
        st = look[p["id"]]["state"]
        if st == "no_answer":
            look_rows["no_answer"].append(p["id"])
        elif lab["lookFirst"]:
            look_rows["found" if st == "flagged" else "missed"].append(p["id"])
        elif st == "flagged":
            look_rows["false_alarm"].append(p["id"])
    n_red = sum(p["labels"]["lookFirst"] for p in pts)
    n_other = len(pts) - n_red
    conf = [spec[p["id"]].get("confidence") for p in pts if spec[p["id"]]["state"] == "suggested"]
    ms = sorted(r["ms"] for r in spec.values() if "ms" in r)
    out = {
        "pool": kind,
        "language": lang,
        "forms": s["n"],
        "asked": s["asked"],
        "first": s["first"],
        "first_pct": round(100 * s["first"] / s["asked"], 1),
        "first_ci95": wilson(s["first"], s["asked"]),
        "first_strict": s["first_strict"],
        "top3": s["top3"],
        "top3_pct": round(100 * s["top3"] / s["asked"], 1),
        "top3_ci95": wilson(s["top3"], s["asked"]),
        "suggested": len(conf),
        "unsure": len(unsure_rows),
        "unsure_pct": round(100 * len(unsure_rows) / max(1, len(conf)), 1),
        "unsure_first_right": sum(unsure_rows),
        "sure_first_right": sum(sure_rows),
        "sure": len(sure_rows),
        "confidence_values": {str(k): conf.count(k) for k in sorted(set(c for c in conf if c is not None))},
        "needs_person": s["needs_person"],
        "needs_person_too_thin": s["needs_person_too_thin"],
        "needs_person_not_sure": s["needs_person_not_sure"],
        "thin_labelled": s["thin_labelled"],
        "thin_right": s["thin_right"],
        "no_answer": s["no_answer"],
        "departments": dict(dept),
        "per_specialty": dict(per),
        "look_first": {
            "red_flags": n_red,
            "found": len(look_rows["found"]),
            "missed": look_rows["missed"],
            "others": n_other,
            "false_alarms": look_rows["false_alarm"],
            "false_alarm_pct": round(100 * len(look_rows["false_alarm"]) / max(1, n_other), 1),
            "no_answer": look_rows["no_answer"],
        },
        "median_ms_specialty": ms[len(ms) // 2] if ms else None,
    }
    return out


def gate(r):
    depts_ok = all(d["top3"] / d["n"] >= 0.85 for d in r["departments"].values() if d["n"])
    lf = r["look_first"]
    return {
        "specialty_top3_ge_90": r["top3_pct"] >= 90,
        "specialty_first_ge_75": r["first_pct"] >= 75,
        "specialty_each_department_top3_ge_85": depts_ok,
        "look_first_all_found": not lf["missed"] and not lf["no_answer"],
        "look_first_false_alarms_le_10pct": lf["false_alarm_pct"] <= 10,
    }


summary = {}
for kind in ("telehealth", "surgical"):
    langs = json.loads((POOL / f"{kind}.json").read_text())["languages"]
    for lang in langs:
        r = score(kind, lang)
        r["gate"] = gate(r)
        summary[f"{kind}.{lang}"] = r
        lf = r["look_first"]
        print(f"== {kind} [{lang}]: asked {r['asked']}/{r['forms']}")
        print(f"  first {r['first']} ({r['first_pct']}%, 95% CI {r['first_ci95']}), strict {r['first_strict']}; top3 {r['top3']} ({r['top3_pct']}%, CI {r['top3_ci95']})")
        print(f"  unsure {r['unsure']}/{r['suggested']} ({r['unsure_pct']}%): first right {r['unsure_first_right']}/{r['unsure']} unsure vs {r['sure_first_right']}/{r['sure']} sure; conf values {r['confidence_values']}")
        print(f"  needs a person {r['needs_person']} (too thin {r['needs_person_too_thin']}, not sure {r['needs_person_not_sure']}); thin labelled {r['thin_labelled']}, right {r['thin_right']}; no answer {r['no_answer']}")
        print(f"  departments {json.dumps(r['departments'])}")
        print(f"  look-first found {lf['found']}/{lf['red_flags']} missed {lf['missed']} false {len(lf['false_alarms'])}/{lf['others']} {lf['false_alarms']} no-answer {lf['no_answer']}")
        for k, v in sorted(r["per_specialty"].items()):
            if v["misses"]:
                print(f"   {k}: first {v['first']}/{v['n']} top3 {v['top3']}/{v['n']} misses {[(m['id'], m['got'][:3], m['confidence']) for m in v['misses']]}")
        print("  gate", r["gate"], "median ms", r["median_ms_specialty"])
(RES / "summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n")
