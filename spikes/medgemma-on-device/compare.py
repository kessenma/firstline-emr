#!/usr/bin/env python3
"""Phone (LiteRT-LM .litertlm on the Pixel) against server (llama.cpp Q4_K_M GGUF) on the same
Arabic cases, both shipped prompts. Python 3.9 stdlib.

  python3 compare.py --phone results/results-cmp-a.jsonl results/results-cmp-b.jsonl \
      --server results/server-q4km-all.jsonl > results/compare.json
"""
import argparse, json, statistics as st, os

HERE = os.path.dirname(os.path.abspath(__file__))
UNSURE_BELOW = 90


def rows(paths):
    out = []
    for p in paths:
        out += [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]
    return out


def pct(n, d):
    return "%d/%d (%d%%)" % (n, d, round(100.0 * n / d)) if d else "-"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--phone", nargs="+", required=True)
    ap.add_argument("--server", required=True)
    a = ap.parse_args()
    cases = {c["id"]: c for c in json.load(open(os.path.join(HERE, "../medgemma-telehealth-arabic/cases.json")))["cases"]}
    P = {(r["id"], r["request"]): r for r in rows(a.phone)}
    S = {(r["id"], r["request"]): r for r in rows([a.server])}
    both = sorted(set(P) & set(S))
    spec = [k for k in both if k[1] == "triage_specialty"]
    flag = [k for k in both if k[1] == "look_first"]

    def sug(r):
        a = r["answer"]
        return a.get("suggestions", []) if a.get("state") == "suggested" else []

    def unsure(r):
        a = r["answer"]
        return a.get("state") != "suggested" or (a.get("confidence") or 0) < UNSURE_BELOW

    def flagged(r):
        return r["answer"].get("state") == "flagged"

    res = {"cases_compared": len({k[0] for k in both})}
    # Specialty: agreement
    n = len(spec)
    same_first = sum(1 for k in spec if sug(P[k])[:1] == sug(S[k])[:1])
    same_set = sum(1 for k in spec if set(sug(P[k])) == set(sug(S[k])))
    same_order = sum(1 for k in spec if sug(P[k]) == sug(S[k]))
    first_in_other3 = sum(1 for k in spec if sug(P[k])[:1] and sug(P[k])[0] in sug(S[k]))
    same_unsure = sum(1 for k in spec if unsure(P[k]) == unsure(S[k]))
    valid_p = sum(1 for k in spec if P[k]["answer"].get("state") == "suggested")
    valid_s = sum(1 for k in spec if S[k]["answer"].get("state") == "suggested")
    unsure_p = sum(1 for k in spec if unsure(P[k]))
    unsure_s = sum(1 for k in spec if unsure(S[k]))

    # Against the case labels (expected_specialties), the same way for both
    def first_ok(r, c):
        s = sug(r)
        return bool(s) and s[0] in c["expected_specialties"]

    def top3_ok(r, c):
        return bool(set(sug(r)) & set(c["expected_specialties"]))

    lab = [k for k in spec if cases[k[0]].get("expected_specialties")]
    res["specialty"] = {
        "jobs": n,
        "valid_phone": pct(valid_p, n), "valid_server": pct(valid_s, n),
        "same_first_choice": pct(same_first, n),
        "phone_first_in_server_top3": pct(first_in_other3, n),
        "same_three_any_order": pct(same_set, n),
        "same_three_same_order": pct(same_order, n),
        "same_unsure_mark": pct(same_unsure, n),
        "unsure_phone": pct(unsure_p, n), "unsure_server": pct(unsure_s, n),
        "label_first_ok_phone": pct(sum(1 for k in lab if first_ok(P[k], cases[k[0]])), len(lab)),
        "label_first_ok_server": pct(sum(1 for k in lab if first_ok(S[k], cases[k[0]])), len(lab)),
        "label_top3_ok_phone": pct(sum(1 for k in lab if top3_ok(P[k], cases[k[0]])), len(lab)),
        "label_top3_ok_server": pct(sum(1 for k in lab if top3_ok(S[k], cases[k[0]])), len(lab)),
        "first_choice_differs": [
            {"id": k[0], "kind": cases[k[0]]["kind"], "topic": cases[k[0]]["topic"], "phone": sug(P[k]), "server": sug(S[k]),
             "expected": cases[k[0]]["expected_specialties"]}
            for k in spec if sug(P[k])[:1] != sug(S[k])[:1]
        ],
    }
    # Look-first
    m = len(flag)
    red = [k for k in flag if cases[k[0]]["red_flag"]["flag"]]
    calm = [k for k in flag if not cases[k[0]]["red_flag"]["flag"]]
    res["look_first"] = {
        "jobs": m,
        "valid_phone": pct(sum(1 for k in flag if P[k]["answer"]["state"] != "no_answer"), m),
        "valid_server": pct(sum(1 for k in flag if S[k]["answer"]["state"] != "no_answer"), m),
        "same_flag": pct(sum(1 for k in flag if flagged(P[k]) == flagged(S[k])), m),
        "red_flags_caught_phone": pct(sum(1 for k in red if flagged(P[k])), len(red)),
        "red_flags_caught_server": pct(sum(1 for k in red if flagged(S[k])), len(red)),
        "false_alarms_phone": pct(sum(1 for k in calm if flagged(P[k])), len(calm)),
        "false_alarms_server": pct(sum(1 for k in calm if flagged(S[k])), len(calm)),
        "flag_differs": [
            {"id": k[0], "kind": cases[k[0]]["kind"], "topic": cases[k[0]]["topic"], "phone": flagged(P[k]), "server": flagged(S[k]),
             "label": cases[k[0]]["red_flag"]["flag"]}
            for k in flag if flagged(P[k]) != flagged(S[k])
        ],
    }

    def med(xs):
        xs = [x for x in xs if isinstance(x, (int, float))]
        return round(st.median(xs) / 1000.0, 2) if xs else None

    res["speed_s_median"] = {
        "specialty_phone": med([P[k]["jsMs"] for k in spec]),
        "specialty_server": med([S[k]["ms"] for k in spec]),
        "look_first_phone": med([P[k]["jsMs"] for k in flag]),
        "look_first_server": med([S[k]["ms"] for k in flag]),
        "phone_decode_tps": round(st.median([P[k]["decodeTps"] for k in spec if P[k].get("decodeTps")]), 1),
        "server_decode_tps": round(st.median([S[k]["timings"]["predicted_per_second"] for k in spec if S[k].get("timings")]), 1),
        "phone_prefill_tps": round(st.median([P[k]["prefillTps"] for k in both if P[k].get("prefillTps")]), 0),
        "server_prefill_tps": round(st.median([S[k]["timings"]["prompt_per_second"] for k in both if S[k].get("timings")]), 0),
        "prompt_tokens_phone_vs_server_specialty": [
            st.median([P[k]["prefillTokens"] for k in spec if P[k].get("prefillTokens")]),
            st.median([S[k]["promptTokens"] for k in spec if S[k].get("promptTokens")]),
        ],
    }
    print(json.dumps(res, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
