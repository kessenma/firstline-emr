# Write hotword lists from the English (Latin) words of the real code-switch references:
# cs/hot_<pair>.txt = every English word/phrase found in that split's 20 references (a stand-in for a domain term list).
import json, re, collections
from asrlib import ROOT
by = collections.defaultdict(list)
for l in open(f"{ROOT}/cs/refs.jsonl"):
    r = json.loads(l)
    # runs of Latin words = phrases ("business plan", "market size")
    for m in re.finditer(r"[A-Za-z][A-Za-z'\-]*(?:\s+[A-Za-z][A-Za-z'\-]*)*", r["text"]):
        by[r["split"]].append(m.group(0).strip())
for sp, ph in by.items():
    uniq = sorted(set(ph), key=str.lower)
    open(f"{ROOT}/cs/hot_{sp}.txt", "w").write("\n".join(uniq) + "\n")
    print(sp, len(uniq), uniq[:12])
