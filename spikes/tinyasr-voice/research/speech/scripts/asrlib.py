# Shared helpers: test items, text normalisation, WER/CER, per-part attribution, result rows.
import json, os, re, unicodedata, wave

ROOT = os.path.dirname(os.path.abspath(__file__))
FLEURS = ["en_us", "ar_eg", "fa_ir", "ur_pk", "ps_af"]  # tr_tr is fetched only for the mixed clips

def audio_secs(path):
    with wave.open(path) as w:
        return w.getnframes() / w.getframerate()

def items(which):
    """Yield dicts: key, path, lang (2-letter, None for mixed), ref (str), parts (mixed only)."""
    if which == "fleurs":
        for cfg in FLEURS:
            for l in open(f"{ROOT}/fleurs/{cfg}/refs.tsv").read().splitlines():
                name, ref = l.split("\t")
                yield {"key": f"fleurs/{cfg}/{name}", "path": f"{ROOT}/fleurs/{cfg}/{name}", "lang": cfg[:2], "cfg": cfg, "ref": ref}
    elif which == "mixed":
        for l in open(f"{ROOT}/mixed/refs.jsonl"):
            r = json.loads(l)
            yield {"key": f"mixed/{r['name']}", "path": f"{ROOT}/mixed/{r['name']}.wav", "lang": None, "pair": r["pair"],
                   "gap": r["gap"], "parts": r["parts"], "ref": " ".join(p["text"] for p in r["parts"])}
    elif which == "cs":
        for l in open(f"{ROOT}/cs/refs.jsonl"):
            r = json.loads(l)
            yield {"key": f"cs/{r['split']}/{r['name']}", "path": f"{ROOT}/{r['path']}", "lang": None,
                   "pair": "fa" if r["split"].startswith("persian") else "ar", "split": r["split"], "ref": r["text"]}

DIG = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

def norm(s):
    s = unicodedata.normalize("NFKC", s).lower().translate(DIG)
    s = re.sub(r"[\u064B-\u065F\u0670\u0640]", "", s)  # Arabic diacritics / tatweel
    s = s.replace("ي", "ی").replace("ك", "ک").replace("ى", "ی").replace("ة", "ه").replace("ۀ", "ه").replace("ہ", "ه").replace("ۂ", "ه")
    s = s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا")  # alef variants (lenient, applied to ref and hyp alike)
    s = s.replace("\u200c", "").replace("\u200f", "").replace("\u200e", "")  # ZWNJ / direction marks: join (می‌شود = میشود)
    s = re.sub(r"[^\w\s']", " ", s)
    return s.split()

def is_latin(w):
    return bool(re.search(r"[a-z]", w))

def align(r, h):
    """Levenshtein alignment; returns list of ops (op, ref_index or None)."""
    n, m = len(r), len(h)
    d = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1): d[i][0] = i
    for j in range(m + 1): d[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            d[i][j] = min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (r[i-1] != h[j-1]))
    ops, i, j = [], n, m
    while i > 0 or j > 0:
        if i > 0 and j > 0 and d[i][j] == d[i-1][j-1] + (r[i-1] != h[j-1]):
            ops.append(("ok" if r[i-1] == h[j-1] else "sub", i - 1)); i -= 1; j -= 1
        elif i > 0 and d[i][j] == d[i-1][j] + 1:
            ops.append(("del", i - 1)); i -= 1
        else:
            ops.append(("ins", i - 1 if i > 0 else 0)); j -= 1
    return ops[::-1]

def ed(a, b):
    d = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        p, d[0] = d[0], i
        for j in range(1, len(b) + 1):
            p, d[j] = d[j], min(d[j] + 1, d[j-1] + 1, p + (a[i-1] != b[j-1]))
    return d[len(b)]

def score(ref, hyp, parts=None):
    """Errors/lengths for WER+CER; with parts, per-part word errors via alignment on the concatenated reference;
    always: Latin-script (English) ref words and how many came out exactly."""
    rw, hw = norm(ref), norm(hyp)
    out = {"E": ed(rw, hw), "N": len(rw), "CE": ed(list("".join(rw)), list("".join(hw))), "CN": len("".join(rw))}
    ops = align(rw, hw) if (parts or any(is_latin(w) for w in rw)) else []
    if parts:
        lab = []
        for k, p in enumerate(parts):
            lab += [k] * len(norm(p["text"]))
        plangs = [p["lang"] for p in parts]
    elif any(is_latin(w) for w in rw) and not all(is_latin(w) for w in rw):
        # real code-switch clip: split the reference by script (Latin = English words, rest = the other language)
        lab = [0 if is_latin(w) else 1 for w in rw]
        plangs = ["en", "X"]
    else:
        lab = None
    if lab:
        pe = [0] * len(plangs); pn = [0] * len(plangs)
        for k in lab: pn[k] += 1
        for op, i in ops:
            if op != "ok": pe[lab[min(i, len(lab) - 1)]] += 1
        out["parts"] = [{"lang": plangs[k], "E": pe[k], "N": pn[k]} for k in range(len(plangs))]
    # English-word recall (code-switch metric): Latin ref words matched exactly in the alignment
    lat = [i for i, w in enumerate(rw) if is_latin(w)]
    if lat:
        okset = {i for op, i in ops if op == "ok"}
        out["latN"] = len(lat); out["latOK"] = sum(1 for i in lat if i in okset)
    return out

def append(path, row):
    with open(path, "a") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")

def done_keys(path):
    if not os.path.exists(path): return set()
    return {(r["engine"], r["key"]) for r in map(json.loads, open(path))}
