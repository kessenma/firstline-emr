"""Turn score.mjs markdown output into research-llm.md-style rows for the chosen models.
usage: python3 format_rows.py tables.md model1 model2 ...
"""
import re
import sys

text = open(sys.argv[1]).read()
models = sys.argv[2:]


def section(title_start):
    i = text.find(title_start)
    if i < 0:
        return ""
    j = text.find("\n## ", i + 3)
    return text[i: j if j > 0 else len(text)]


def rows(sec, first_col_header=None):
    """Return {model: [cells]} for every markdown table row in sec (first table after header match)."""
    out = {}
    for line in sec.split("\n"):
        if not line.startswith("| ") or line.startswith("| model") or line.startswith("| ---"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        out.setdefault(cells[0], []).append(cells[1:])
    return out


inc = rows(section("## INCLUDE 0-shot"))
bb = rows(section("## Belebele"))
ex_asis = rows(section("## Extraction, app as-is"))
ex_L = rows(section('## Extraction, prompt + "same language'))
pr_L = rows(section('## Proofreading, prompt + "same language'))

print("### INCLUDE 0-shot (lenient %)")
print("| model | ar | fa | tr | ur | de | es | fr | health (n=116) | licence (n=123) | general (n=461) | all | format errors: no bare letter / no letter at all (of 700) |")
print("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
for m in models:
    if m not in inc:
        continue
    c = inc[m][0]
    strip = lambda s: re.sub(r"\s*\(n=\d+\)", "", s)
    fe = c[12].replace(" of 700", "")
    print(f"| {m} | {' | '.join(c[0:7])} | {strip(c[7])} | {strip(c[8])} | {strip(c[9])} | {c[10]} | {fe} |")

print("\n### Belebele (%)")
print("| model | Arabic | Persian | Urdu | Pashto |")
print("| --- | --- | --- | --- | --- |")
for m in models:
    if m in bb:
        c = bb[m][0]
        print(f"| {m} | {c[0]} | {c[1]} | {c[2]} | {c[3]} |")


def detail(tbl, m):
    # the detail table is the second table in the section: cells = fact, parsed, strict, fellback, empty, lang, lost, extra, numbers, median s, median tokens
    for c in tbl.get(m, []):
        if len(c) == 11:
            return c
    return None


print("\n### Extraction, app prompts as they are")
print("| model | facts in right field % | app-parsed JSON | fell back to raw transcript | output in input language | drug names lost/garbled (of 126) | drugs swapped/invented | median s/job (Mac GPU) |")
print("| --- | --- | --- | --- | --- | --- | --- | --- |")
for m in models:
    c = detail(ex_asis, m)
    if c:
        print(f"| {m} | {c[0]} | {c[1]} | {c[3]} | {c[5]} | {c[6]} | {c[7]} | {c[9]} |")

print("\n### Extraction with the same-language sentence")
print("| model | facts % | per language en/de/es/fr/tr/ar/fa/ur/ps | in input language | drug lost/garbled | drugs swapped | fell back | median s/job | proofreading caught / drug changed / number changed / switched language |")
print("| --- | --- | --- | --- | --- | --- | --- | --- | --- |")
for m in models:
    c = detail(ex_L, m)
    per = None
    for r in ex_L.get(m, []):
        if len(r) == 10:
            per = "/".join(x.split("/")[0] for x in r[:9])
    p = None
    for r in pr_L.get(m, []):
        if len(r) == 10:
            parts = [x.strip() for x in r[9].split("/")]
            p = f"{parts[0]} / {parts[3]} / {parts[4]} / {parts[5]}"
    if c:
        print(f"| {m} | {c[0]} | {per} | {c[5]} | {c[6]} | {c[7]} | {c[3]} | {c[9]} | {p} |")
