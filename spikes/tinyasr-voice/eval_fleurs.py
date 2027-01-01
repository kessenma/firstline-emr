# Run tasr over FLEURS clips + clinical TTS clips, compute WER/CER, write results JSON.
import json, os, re, subprocess, sys, unicodedata
B = os.environ.get("TASR_SPIKE", os.path.expanduser("~/.hermes/cache/scratch/tinyasr-spike"))
T = f"{B}/tasr/target/release/tasr"
MODELS = {  # fleurs config -> (model file, lang code)
    "en_us": ("en-es-it-pt", "en"), "es_419": ("en-es-it-pt", "es"), "ar_eg": ("ar", "ar"),
    "fa_ir": ("fa", "fa"), "ur_pk": ("hi-mr-ur", "ur"), "tr_tr": ("tr-az", "tr"),
    "fr_fr": ("fr-de", "fr"), "de_de": ("fr-de", "de"),
    "ps_af": ("fa", "fa"),  # no Pashto model: closest script/region model
}
EXTRA = {"ps_af": [("hi-mr-ur", "ur")], "fa_ir": [("en-fa", "fa")]}

def norm(s, lang):
    s = unicodedata.normalize("NFKC", s).lower()
    s = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", s)  # arabic diacritics/tatweel
    s = s.replace("ي", "ی").replace("ك", "ک").replace("ى", "ی").replace("ة", "ه") if lang in ("fa", "ur", "ps") else s
    s = re.sub(r"[^\w\s']", " ", s)
    return s.split()

def ed(a, b):
    d = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        p, d[0] = d[0], i
        for j in range(1, len(b) + 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] != b[j - 1]))
    return d[len(b)]

def run(model, lang, wav, beam):
    r = subprocess.run([T, "file", f"{B}/m/{model}.tzf", lang, wav, "--beam", str(beam)], capture_output=True, text=True)
    m = re.search(r"audio=([\d.]+)s decode=([\d.]+)s", r.stderr)
    return r.stdout.strip(), float(m.group(1)), float(m.group(2))

def lid(wav):
    r = subprocess.run([T, "lid", f"{B}/tinyasr/models/tinylid.bin", wav, "en,ar,fa,ur,tr,es,fr,de,ps"], capture_output=True, text=True)
    m = re.search(r"detect=Some\(\(\"([^\"]+)\", ([\d.]+)\)\)", r.stdout)
    top = re.search(r"top3\(unrestricted\)=(.*) ms", r.stdout)
    return (m.group(1) if m else None), (top.group(1) if top else r.stdout + r.stderr)

def main():
    results = {}
    for cfg, (model, lang) in MODELS.items():
        rows = [l.split("\t") for l in open(f"{B}/fleurs/{cfg}/refs.tsv").read().splitlines()]
        combos = [(model, lang)] + EXTRA.get(cfg, [])
        for (mdl, lg) in combos:
            for beam in (1, 4):
                E = N = CE = CN = empties = 0; audio = dec = 0.0; samples = []
                lids = []
                for name, ref in rows:
                    wav = f"{B}/fleurs/{cfg}/{name}"
                    hyp, a, d = run(mdl, lg, wav, beam)
                    audio += a; dec += d
                    rw, hw = norm(ref, lg), norm(hyp, lg)
                    E += ed(rw, hw); N += len(rw)
                    rc, hc = list("".join(rw)), list("".join(hw))
                    CE += ed(rc, hc); CN += len(rc)
                    if len(hw) < 0.6 * len(rw): empties += 1
                    if len(samples) < 2: samples.append({"ref": ref, "hyp": hyp})
                    if beam == 1 and (mdl, lg) == combos[0]: lids.append(lid(wav))
                key = f"{cfg}|{mdl}:{lg}|beam{beam}"
                results[key] = {"wer": round(100 * E / N, 1), "cer": round(100 * CE / CN, 1), "clips": len(rows),
                                "short_outputs": empties, "rtf_x": round(audio / dec, 0), "samples": samples}
                if lids:
                    results[key]["lid_correct"] = sum(1 for l, _ in lids if l == cfg.split("_")[0])
                    results[key]["lid_examples"] = [l for l, _ in lids[:5]]
                    results[key]["lid_top3_first"] = lids[0][1]
                print(key, {k: v for k, v in results[key].items() if k != "samples"}, flush=True)
    json.dump(results, open(f"{B}/fleurs_results.json", "w"), ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main()
