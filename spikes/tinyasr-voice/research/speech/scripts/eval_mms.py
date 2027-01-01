# MMS-1b-all (reference, ~1B params, fp32 CPU) with per-language adapters on FLEURS. 4 torch threads.
# Usage: eval_mms.py <model_dir>
import sys, time, torch
import soundfile as sf
from transformers import Wav2Vec2ForCTC, AutoProcessor
from asrlib import ROOT, items, append, done_keys

d = sys.argv[1]
torch.set_num_threads(4)
AD = {"en": "eng", "ar": "ara", "fa": "fas", "ur": "urd-script_arabic", "ps": "pus"}
OUT = f"{ROOT}/results/rows.jsonl"
proc = AutoProcessor.from_pretrained(d)
model = Wav2Vec2ForCTC.from_pretrained(d).eval()
done = done_keys(OUT)
cur = None
for it in items("fleurs"):
    lg = AD[it["lang"]]
    eng = "mms-1b-all|forced-t4"
    if (eng, it["key"]) in done: continue
    if lg != cur:
        proc.tokenizer.set_target_lang(lg); model.load_adapter(lg); cur = lg
    x, sr = sf.read(it["path"], dtype="float32")
    t = time.time()
    with torch.inference_mode():
        inp = proc(x, sampling_rate=16000, return_tensors="pt")
        ids = model(**inp).logits.argmax(-1)[0]
    hyp = proc.decode(ids)
    dt = time.time() - t
    append(OUT, {"engine": eng, "key": it["key"], "set": "fleurs", "hyp": hyp, "audio_s": len(x) / sr, "dec_s": dt})
    print(it["key"], hyp[:60], flush=True)
