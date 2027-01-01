# Check results/rows.jsonl parses; drop broken lines (writes a .bak first).
import json, shutil
from asrlib import ROOT
p = f"{ROOT}/results/rows.jsonl"
good, bad = [], 0
for l in open(p):
    try: json.loads(l); good.append(l if l.endswith("\n") else l + "\n")
    except Exception: bad += 1
if bad:
    shutil.copy(p, p + ".bak"); open(p, "w").writelines(good)
print("rows", len(good), "broken", bad)
