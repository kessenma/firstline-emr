# Print markdown tables from results/summary.json (run score.py first).
import json, collections
from asrlib import ROOT
S = json.load(open(f"{ROOT}/results/summary.json"))
nm = lambda e: e.replace("|", " · ")
def get(eng, *g):
    return S.get("|".join((eng,) + g))
engines = sorted({k.split("|fleurs|")[0] for k in S if "|fleurs|" in k} | {k.split("|mixed|")[0] for k in S if "|mixed|" in k} | {k.split("|cs|")[0] for k in S if "|cs|" in k})

print("### FLEURS test, 20 clips per language: WER / CER (%), RTFx = audio seconds per decode second\n")
L = ["en_us", "ar_eg", "fa_ir", "ur_pk", "ps_af"]
print("| engine | " + " | ".join(L) + " | RTFx (mean) |")
print("|---|" + "---|" * (len(L) + 1))
for e in engines:
    cells, rt = [], []
    for l in L:
        v = get(e, "fleurs", l, "")
        cells.append(f"{v['wer']} / {v['cer']}" if v else "")
        if v: rt.append(v["rtfx"])
    if any(cells):
        print(f"| {nm(e)} | " + " | ".join(cells) + f" | {round(sum(rt)/len(rt),1) if rt else ''} |")

print("\n### Synthetic code-switch clips (FLEURS English sentence + other-language sentence), 10 per cell: WER English part / WER other part (%)\n")
P = [(p, g) for p in ("fa", "ar", "ur", "tr") for g in ("gap0", "gap600")]
print("| engine | " + " | ".join(f"{p} {g}" for p, g in P) + " |")
print("|---|" + "---|" * len(P))
for e in engines:
    cells = []
    for p, g in P:
        v = get(e, "mixed", p, g)
        cells.append((f"{v.get('wer_en','')} / {v.get('wer_X','')}" + (f" (n={v['n']})" if v['n'] < 10 else "")) if v and not ('mask' in e and p == 'tr') else "")
    if any(cells):
        print(f"| {nm(e)} | " + " | ".join(cells) + " |")

print("\n### Real intra-sentence code-switch (Perle-ai/ASR_Code_Switch), 20 clips each: WER all / WER non-English words / English-word recall (%)\n")
C = ["persian_english", "egyptian_arabic_english"]
print("| engine | " + " | ".join(C) + " |")
print("|---|" + "---|" * len(C))
for e in engines:
    cells = []
    for c in C:
        v = get(e, "cs", c, "")
        cells.append(f"{v['wer']} / {v.get('wer_X','')} / {v.get('en_word_recall','')}" if v else "")
    if any(cells):
        print(f"| {nm(e)} | " + " | ".join(cells) + " |")
