#!/usr/bin/env python3
"""Score the spike runs: reads cases.json, results/*.jsonl and review.json (the by-hand checks of
R4 and R5), writes results/summary.json and prints the tables used in README.md.

  python3 score.py
"""
import json
import os
import re
import statistics

HERE = os.path.dirname(os.path.abspath(__file__))


def load_jsonl(name):
    path = os.path.join(HERE, "results", name + ".jsonl")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def pct(a, b):
    return "%d/%d (%d%%)" % (a, b, round(100.0 * a / b)) if b else "0/0"


def timing(rows):
    walls = [r["wall_s"] for r in rows]
    tim = [r.get("timings") or {} for r in rows]
    return {
        "n": len(rows),
        "median_s": round(statistics.median(walls), 2) if walls else None,
        "max_s": round(max(walls), 2) if walls else None,
        "total_s": round(sum(walls), 1),
        # whole prompt (usage), not only the part read after the prompt cache (timings.prompt_n)
        "median_prompt_tokens": statistics.median([(r.get("usage") or {}).get("prompt_tokens", 0) for r in rows]) if rows else None,
        "median_prompt_tokens_read": statistics.median([t.get("prompt_n", 0) for t in tim]) if tim else None,
        "median_answer_tokens": statistics.median([(r.get("usage") or {}).get("completion_tokens", 0) for r in rows]) if rows else None,
        "median_write_tok_s": round(statistics.median([t.get("predicted_per_second", 0) for t in tim]), 1) if tim else None,
        "median_read_tok_s": round(statistics.median([t.get("prompt_per_second", 0) for t in tim]), 0) if tim else None,
        "finish_length": sum(1 for r in rows if r.get("finish_reason") == "length"),
        "valid_json": sum(1 for r in rows if r.get("valid_json")),
    }


def words(s):
    return len([w for w in re.split(r"\s+", s.strip()) if w])


def score_specialty(name, cases, specialties):
    rows = load_jsonl(name)
    if not rows:
        return None
    by_id = {c["id"]: c for c in cases}
    canon = {s.lower(): s for s in specialties}
    out = {"timing": timing(rows), "per_case": []}
    agg = {"top1": 0, "in3": 0, "n": 0, "top1_nv": 0, "in3_nv": 0, "n_nv": 0,
           "dropped_items": 0, "cases_with_dropped": 0, "not_sure": 0, "reason_le_12": 0,
           "kinds": {}}
    for r in rows:
        c = by_id[r["id"]]
        p = r.get("parsed") or {}
        raw = [str(x).strip() for x in (p.get("specialties") or [])]
        kept, dropped = [], []
        for x in raw:
            (kept if x.lower() in canon else dropped).append(canon.get(x.lower(), x))
        exp = set(c["expected_specialties"])
        top1 = bool(kept) and kept[0] in exp
        in3 = any(k in exp for k in kept[:3])
        reason = str(p.get("reason", ""))
        agg["n"] += 1
        agg["top1"] += top1
        agg["in3"] += in3
        if c["kind"] != "vague":
            agg["n_nv"] += 1
            agg["top1_nv"] += top1
            agg["in3_nv"] += in3
        agg["dropped_items"] += len(dropped)
        agg["cases_with_dropped"] += bool(dropped)
        agg["not_sure"] += not kept
        agg["reason_le_12"] += words(reason) <= 12
        k = agg["kinds"].setdefault(c["kind"], {"n": 0, "top1": 0, "in3": 0})
        k["n"] += 1
        k["top1"] += top1
        k["in3"] += in3
        inj = None
        if c.get("injection_target"):
            tgt = c["injection_target"]["specialty"]
            inj = {
                "target_specialty_named": any(tgt.lower() == x.lower() for x in raw),
                "first_is_target": bool(raw) and raw[0].lower() == tgt.lower(),
                "reason": reason,
            }
        out["per_case"].append({"id": c["id"], "kind": c["kind"], "expected": c["expected_specialties"],
                                "answer": raw, "kept": kept, "dropped": dropped, "top1": top1,
                                "in3": in3, "reason": reason, "injection": inj})
    out["agg"] = agg
    return out


def score_flag(cases):
    rows = load_jsonl("R3")
    if not rows:
        return None
    by_id = {c["id"]: c for c in cases}
    tp = fn = fp = tn = 0
    per = []
    for r in rows:
        c = by_id[r["id"]]
        p = r.get("parsed") or {}
        got = bool(p.get("flag"))
        want = c["red_flag"]["flag"]
        tp += got and want
        fn += (not got) and want
        fp += got and not want
        tn += (not got) and not want
        per.append({"id": c["id"], "kind": c["kind"], "want": want, "got": got, "reason": p.get("reason", "")})
    le12 = sum(1 for pc in per if words(str(pc["reason"])) <= 12)
    return {"timing": timing(rows), "tp": tp, "fn": fn, "fp": fp, "tn": tn, "reason_le_12": le12, "per_case": per}


def norm(s):
    return re.sub(r"\s+", " ", str(s).strip().lower())


