# Omnilingual CTC 300M v2 with a script mask (app-side fix for CTC models without language conditioning):
# only tokens in the Arabic script (plus blank/space/digits) may win the per-frame argmax. onnxruntime, 1 thread.
# Usage: eval_omni_mask.py <model_dir> <key-substrings comma list>
import sys, time, unicodedata
import numpy as np, soundfile as sf, onnxruntime as ort
from asrlib import ROOT, items, append, done_keys

d, keys = sys.argv[1], sys.argv[2].split(",")
OUT = f"{ROOT}/results/rows.jsonl"
so = ort.SessionOptions(); so.intra_op_num_threads = 1; so.inter_op_num_threads = 1
sess = ort.InferenceSession(f"{d}/model.int8.onnx", so, providers=["CPUExecutionProvider"])
toks = {}
for l in open(f"{d}/tokens.txt", encoding="utf-8"):
    p = l.rstrip("\n").rsplit(" ", 1)
    if len(p) == 2: toks[int(p[1])] = p[0]
V = max(toks) + 1
def arab_ok(t):
    if t in ("<s>", "</s>", "<pad>", "<unk>") or t.strip() == "" or t == "|": return True
    return all(("\u0600" <= c <= "\u06FF") or ("\u0750" <= c <= "\u077F") or ("\uFB50" <= c <= "\uFEFF") or c.isdigit() or c in "'-" for c in t)
mask = np.array([0.0 if arab_ok(toks.get(i, "")) else -1e9 for i in range(V)], dtype=np.float32)
print("allowed tokens:", int((mask == 0).sum()), "of", V, flush=True)
inp = sess.get_inputs()[0].name
eng = "omniasr-ctc-300m-v2+arabic-mask|auto"
done = done_keys(OUT)
for which in ("fleurs", "mixed", "cs"):
    for it in items(which):
        if not any(k in it["key"] for k in keys) or (eng, it["key"]) in done: continue
        x, sr = sf.read(it["path"], dtype="float32")
        t = time.time()
        xn = ((x - x.mean()) / (x.std() + 1e-5)).astype(np.float32)[None, :]
        lg = sess.run(None, {inp: xn})[0][0]
        ids = (lg + mask).argmax(-1)
        out, prev = [], -1
        for i in ids:
            if i != prev and i != 0: out.append(toks.get(int(i), ""))
            prev = i
        hyp = "".join(out).replace("|", " ")
        hyp = " ".join(hyp.split())
        dt = time.time() - t
        append(OUT, {"engine": eng, "key": it["key"], "set": which, "hyp": hyp, "audio_s": len(x) / sr, "dec_s": dt})
        print(it["key"], hyp[:60], flush=True)
