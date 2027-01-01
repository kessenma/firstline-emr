# Print segment language labels of the seg engines for mixed clips: seglabels.py <engine-substring> <key-substring>
import json, re, sys
from asrlib import ROOT
for l in open(f"{ROOT}/results/rows.jsonl"):
    r = json.loads(l)
    if sys.argv[1] in r["engine"] and sys.argv[2] in r["key"] and r.get("segs"):
        labs = [re.match(r"seg ([\d.]+)-([\d.]+)s \[(\w+)\]", s).groups() for s in r["segs"]]
        print(r["key"].split("/")[-1], " ".join(f"{a}-{b}:{c}" for a, b, c in labs))
