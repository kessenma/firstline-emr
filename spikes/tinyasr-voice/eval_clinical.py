# Clinical TTS dictation: WER per variant, and which key clinical terms came through.
import json, re, subprocess, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from eval_fleurs import norm, ed, B, T
CL = f"{B}/clinical"
M = {"en": "en-es-it-pt", "es": "en-es-it-pt", "de": "fr-de", "fr": "fr-de"}
TERMS = {
 "en_ortho1": ["comminuted", "intra-articular", "volar", "kirschner", "fluoroscopy", "distal radius"],
 "en_ortho2": ["debridement", "fixator", "intramedullary", "cefazolin", "weight bearing", "suture"],
 "en_anes": ["asa", "cholecystectomy", "propofol", "fentanyl", "rocuronium", "endotracheal", "sevoflurane", "ondansetron", "extubated"],
 "en_general": ["cough", "38.9", "94", "room air", "crackles", "pneumonia", "amoxicillin", "90 milligrams"],
 "de_ortho": ["reposition", "radiusfraktur", "palmaren", "winkelstabilen", "durchleuchtung", "fadenzug"],
 "de_general": ["fieber", "husten", "sauerstoffsättigung", "rasselgeräusche", "pneumonie", "amoxicillin"],
 "es_general": ["fiebre", "tos", "saturación", "estertores", "neumonía", "amoxicilina"],
 "fr_general": ["fièvre", "toux", "saturation", "crépitants", "pneumonie", "amoxicilline"],
}
def main():
    out = {}
    for k, terms in TERMS.items():
        lang = k.split("_")[0]
        ref = open(f"{CL}/{k}.txt").read()
        for variant in ("", "_p", "_p_noisy"):
            for beam in (1, 4):
                for hot in ([] if lang != "en" else [None, f"{CL}/hot_ortho.txt"]) or [None]:
                    args = [T, "file", f"{B}/m/{M[lang]}.tzf", lang, f"{CL}/{k}{variant}.wav", "--beam", str(beam)]
                    if hot: args += ["--hot", hot]
                    hyp = subprocess.run(args, capture_output=True, text=True).stdout.strip()
                    rw, hw = norm(ref, lang), norm(hyp, lang)
                    wer = round(100 * ed(rw, hw) / len(rw), 1)
                    hl = hyp.lower()
                    hits = [t for t in terms if t in hl]
                    key = f"{k}{variant or '_raw'}|beam{beam}|{'hot' if hot else 'nohot'}"
                    out[key] = {"wer": wer, "terms": f"{len(hits)}/{len(terms)}", "missed": [t for t in terms if t not in hits], "hyp": hyp}
                    print(key, wer, f"{len(hits)}/{len(terms)}", out[key]["missed"], flush=True)
    json.dump(out, open(f"{B}/clinical_results.json", "w"), ensure_ascii=False, indent=1)

if __name__ == '__main__':
    main()
