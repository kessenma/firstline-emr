# Head-to-head: Apple SpeechTranscriber vs tinyasr (beam1, beam4+hotwords) on clinical TTS + FLEURS.
import json, re, subprocess, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from eval_fleurs import norm, ed, B, T
from eval_clinical import TERMS, M
CL = f"{B}/clinical"
APPLE = f"{B}/apple/apple_stt"
LOC = {"en": "en-US", "es": "es-MX", "fr": "fr-FR", "de": "de-DE", "ur": "ur-IN"}

def apple(lang, wav):
    r = subprocess.run([APPLE, LOC[lang], wav], capture_output=True, text=True, timeout=600)
    return r.stdout.strip()

def tiny(model, lang, wav, beam, hot=None):
    args = [T, "file", f"{B}/m/{model}.tzf", lang, wav, "--beam", str(beam)]
    if hot: args += ["--hot", hot, "--score", "3"]
    return subprocess.run(args, capture_output=True, text=True).stdout.strip()

def score(ref, hyp, lang):
    rw, hw = norm(ref, lang), norm(hyp, lang)
    return round(100 * ed(rw, hw) / len(rw), 1)

res = {"clinical": {}, "fleurs": {}}
for k, terms in TERMS.items():
    lang = k.split("_")[0]
    ref = open(f"{CL}/{k}.txt").read()
    wav = f"{CL}/{k}_p.wav"
    hyps = {"apple": apple(lang, wav), "tiny_b1": tiny(M[lang], lang, wav, 1), "tiny_b4_hot": tiny(M[lang], lang, wav, 4, f"{CL}/hot_terms.txt" if lang == "en" else None)}
    row = {}
    for name, h in hyps.items():
        hits = [t for t in terms if t in h.lower()]
        row[name] = {"wer": score(ref, h, lang), "terms": f"{len(hits)}/{len(terms)}", "hyp": h}
    res["clinical"][k] = row
    print(k, {n: (v["wer"], v["terms"]) for n, v in row.items()}, flush=True)

FM = {"en_us": ("en-es-it-pt", "en"), "es_419": ("en-es-it-pt", "es"), "fr_fr": ("fr-de", "fr"), "de_de": ("fr-de", "de"), "ur_pk": ("hi-mr-ur", "ur")}
for cfg, (model, lang) in FM.items():
    rows = [l.split("\t") for l in open(f"{B}/fleurs/{cfg}/refs.tsv").read().splitlines()]
    tot = {"apple": [0, 0], "tiny_b4": [0, 0]}
    for name, ref in rows:
        wav = f"{B}/fleurs/{cfg}/{name}"
        rw = norm(ref, lang)
        for n, h in (("apple", apple(lang, wav)), ("tiny_b4", tiny(model, lang, wav, 4))):
            tot[n][0] += ed(rw, norm(h, lang)); tot[n][1] += len(rw)
    res["fleurs"][cfg] = {n: round(100 * e / c, 1) for n, (e, c) in tot.items()}
    print(cfg, res["fleurs"][cfg], flush=True)
json.dump(res, open(f"{B}/apple_vs_tiny.json", "w"), ensure_ascii=False, indent=1)
