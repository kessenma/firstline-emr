#!/usr/bin/env python3
"""Summarise the in-app runs and compare them with the server's answers. Python 3.9 stdlib.

  python3 score.py results/results-gpu-cold.jsonl results/results-gpu-10x.jsonl \
      --server results/server-mac-q4km.jsonl --drive results/drive-gpu-10x.json --idle results/idle-before.json
"""
import argparse, json, statistics as st

UNSURE_BELOW = 90


def rows(path):
    return [json.loads(l) for l in open(path, encoding="utf-8") if l.strip()]


def med(xs):
    xs = [x for x in xs if isinstance(x, (int, float))]
    return (round(st.median(xs), 2), round(min(xs), 2), round(max(xs), 2)) if xs else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("phone", nargs="+")
    ap.add_argument("--server")
    ap.add_argument("--drive")
    ap.add_argument("--idle")
    a = ap.parse_args()
    server = {}
    if a.server:
        for r in rows(a.server):
            server.setdefault(r["id"], r["answer"])
    out = {}
    for path in a.phone:
        rs = rows(path)
        valid = [r for r in rs if r["answer"]["state"] == "suggested"]
        s = {
            "jobs": len(rs),
            "valid": len(valid),
            "js_ms": med([r["jsMs"] for r in rs]),
            "ttft_ms": med([r["ttftMs"] for r in rs]),
            "prefill_tokens": med([r.get("prefillTokens") for r in rs]),
            "decode_tokens": med([r.get("decodeTokens") for r in rs]),
            "prefill_tps": med([r.get("prefillTps") for r in rs]),
            "decode_tps": med([r.get("decodeTps") for r in rs]),
            "cpu_rss_mb_peak": max(r.get("hwmMb") or 0 for r in rs),
        }
        # Same answer in every repeat (greedy)?
        by = {}
        for r in rs:
            by.setdefault(r["id"], set()).add(json.dumps(r["answer"], sort_keys=True))
        s["identical_across_runs"] = {k: len(v) == 1 for k, v in by.items()}
        # Per-run time, to see heat slow it down.
        runs = {}
        for r in rs:
            runs.setdefault(r.get("run", 0), []).append(r["jsMs"])
        s["median_ms_per_run"] = {k: round(st.median(v)) for k, v in sorted(runs.items())}
        if server:
            cmp = {}
            for r in rs:
                if r.get("run", 0) != 0:
                    continue
                p, q = r["answer"], server.get(r["id"])
                if not q:
                    continue
                ps, qs = p.get("suggestions", []), q.get("suggestions", [])
                cmp[r["id"]] = {
                    "phone": ps, "server": qs,
                    "same_first": bool(ps and qs and ps[0] == qs[0]),
                    "same_three_any_order": set(ps) == set(qs),
                    "same_order": ps == qs,
                    "phone_conf": p.get("confidence"), "server_conf": q.get("confidence"),
                    "same_unsure": (p.get("confidence", 0) < UNSURE_BELOW) == (q.get("confidence", 0) < UNSURE_BELOW),
                }
            s["vs_server"] = cmp
            s["vs_server_counts"] = {k: sum(1 for c in cmp.values() if c[k]) for k in ["same_first", "same_three_any_order", "same_order", "same_unsure"]}
        out[path] = s
    if a.drive:
        d = json.load(open(a.drive))
        sm = [x for x in d["samples"] if x.get("pss_kb")]
        idle = None
        if a.idle:
            idle = st.median([x.get("usb_w", 0) for x in json.load(open(a.idle))])
        busy = [x["usb_w"] for x in sm if x.get("jobs_done", 0) > 0 and "usb_w" in x]
        first = next((x for x in sm if x.get("jobs_done", 0) > 0), sm[0])
        out["drive"] = {
            "pss_gb_peak": round(max(x["pss_kb"] for x in sm) / 1048576, 2),
            "graphics_gb_peak": round(max(x.get("Graphics", 0) for x in sm) / 1048576, 2),
            "usb_w_idle": idle,
            "usb_w_mean_running": round(st.mean(busy), 2) if busy else None,
            "skin_c": [first.get("skin_c"), d["peak"].get("skin_c")],
            "soc_c": [first.get("soc_c"), d["peak"].get("soc_c")],
            "gpu_c_peak": d["peak"].get("gpu_c"),
            "battery_c": [d["before"].get("batt_c"), d["peak"].get("batt_c")],
            "thermal_max": d["peak"].get("thermal"),
            "level": [d["before"].get("level"), d["after"].get("level")],
            "charge_uah": [d["before"].get("charge_uah"), d["after"].get("charge_uah")],
            "status": [d["before"].get("bstatus"), d["after"].get("bstatus")],
            "wake": sorted({x.get("wake") for x in d["samples"] if x.get("wake")}),
            "wall_s": d["wall_s_mac"],
        }
    print(json.dumps(out, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
