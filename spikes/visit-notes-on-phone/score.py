#!/usr/bin/env python3
"""Re-score saved results after the expectations in transcripts/*.json change."""
import glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import score, HERE
ts = {json.load(open(p))["id"]: json.load(open(p)) for p in glob.glob(os.path.join(HERE, "transcripts", "*.json"))}
for f in sorted(sys.argv[1:] or glob.glob(os.path.join(HERE, "results", "*.json"))):
    r = json.load(open(f))
    if not r.get("note"):
        print(f"{r['label']:26} {r['transcript']:24} no JSON note (finish={r.get('finish')})"); continue
    r["score"] = score(ts[r["transcript"]], r["note"])
    json.dump(r, open(f, "w"), indent=1)
    s = r["score"]
    print(f"{r['label']:26} {r['transcript']:24} must {s['must_found']}/{s['must_total']}  wrong {s['must_not_hits']}  "
          f"missing {[m['pattern'][0][:18] for m in s['must'] if not m['found']]}  "
          f"wrong-hits {[m['pattern'][0][:24] for m in s['must_not'] if m['hit']]}  "
          f"icd {[(c['code'], c['exists']) for c in s['icd10']]}")