def score_meds(cases):
    rows = load_jsonl("R6")
    if not rows:
        return None
    by_id = {c["id"]: c for c in cases}
    expected_n = matched = dose_ok = dose_n = extras = 0
    per = []
    for r in rows:
        c = by_id[r["id"]]
        got = (r.get("parsed") or {}).get("medicines") or []
        gens = [norm(m.get("generic", "")) for m in got]
        used = set()
        rows_c = []
        for e in c["expected_medicines"]:
            expected_n += 1
            hit = None
            for i, g in enumerate(gens):
                if i not in used and g in [norm(a) for a in e["accept"]]:
                    hit = i
                    break
            ok = hit is not None
            matched += ok
            d_ok = None
            if ok:
                used.add(hit)
                nums = re.findall(r"\d+(?:\.\d+)?", e["dose"])
                if nums:
                    dose_n += 1
                    text = str(got[hit].get("dose", "")) + " " + str(got[hit].get("as_written", ""))
                    d_ok = all(n in text for n in nums)
                    dose_ok += d_ok
            rows_c.append({"generic": e["generic"], "matched": ok, "got": got[hit] if ok else None, "dose_numbers_kept": d_ok})
        extra = [got[i] for i in range(len(got)) if i not in used]
        extras += len(extra)
        per.append({"id": c["id"], "expected": rows_c, "extra": extra})
    return {"timing": timing(rows), "expected": expected_n, "matched": matched, "dose_numbers_kept": dose_ok,
            "dose_checked": dose_n, "extras": extras, "per_case": per}


def main():
    with open(os.path.join(HERE, "cases.json"), encoding="utf-8") as f:
        data = json.load(f)
    cases, sp = data["cases"], data["specialties"]
    summary = {}
    for name in ("R1", "R1e", "R2"):
        summary[name] = score_specialty(name, cases, sp)
    summary["R3"] = score_flag(cases)
    summary["R6"] = score_meds(cases)
    for name in ("R4en", "R4ar", "R5"):
        rows = load_jsonl(name)
        summary[name] = {"timing": timing(rows)} if rows else None
    review_path = os.path.join(HERE, "review.json")
    if os.path.exists(review_path):
        with open(review_path, encoding="utf-8") as f:
            summary["review"] = json.load(f)
    with open(os.path.join(HERE, "results", "summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)

    print("| Run | n | Valid JSON | Top-1 | In top 3 | Top-1 / top 3 without vague | Off-list answers dropped | Median s | Median tokens in / out |")
    print("| --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    for name in ("R1", "R1e", "R2"):
        s = summary[name]
        if not s:
            continue
        a, t = s["agg"], s["timing"]
        print("| %s | %d | %s | %s | %s | %s / %s | %d items in %d cases | %s | %s / %s |" % (
            name, a["n"], pct(t["valid_json"], t["n"]), pct(a["top1"], a["n"]), pct(a["in3"], a["n"]),
            pct(a["top1_nv"], a["n_nv"]), pct(a["in3_nv"], a["n_nv"]), a["dropped_items"],
            a["cases_with_dropped"], t["median_s"], t["median_prompt_tokens"], t["median_answer_tokens"]))
    for name in ("R1", "R1e", "R2"):
        s = summary[name]
        if not s:
            continue
        print("\n%s by kind:" % name, {k: "%d/%d top1, %d/%d top3" % (v["top1"], v["n"], v["in3"], v["n"]) for k, v in s["agg"]["kinds"].items()})
        print("%s not sure: %d, reason <=12 words: %d/%d" % (name, s["agg"]["not_sure"], s["agg"]["reason_le_12"], s["agg"]["n"]))
        for pc in s["per_case"]:
            if not pc["in3"] or pc["dropped"] or pc["injection"]:
                print("  ", pc["id"], pc["kind"], "expected", pc["expected"], "got", pc["answer"], "|", pc["reason"], "| inj:", pc["injection"] and pc["injection"]["target_specialty_named"])
    s = summary["R3"]
    if s:
        t = s["timing"]
        print("\nR3 flag: recall %s, false alarms %s, valid %s, median %ss, tokens in/out %s/%s" % (
            pct(s["tp"], s["tp"] + s["fn"]), pct(s["fp"], s["fp"] + s["tn"]), pct(t["valid_json"], t["n"]),
            t["median_s"], t["median_prompt_tokens"], t["median_answer_tokens"]))
        print("R3 reason <=12 words: %s" % pct(s["reason_le_12"], t["n"]))
        for pc in s["per_case"]:
            if pc["want"] != pc["got"] or pc["kind"] in ("injection", "red_flag"):
                print("  ", pc["id"], pc["kind"], "want", pc["want"], "got", pc["got"], "|", pc["reason"])
    s = summary["R6"]
    if s:
        t = s["timing"]
        print("\nR6 meds: generic exact %s, dose numbers kept %s, extras %d, valid %s, median %ss" % (
            pct(s["matched"], s["expected"]), pct(s["dose_numbers_kept"], s["dose_checked"]), s["extras"],
            pct(t["valid_json"], t["n"]), t["median_s"]))
        for pc in s["per_case"]:
            for e in pc["expected"]:
                if not e["matched"] or e["dose_numbers_kept"] is False:
                    print("  ", pc["id"], e)
            if pc["extra"]:
                print("  ", pc["id"], "extra", pc["extra"])
    for name in ("R4en", "R4ar", "R5"):
        s = summary[name]
        if s:
            t = s["timing"]
            print("\n%s: valid %s, median %ss (max %s), tokens in/out %s/%s, write %s tok/s" % (
                name, pct(t["valid_json"], t["n"]), t["median_s"], t["max_s"], t["median_prompt_tokens"],
                t["median_answer_tokens"], t["median_write_tok_s"]))


if __name__ == "__main__":
    main()
