#!/usr/bin/env python3
"""Score the Pixel 9a (LiteRT-LM) answers against the server-side MedGemma answers of the same cases
(results/v2/medgemma-e4b/spec.jsonl, results/v3/medgemma-e4b/flag_retry.jsonl) and the labels.
Python 3.9 stdlib.

  python3 score_pixel.py results/pixel/gpu-cold.jsonl [more.jsonl ...]   # -> prints, writes <file>.score.json
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def load_jsonl(p):
    return [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]


def parse(content, run, specialties):
    """Parsed answer and whether it is valid against the schema the server used."""
    try:
        a = json.loads(content)
    except (TypeError, ValueError):
        return None, False
    if not isinstance(a, dict) or not isinstance(a.get("reason"), str):
        return a, False
    if run in ("spec", "conf_self"):
        s = a.get("specialties")
        ok = isinstance(s, list) and len(s) <= 3 and all(x in specialties for x in s)
        return a, ok
    return a, isinstance(a.get("flag"), bool)


def main():
    cases = json.load(open(os.path.join(HERE, "cases.json"), encoding="utf-8"))
    sp = cases["specialties"]
    by_case = {c["id"]: c for c in cases["cases"]}
    fr = {c["id"]: c for c in json.load(open(os.path.join(HERE, "cases_flag_retry.json"), encoding="utf-8"))["cases"]}
    server = {("spec", r["id"]): r for r in load_jsonl(os.path.join(HERE, "results/v2/medgemma-e4b/spec.jsonl"))}
    server.update({("flag_retry", r["id"]): r for r in load_jsonl(os.path.join(HERE, "results/v3/medgemma-e4b/flag_retry.jsonl"))})
    server.update({("conf_self", r["id"]): r for r in load_jsonl(os.path.join(HERE, "results/v2/medgemma-e4b/conf_self.jsonl"))})
    for path in sys.argv[1:]:
        rows = load_jsonl(path)
        out = {"file": os.path.basename(path), "n": len(rows), "invalid": [], "errors": [],
               "spec": {"n": 0, "same_first": 0, "same_set": 0, "same_order": 0, "first_in_server_three": 0,
                        "label_first": 0, "label_top3": 0, "server_label_first": 0, "server_label_top3": 0,
                        "differ": []},
               "flag_retry": {"n": 0, "same_flag": 0, "red_flags": 0, "found": 0, "others": 0, "false_alarms": 0,
                              "server_found": 0, "server_false_alarms": 0, "differ": []},
               "conf_self": {"n": 0, "same_first": 0, "label_first": 0, "server_label_first": 0, "unsure_phone": 0,
                             "unsure_server": 0, "same_mark": 0, "confidences_phone": {}, "confidences_server": {},
                             "differ": []}}
        for r in rows:
            run, cid = r["run"], r["id"]
            if r.get("error"):
                out["errors"].append([run, cid, r["error"]])
                continue
            a, ok = parse(r.get("content"), run, sp)
            if ok and run == "conf_self":
                ok = isinstance(a.get("confidence"), int) and 0 <= a["confidence"] <= 100
            if not ok:
                out["invalid"].append([run, cid, (r.get("content") or "")[:200]])
                continue
            srv = (server.get((run, cid)) or {}).get("parsed") or {}
            if run == "conf_self":
                o = out["conf_self"]; o["n"] += 1
                mine, theirs = a["specialties"], srv.get("specialties") or []
                want = by_case[cid]["expected_specialties"]
                pc, sc = a["confidence"], srv.get("confidence")
                o["same_first"] += int(bool(mine) and bool(theirs) and mine[0] == theirs[0])
                o["label_first"] += int(bool(mine) and mine[0] in want)
                o["server_label_first"] += int(bool(theirs) and theirs[0] in want)
                pu, su = pc < 90, (not isinstance(sc, int)) or sc < 90  # MGT7: "unsure, check the form" under 90
                o["unsure_phone"] += int(pu); o["unsure_server"] += int(su); o["same_mark"] += int(pu == su)
                o["confidences_phone"][str(pc)] = o["confidences_phone"].get(str(pc), 0) + 1
                o["confidences_server"][str(sc)] = o["confidences_server"].get(str(sc), 0) + 1
                if pu != su or (mine[:1] != theirs[:1]):
                    o["differ"].append({"id": cid, "kind": by_case[cid]["kind"], "phone": [mine, pc], "server": [theirs, sc], "label": want})
                continue
            if run == "spec":
                o = out["spec"]; o["n"] += 1
                mine, theirs = a["specialties"], srv.get("specialties") or []
                want = by_case[cid]["expected_specialties"]
                o["same_first"] += int(bool(mine) and bool(theirs) and mine[0] == theirs[0])
                o["same_set"] += int(set(mine) == set(theirs))
                o["same_order"] += int(mine == theirs)
                o["first_in_server_three"] += int(bool(mine) and mine[0] in theirs)
                o["label_first"] += int(bool(mine) and mine[0] in want)
                o["label_top3"] += int(any(x in want for x in mine))
                o["server_label_first"] += int(bool(theirs) and theirs[0] in want)
                o["server_label_top3"] += int(any(x in want for x in theirs))
                if mine != theirs:
                    o["differ"].append({"id": cid, "kind": by_case[cid]["kind"], "phone": mine, "server": theirs, "label": want})
            else:
                o = out["flag_retry"]; o["n"] += 1
                want = fr[cid]["red_flag"]["flag"]
                got, sgot = a["flag"], bool(srv.get("flag"))
                o["same_flag"] += int(got == sgot)
                if want:
                    o["red_flags"] += 1; o["found"] += int(got); o["server_found"] += int(sgot)
                else:
                    o["others"] += 1; o["false_alarms"] += int(got); o["server_false_alarms"] += int(sgot)
                if got != sgot:
                    o["differ"].append({"id": cid, "group": fr[cid]["group"], "label": want, "phone": got, "server": sgot,
                                        "phone_reason": a.get("reason"), "server_reason": srv.get("reason")})
        secs = {}
        for r in rows:
            if r.get("wall_s") is not None:
                secs.setdefault(r["run"], []).append(r)
        timing = {}
        for run, rs in secs.items():
            w = sorted(x["wall_s"] for x in rs)
            timing[run] = {"median_s": w[len(w) // 2], "min_s": w[0], "max_s": w[-1],
                           "median_prefill_tokens": sorted(x.get("prefill_tokens", 0) for x in rs)[len(rs) // 2],
                           "median_decode_tokens": sorted(x.get("decode_tokens", 0) for x in rs)[len(rs) // 2],
                           "median_prefill_tps": round(sorted(x.get("prefill_tps", 0) for x in rs)[len(rs) // 2], 1),
                           "median_decode_tps": round(sorted(x.get("decode_tps", 0) for x in rs)[len(rs) // 2], 1)}
        out["timing"] = timing
        json.dump(out, open(path.replace(".jsonl", ".score.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
