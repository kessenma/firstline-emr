# Aggregate results/rows.jsonl into WER/CER tables (FLEURS per language, mixed per pair/gap/part, real CS).
import json, sys, collections
from asrlib import ROOT, items, score

rows = [json.loads(l) for l in open(f"{ROOT}/results/rows.jsonl")]
meta = {}
for w in ("fleurs", "mixed", "cs"):
    for it in items(w):
        meta[it["key"]] = it

def agg(group):
    E = N = CE = CN = 0; a = d = 0.0; n = 0; lat = latok = 0
    pe = collections.Counter(); pn = collections.Counter()
    for r in group:
        it = meta[r["key"]]
        s = score(it["ref"], r["hyp"], it.get("parts"))
        E += s["E"]; N += s["N"]; CE += s["CE"]; CN += s["CN"]; a += r["audio_s"]; d += r["dec_s"]; n += 1
        lat += s.get("latN", 0); latok += s.get("latOK", 0)
        for p in (s.get("parts", []) if r["set"] != "fleurs" else []):
            k = "en" if p["lang"] == "en" else "X"
            pe[k] += p["E"]; pn[k] += p["N"]
    out = {"n": n, "wer": round(100 * E / max(N, 1), 1), "cer": round(100 * CE / max(CN, 1), 1), "rtfx": round(a / max(d, 1e-9), 1)}
    if pn: out.update({f"wer_{k}": round(100 * pe[k] / max(pn[k], 1), 1) for k in pn})
    if lat: out["en_word_recall"] = round(100 * latok / lat, 1)
    return out

table = collections.OrderedDict()
by = collections.defaultdict(list)
for r in rows:
    it = meta.get(r["key"])
    if not it: continue
    if r["set"] == "fleurs": g = ("fleurs", it["cfg"], "")
    elif r["set"] == "mixed": g = ("mixed", it["pair"], f"gap{int(it['gap']*1000)}")
    else: g = ("cs", it["split"], "")
    by[(r["engine"],) + g].append(r)
res = {"|".join(k): agg(v) for k, v in sorted(by.items())}
json.dump(res, open(f"{ROOT}/results/summary.json", "w"), indent=1)
filt = sys.argv[1] if len(sys.argv) > 1 else ""
for k, v in res.items():
    if filt in k: print(k, v)
