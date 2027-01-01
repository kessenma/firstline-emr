# Show hypotheses for one item key prefix across engines: show.py <key-substring> [engine-substring]
import json, sys
from asrlib import ROOT, items
ref = {}
for w in ("fleurs", "mixed", "cs"):
    for it in items(w): ref[it["key"]] = it["ref"]
ks, es = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "")
shown = set()
for l in open(f"{ROOT}/results/rows.jsonl"):
    r = json.loads(l)
    if ks in r["key"] and es in r["engine"]:
        if r["key"] not in shown:
            print("\n== ", r["key"], "\nREF:", ref[r["key"]]); shown.add(r["key"])
        print(f"  [{r['engine']}] {r['hyp']}" + (f"  (lid={r.get('lid')})" if r.get("lid") else ""))
