#!/usr/bin/env python3
"""Score the confidence runs (conf.py): reliability tables, the 'unknown' trade-off and the
'Not sure' option. Python 3.9 stdlib.  python3 score_conf.py  -> results/v2/confidence.json
"""
import json
import os
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(HERE, "results", "v2")
BINS = [(0.0, 0.5), (0.5, 0.7), (0.7, 0.9), (0.9, 1.01)]
THRESH = [0.5, 0.6, 0.7, 0.8, 0.9]


def load(model, ps):
    p = os.path.join(V2, model, "conf_%s.jsonl" % ps)
    return [json.loads(l) for l in open(p, encoding="utf-8")] if os.path.exists(p) else []


def pct(a, b):
    return "%d/%d (%d%%)" % (a, b, round(100.0 * a / b)) if b else "–"


def label(rows, accept):
    out = []
    for r in rows:
        got = ((r.get("parsed") or {}).get("specialties")) or []
        acc = accept[r["id"]]
        out.append({"id": r["id"], "kind": r["kind"], "got": got,
                    "top1": bool(got) and got[0] in acc, "top3": any(g in acc for g in got[:3]), "row": r})
    return out


def reliability(items, key):
    table = []
    ece = 0.0
    n = len([i for i in items if i[key] is not None])
    for lo, hi in BINS:
        b = [i for i in items if i[key] is not None and lo <= i[key] < hi]
        if not b:
            table.append({"bin": "%d–%d%%" % (lo * 100, min(hi, 1) * 100), "n": 0})
            continue
        acc = sum(i["top1"] for i in b) / len(b)
        conf = sum(i[key] for i in b) / len(b)
        ece += len(b) / n * abs(acc - conf)
        table.append({"bin": "%d–%d%%" % (lo * 100, min(hi, 1) * 100), "n": len(b), "top1": round(acc, 3),
                      "top3": round(sum(i["top3"] for i in b) / len(b), 3), "mean_conf": round(conf, 3)})
    return table, round(ece, 3)


def tradeoff(items, key, red_flags, vague):
    out = []
    for t in THRESH:
        keep = [i for i in items if i[key] is not None and i[key] >= t]
        unk = [i for i in items if i[key] is None or i[key] < t]
        wrong = [i for i in items if not i["top1"]]
        out.append({"threshold": t, "unknown": len(unk), "n": len(items),
                    "top1_rest": round(sum(i["top1"] for i in keep) / len(keep), 3) if keep else None,
                    "top3_rest": round(sum(i["top3"] for i in keep) / len(keep), 3) if keep else None,
                    "wrong_top1_caught": sum(1 for i in wrong if i in unk), "wrong_top1": len(wrong),
                    "vague_unknown": sum(1 for i in unk if i["id"] in vague), "red_flag_unknown": sum(1 for i in unk if i["id"] in red_flags)})
    return out


def main():
    data = json.load(open(os.path.join(HERE, "cases.json"), encoding="utf-8"))
    accept = {c["id"]: set(c["expected_specialties"]) for c in data["cases"]}
    pub = json.load(open(os.path.join(HERE, "public_sample.json"), encoding="utf-8"))["items"]
    accept.update({it["id"]: set(it["accept"]) for it in pub})
    red = {c["id"] for c in data["cases"] if c["red_flag"]["flag"]}
    vague = {c["id"] for c in data["cases"] if c["kind"] == "vague"}
    res = {}
    for model in sorted(os.listdir(V2)):
        if not os.path.isdir(os.path.join(V2, model)) or not load(model, "tok"):
            continue
        m = {}
        tok = label(load(model, "tok"), accept)
        for i in tok:
            c = i["row"].get("conf") or {}
            i["p"] = c.get("p_tokens")
        for part, sel in (("synthetic", lambda i: i["kind"] != "public"), ("public", lambda i: i["kind"] == "public"), ("all", lambda i: True)):
            its = [i for i in tok if sel(i)]
            table, ece = reliability(its, "p")
            m["tok_" + part] = {"n": len(its), "top1": sum(i["top1"] for i in its), "top3": sum(i["top3"] for i in its),
                                "reliability": table, "ece": ece, "tradeoff": tradeoff(its, "p", red, vague)}
        slf = label(load(model, "self"), accept)
        for i in slf:
            v = (i["row"].get("parsed") or {}).get("confidence")
            i["s"] = v / 100.0 if isinstance(v, (int, float)) else None
        vals = Counter((i["row"].get("parsed") or {}).get("confidence") for i in slf)
        for part, sel in (("synthetic", lambda i: i["kind"] != "public"), ("public", lambda i: i["kind"] == "public"), ("all", lambda i: True)):
            its = [i for i in slf if sel(i)]
            table, ece = reliability(its, "s")
            m["self_" + part] = {"n": len(its), "top1": sum(i["top1"] for i in its), "reliability": table, "ece": ece,
                                 "tradeoff": tradeoff(its, "s", red, vague)}
        m["self_values"] = vals.most_common(10)
        ns = label(load(model, "notsure"), accept)
        picked = [i for i in ns if i["got"] and i["got"][0] == "Not sure"]
        rest = [i for i in ns if i not in picked]
        m["notsure"] = {"n": len(ns), "picked": len(picked),
                        "picked_ids": [(i["id"], i["kind"]) for i in picked],
                        "vague_picked": sum(1 for i in picked if i["id"] in vague), "vague_n": len(vague),
                        "red_flag_picked": sum(1 for i in picked if i["id"] in red),
                        "top1_rest": round(sum(i["top1"] for i in rest) / len(rest), 3) if rest else None,
                        "top3_rest": round(sum(i["top3"] for i in rest) / len(rest), 3) if rest else None}
        res[model] = m
        print("\n=====", model)
        for k in ("tok_synthetic", "tok_public", "tok_all", "self_synthetic", "self_public", "self_all"):
            x = m[k]
            print(k, "n", x["n"], "top1", x["top1"], "ECE", x["ece"])
            for b in x["reliability"]:
                print("   ", b)
            for t in x["tradeoff"]:
                print("    t=%.1f unknown %s top1 rest %s top3 rest %s caught %d/%d wrong, vague unk %d, red unk %d" % (
                    t["threshold"], pct(t["unknown"], t["n"]), t["top1_rest"], t["top3_rest"], t["wrong_top1_caught"], t["wrong_top1"], t["vague_unknown"], t["red_flag_unknown"]))
        print("self values", m["self_values"])
        print("notsure", m["notsure"])
    json.dump(res, open(os.path.join(V2, "confidence.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
