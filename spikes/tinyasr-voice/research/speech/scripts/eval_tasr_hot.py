# TinyASR on the real code-switch clips with an English hotword list (context biasing), several scores.
# The list holds the English words of all 20 references of the split: an optimistic stand-in for a domain term list.
import os, re, subprocess
from asrlib import ROOT, items, append, done_keys
T = f"{ROOT}/tasr/target/release/tasr"; os.environ["TASR_SPIKE"] = ROOT
OUT = f"{ROOT}/results/rows.jsonl"
CFG = {"persian_english": ("en-fa", "fa"), "egyptian_arabic_english": ("ar", "ar")}
done = done_keys(OUT)
# big list: both splits' English terms + the spike's 192 clinical terms (most of them absent from any clip)
SP = os.path.expanduser("~/ws/firstline-emr-feat/tinyasr-voice/spikes/tinyasr-voice/clinical")
big = set()
for f in [f"{ROOT}/cs/hot_persian_english.txt", f"{ROOT}/cs/hot_egyptian_arabic_english.txt", f"{SP}/hot_terms.txt", f"{SP}/hot_ortho.txt"]:
    big |= {l.strip() for l in open(f) if l.strip()}
open(f"{ROOT}/cs/hot_big.txt", "w").write("\n".join(sorted(big)) + "\n")
for it in items("cs"):
    mdl, lg = CFG[it["split"]]
    for sc in ("1", "1.5"):
        eng = f"tinyasr+hotbig{sc}|{mdl}:{lg}"
        if (eng, it["key"]) in done: continue
        r = subprocess.run([T, "file", f"{ROOT}/m/{mdl}.tzf", lg, it["path"], "--beam", "4", "--hot", f"{ROOT}/cs/hot_big.txt", "--score", sc], capture_output=True, text=True)
        m = re.search(r"audio=([\d.]+)s decode=([\d.]+)s", r.stderr)
        append(OUT, {"engine": eng, "key": it["key"], "set": "cs", "hyp": r.stdout.strip(), "audio_s": float(m.group(1)), "dec_s": float(m.group(2))})
for it in items("cs"):
    mdl, lg = CFG[it["split"]]
    for sc in ("1.5", "3", "5"):
        eng = f"tinyasr+hot{sc}|{mdl}:{lg}"
        if (eng, it["key"]) in done: continue
        r = subprocess.run([T, "file", f"{ROOT}/m/{mdl}.tzf", lg, it["path"], "--beam", "4", "--hot", f"{ROOT}/cs/hot_{it['split']}.txt", "--score", sc], capture_output=True, text=True)
        m = re.search(r"audio=([\d.]+)s decode=([\d.]+)s", r.stderr)
        append(OUT, {"engine": eng, "key": it["key"], "set": "cs", "hyp": r.stdout.strip(), "audio_s": float(m.group(1)), "dec_s": float(m.group(2))})
print("done")
