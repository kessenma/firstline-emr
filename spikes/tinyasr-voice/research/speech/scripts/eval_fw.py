# faster-whisper (CTranslate2) eval: eval_fw.py <engine_name> <model_dir_or_repo> <sets> [modes]
# modes per item: "forced" (FLEURS true language / mixed+cs: the non-English language), "auto" (Whisper LID), "en".
# One CPU thread, int8, beam 5 (faster-whisper default), no VAD filter, no previous-text conditioning.
import os, sys, time
import soundfile as sf
from faster_whisper import WhisperModel
from asrlib import ROOT, items, append, done_keys, audio_secs

name, model, sets = sys.argv[1], sys.argv[2], sys.argv[3].split(",")
modes = sys.argv[4].split(",") if len(sys.argv) > 4 else ["forced", "auto"]
fixed = os.environ.get("FW_LANG")  # fine-tunes that know only one language
OUT = f"{ROOT}/results/rows.jsonl"
threads = int(os.environ.get("FW_THREADS", "1"))
m = WhisperModel(model, device="cpu", compute_type="int8", cpu_threads=threads, num_workers=1)
done = done_keys(OUT)
only = os.environ.get("FW_KEYS", "").split(",") if os.environ.get("FW_KEYS") else None  # key substrings to keep
cap = int(os.environ.get("FW_MAX", "0"))  # at most this many items per key substring (RTF subsets)
seen = {}
for which in sets:
    for it in items(which):
        if only and not any(o in it["key"] for o in only): continue
        if cap:
            o = next(o for o in only if o in it["key"]); seen[o] = seen.get(o, 0) + 1
            if seen[o] > cap: continue
        lang = it["lang"] or it["pair"]
        for mode in modes:
            eng = f"{name}|{mode}" + (f"-t{threads}" if threads != 1 else "")
            if (eng, it["key"]) in done: continue
            lg = fixed or {"forced": lang, "auto": None, "en": "en"}[mode]
            x, _ = sf.read(it["path"], dtype="float32")
            t = time.time()
            nots = os.environ.get("FW_NOTS") == "1"
            segs, info = m.transcribe(x, language=lg, beam_size=5, vad_filter=False, condition_on_previous_text=False, without_timestamps=nots)
            hyp = " ".join(s.text.strip() for s in segs)
            d = time.time() - t
            append(OUT, {"engine": eng, "key": it["key"], "set": which, "hyp": hyp, "audio_s": audio_secs(it["path"]),
                         "dec_s": d, "lid": info.language, "lid_p": round(info.language_probability, 3)})
        print(which, it["key"], flush=True)
