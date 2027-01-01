# Fetch N real code-switched clips per split from Perle-ai/ASR_Code_Switch (MIT), convert to 16 kHz wav.
# Output: cs/<split>/<id>.wav + cs/refs.jsonl (name, split, text, path)
import json, os, subprocess, sys
from huggingface_hub import hf_hub_download

FF = os.path.expanduser("~/.hermes/tools/ffmpeg-9.0.1-darwin-arm64/ffmpeg")
N = int(sys.argv[1]) if len(sys.argv) > 1 else 20
SPLITS = ["persian_english", "egyptian_arabic_english"]
REPO = "Perle-ai/ASR_Code_Switch"
out = open("cs/refs.jsonl", "w") if os.path.isdir("cs") else (os.makedirs("cs") or open("cs/refs.jsonl", "w"))
for sp in SPLITS:
    meta = hf_hub_download(REPO, f"data/{sp}/metadata.jsonl", repo_type="dataset")
    rows = [json.loads(l) for l in open(meta)]
    if sp == SPLITS[0]:
        print("fields:", list(rows[0].keys())[:8])
    rows.sort(key=lambda r: r.get("file_name") or r.get("audio_file"))
    os.makedirs(f"cs/{sp}", exist_ok=True)
    got = 0
    for r in rows:
        fn = r.get("file_name") or ("audio/" + r["audio_file"])
        txt = r["transcript"]
        if not txt or len(txt.split()) < 4:
            continue
        mp3 = hf_hub_download(REPO, f"data/{sp}/{fn}", repo_type="dataset")
        name = os.path.splitext(os.path.basename(fn))[0]
        wav = f"cs/{sp}/{name}.wav"
        subprocess.run([FF, "-loglevel", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", wav], check=True)
        out.write(json.dumps({"name": name, "split": sp, "text": txt, "path": wav}, ensure_ascii=False) + "\n")
        got += 1
        if got >= N:
            break
    print(sp, got, flush=True)
out.close()
