# Build synthetic code-switched clips from FLEURS: English sentence + other-language sentence
# (alternating order), with no pause (edge silence trimmed by energy) and with a 0.6 s pause.
# Output: mixed/<name>.wav + mixed/refs.jsonl (name, parts=[{lang, text}], gap)
import json, os
import numpy as np, soundfile as sf

OTHERS = ["fa_ir", "ar_eg", "ur_pk", "tr_tr"]
N = 10  # pairs per language
os.makedirs("mixed", exist_ok=True)

def refs(lang):
    return [l.split("\t") for l in open(f"fleurs/{lang}/refs.tsv").read().splitlines()]

def trimmed(path):
    """Cut to Silero VAD's first..last voiced chunk (tasr vadrange), keeping 60 ms margins."""
    import subprocess
    x, sr = sf.read(path, dtype="int16")
    assert sr == 16000
    env = dict(os.environ, TASR_SPIKE=os.getcwd())
    s, e = map(int, subprocess.run(["tasr/target/release/tasr", "vadrange", path], capture_output=True, text=True, env=env, check=True).stdout.split())
    return x[max(s - 960, 0): e + 960]

en = refs("en_us")
out = open("mixed/refs.jsonl", "w")
stats = []
for lang in OTHERS:
    xs = refs(lang)
    for i in range(N):
        e_name, e_txt = en[i]
        x_name, x_txt = xs[i]
        e_pcm, x_pcm = trimmed(f"fleurs/en_us/{e_name}"), trimmed(f"fleurs/{lang}/{x_name}")
        order = "enX" if i % 2 == 0 else "Xen"
        for gap in (0.0, 0.6):
            sil = np.zeros(int(gap * 16000), np.int16)
            lead = np.zeros(4000, np.int16)
            a, b = (e_pcm, x_pcm) if order == "enX" else (x_pcm, e_pcm)
            pcm = np.concatenate([lead, a, sil, b, lead])
            parts = [{"lang": "en", "text": e_txt}, {"lang": lang[:2], "text": x_txt}]
            if order == "Xen": parts = parts[::-1]
            name = f"{lang[:2]}_{i:02d}_{order}_gap{int(gap*1000)}"
            sf.write(f"mixed/{name}.wav", pcm, 16000, subtype="PCM_16")
            out.write(json.dumps({"name": name, "pair": lang[:2], "gap": gap, "order": order, "parts": parts}, ensure_ascii=False) + "\n")
out.close()
print("done", len(OTHERS) * N * 2)
