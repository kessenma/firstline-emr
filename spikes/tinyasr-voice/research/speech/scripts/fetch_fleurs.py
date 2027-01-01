# Stream the first N clips of each FLEURS test tarball (no full download), keep transcripts.
import csv, io, os, sys, tarfile, urllib.request, subprocess
N = int(sys.argv[1]) if len(sys.argv) > 1 else 15
LANGS = sys.argv[2].split(",") if len(sys.argv) > 2 else ["en_us","ar_eg","fa_ir","ur_pk","tr_tr","es_419","fr_fr","de_de","ps_af"]
base = "https://huggingface.co/datasets/google/fleurs/resolve/main/data"
for lang in LANGS:
    out = f"fleurs/{lang}"; os.makedirs(out, exist_ok=True)
    tsv = urllib.request.urlopen(f"{base}/{lang}/test.tsv").read().decode()
    refs = {}
    for row in tsv.splitlines():
        p = row.split("\t")
        refs[p[1]] = p[2]  # raw transcription
    got = []
    with urllib.request.urlopen(f"{base}/{lang}/audio/test.tar.gz") as r:
        with tarfile.open(fileobj=r, mode="r|gz") as tf:
            for m in tf:
                if not m.isfile() or not m.name.endswith(".wav"): continue
                name = os.path.basename(m.name)
                if name not in refs: continue
                data = tf.extractfile(m).read()
                src = f"{out}/{name}"
                open(src, "wb").write(data)
                # normalize to 16k mono s16
                subprocess.run(["ffmpeg","-loglevel","error","-y","-i",src,"-ac","1","-ar","16000","-sample_fmt","s16",src+".16k.wav"],check=True)
                os.replace(src+".16k.wav", src)
                got.append(name)
                if len(got) >= N: break
    with open(f"{out}/refs.tsv","w") as f:
        for g in got: f.write(f"{g}\t{refs[g]}\n")
    print(lang, len(got), flush=True)
