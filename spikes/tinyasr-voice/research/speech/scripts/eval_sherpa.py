# sherpa-onnx eval (one thread): eval_sherpa.py <kind> <engine_name> <model_dir> <sets>
# kind: omni (Omnilingual CTC), dolphin (Dolphin CTC), qwen3 (Qwen3-ASR int8). No language hint (auto) for all.
import os, sys, time, glob
import soundfile as sf
import sherpa_onnx as so
from asrlib import ROOT, items, append, done_keys

kind, name, d, sets = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(",")
OUT = f"{ROOT}/results/rows.jsonl"
th = int(os.environ.get("SO_THREADS", "1"))
pick = lambda pat: sorted(glob.glob(f"{d}/{pat}"))[0]
if kind == "omni":
    rec = so.OfflineRecognizer.from_omnilingual_asr_ctc(model=pick("model*.onnx"), tokens=f"{d}/tokens.txt", num_threads=th)
elif kind == "dolphin":
    rec = so.OfflineRecognizer.from_dolphin_ctc(model=pick("model*.onnx"), tokens=f"{d}/tokens.txt", num_threads=th)
elif kind == "qwen3":
    rec = so.OfflineRecognizer.from_qwen3_asr(conv_frontend=f"{d}/conv_frontend.onnx", encoder=pick("encoder*.onnx"),
                                             decoder=pick("decoder*.onnx"), tokenizer=f"{d}/tokenizer", num_threads=th,
                                             max_new_tokens=256)
done = done_keys(OUT)
eng = f"{name}|auto" + (f"-t{th}" if th != 1 else "")
for which in sets:
    for it in items(which):
        if (eng, it["key"]) in done: continue
        x, sr = sf.read(it["path"], dtype="float32")
        t = time.time()
        s = rec.create_stream(); s.accept_waveform(sr, x); rec.decode_stream(s)
        hyp = s.result.text
        dt = time.time() - t
        row = {"engine": eng, "key": it["key"], "set": which, "hyp": hyp, "audio_s": len(x) / sr, "dec_s": dt}
        if getattr(s.result, "lang", ""): row["lid"] = s.result.lang
        append(OUT, row)
        print(which, it["key"], hyp[:60], flush=True)
