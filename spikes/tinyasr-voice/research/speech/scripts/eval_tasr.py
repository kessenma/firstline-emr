# Run TinyASR (tasr CLI, one thread, beam 4) over FLEURS, mixed and real code-switch clips.
import os, re, subprocess, sys
from asrlib import ROOT, items, append, done_keys

T = f"{ROOT}/tasr/target/release/tasr"
LID = f"{ROOT}/tinyasr/models/tinylid.bin"
OUT = f"{ROOT}/results/rows.jsonl"
os.environ["TASR_SPIKE"] = ROOT
M = lambda n: f"{ROOT}/m/{n}.tzf"
EN = "en-es-it-pt:en"

FLEURS_ENGINES = {"en": ["en-es-it-pt:en", "en-fa:en"], "ar": ["ar:ar", "ar:ar-EG"], "fa": ["fa:fa", "en-fa:fa"],
                  "ur": ["hi-mr-ur:ur"], "ps": ["fa:fa", "hi-mr-ur:ur"]}
SEGMAP = {"fa": f"en={M('en-fa')}:en,fa={M('en-fa')}:fa", "ar": f"en={M('en-es-it-pt')}:en,ar={M('ar')}:ar",
          "ur": f"en={M('en-es-it-pt')}:en,ur={M('hi-mr-ur')}:ur", "tr": f"en={M('en-es-it-pt')}:en,tr={M('tr-az')}:tr"}
MIX_ENGINES = {"fa": ["en-fa:en", "en-fa:fa", "fa:fa", EN], "ar": ["ar:ar", EN], "ur": ["hi-mr-ur:ur", EN], "tr": ["tr-az:tr", EN]}
CS_ENGINES = {"fa": ["en-fa:fa", "en-fa:en", "fa:fa"], "ar": ["ar:ar", "ar:ar-EG", EN]}

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    m = re.search(r"audio=([\d.]+)s decode=([\d.]+)s", r.stderr)
    if not m:
        raise RuntimeError(r.stderr[-500:])
    segs = [l for l in r.stderr.splitlines() if l.startswith("seg ")]
    return r.stdout.strip(), float(m.group(1)), float(m.group(2)), segs

def main(sets):
    done = done_keys(OUT)
    for which in sets:
        for it in items(which):
            lang = it["lang"] or it["pair"]
            table = {"fleurs": FLEURS_ENGINES, "mixed": MIX_ENGINES, "cs": CS_ENGINES}[which]
            jobs = [(f"tinyasr|{e}", [T, "file", M(e.split(":")[0]), e.split(":")[1], it["path"], "--beam", "4"]) for e in table.get(lang, [])]
            if which in ("mixed", "cs"):
                for sp in ("vad", "lid"):
                    jobs.append((f"tinyasr-seg-{sp}|{lang}", [T, "seg", LID, SEGMAP[lang], it["path"], "--split", sp, "--beam", "4"]))
            for eng, cmd in jobs:
                if (eng, it["key"]) in done: continue
                hyp, a, d, segs = run(cmd)
                row = {"engine": eng, "key": it["key"], "set": which, "hyp": hyp, "audio_s": a, "dec_s": d}
                if segs: row["segs"] = segs
                append(OUT, row)
            print(which, it["key"], flush=True)

if __name__ == "__main__":
    os.makedirs(f"{ROOT}/results", exist_ok=True)
    main(sys.argv[1].split(",") if len(sys.argv) > 1 else ["fleurs", "mixed", "cs"])
