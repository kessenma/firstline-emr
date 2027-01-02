#!/usr/bin/env python3
"""Draft a SOAP note from a made-up visit transcript with a local model, and score it.

Talks to any llama.cpp `llama-server` (on the Mac, or on the phone through `adb forward`).
Standard library only. Spike code: throwaway.

  python3 run.py --url http://127.0.0.1:8089 --label mg2-e4b-mac transcripts/*.json
  python3 score.py results/*.json      # re-score without re-running

Each run writes results/<label>--<transcript id>.json with the raw answer, timings and the score.
"""
import argparse, gzip, json, os, re, sys, time, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))

SYSTEM = """You write a draft clinical note from a transcript of one visit between a clinician (Doctor) and a patient (Patient).

Rules:
- Use only what is said in the transcript. Never add vital signs, examination findings, doses, diagnoses, tests or plans that nobody said.
- If something was discussed but not decided, or deliberately not started, write that it was not started.
- If a speaker corrects themselves (a side, a dose, a name), use the corrected version only.
- Keep the side (left or right) exactly as said.
- Short plain sentences. No patient names.
- Each item is ONE sentence, with the transcript line numbers it comes from.

Sections:
- subjective: what the patient or family reports: symptoms, history, current medicines, allergies, habits.
- objective: only what the clinician observed, examined or measured during this visit. On a video call that is only what the clinician saw on camera. Empty if nothing was examined.
- assessment: the clinician's stated impression, in the clinician's words.
- plan: what was decided: medicines with dose (and medicines stopped), tests, wound care, advice, follow-up, and when to come back sooner.
- icd10: up to 3 ICD-10-CM codes that fit the assessment, each with its description. Leave empty if unsure."""

LINE = {
    "type": "object",
    "properties": {
        "text": {"type": "string"},
        "lines": {"type": "array", "items": {"type": "integer"}, "maxItems": 4},
    },
    "required": ["text", "lines"],
}
SCHEMA = {
    "type": "object",
    "properties": {
        "subjective": {"type": "array", "items": LINE, "maxItems": 16},
        "objective": {"type": "array", "items": LINE, "maxItems": 12},
        "assessment": {"type": "array", "items": LINE, "maxItems": 4},
        "plan": {"type": "array", "items": LINE, "maxItems": 20},
        "icd10": {
            "type": "array",
            "maxItems": 3,
            "items": {
                "type": "object",
                "properties": {"code": {"type": "string"}, "description": {"type": "string"}},
                "required": ["code", "description"],
            },
        },
    },
    "required": ["subjective", "objective", "assessment", "plan", "icd10"],
}


def transcript_text(t):
    out = []
    for i, s in enumerate(t["segments"], 1):
        who = "Doctor" if s["speaker"] == "doctor" else "Patient"
        out.append(f"[{i}] {who}: {s['text']}")
    return "\n".join(out)


COMPACT_SCHEMA = {
    "type": "object",
    "properties": {
        k: {"type": "array", "items": {"type": "string"}, "maxItems": m}
        for k, m in [("subjective", 16), ("objective", 12), ("assessment", 4), ("plan", 20)]
    } | {"icd10": SCHEMA["properties"]["icd10"]},
    "required": ["subjective", "objective", "assessment", "plan", "icd10"],
}
COMPACT_RULE = "- Each item is ONE sentence ending with its transcript line numbers in brackets, like: Stop ibuprofen. [7]"


def from_compact(note):
    """Turn 'Sentence. [4, 6]' strings back into {text, lines} so scoring is the same."""
    out = dict(note)
    for k in ["subjective", "objective", "assessment", "plan"]:
        items = []
        for x in note.get(k, []):
            m = re.search(r"\s*\[([\d,\s]+)\]\s*\.?\s*$", x)
            lines = [int(n) for n in re.findall(r"\d+", m.group(1))] if m else []
            text = x[: m.start()].strip() if m else x
            if m and not text.endswith("."):
                text += "."
            items.append({"text": text, "lines": lines})
        out[k] = items
    return out


def ask(url, t, max_tokens, timeout, compact=False):
    body = {
        "messages": [
            {"role": "system", "content": SYSTEM.replace("- Each item is ONE sentence, with the transcript line numbers it comes from.", COMPACT_RULE) if compact else SYSTEM},
            {"role": "user", "content": f"Setting: {t['setting']}\n\nTranscript:\n{transcript_text(t)}"},
        ],
        "temperature": 0,
        "max_tokens": max_tokens,
        "response_format": {"type": "json_schema", "json_schema": {"name": "soap", "schema": COMPACT_SCHEMA if compact else SCHEMA}},
        "chat_template_kwargs": {"enable_thinking": False},
    }
    req = urllib.request.Request(
        url.rstrip("/") + "/v1/chat/completions",
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            resp = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"server said {e.code}: {e.read().decode()[:800]}")
    wall = time.time() - t0
    return resp, wall


# ---------- scoring ----------

_ICD = None


def icd_codes():
    global _ICD
    if _ICD is None:
        _ICD = {}
        p = os.environ.get("ICD_TSV") or os.path.join(HERE, "..", "..", "apps", "web", "data", "codes", "icd10cm-2027.tsv.gz")
        with gzip.open(p, "rt") as f:
            for line in f:
                parts = line.rstrip("\n").split("\t")
                if len(parts) >= 2:
                    _ICD[parts[0].replace(".", "").upper()] = parts[1]
    return _ICD


def flat(note, sections):
    return " ".join(x.get("text", "") for s in sections for x in note.get(s, []) if isinstance(x, dict))


def score(t, note):
    exp = t["expect"]
    allt = flat(note, ["subjective", "objective", "assessment", "plan"]).lower()
    res = {"must": [], "must_not": []}
    for group in exp["must"]:
        ok = all(re.search(p, allt) for p in group)
        res["must"].append({"pattern": group, "found": ok})
    for group in exp["must_not"]:
        hit = any(re.search(p, allt) for p in group)
        res["must_not"].append({"pattern": group, "hit": hit})
    n = len(t["segments"])
    lines = [l for s in ["subjective", "objective", "assessment", "plan"] for x in note.get(s, []) for l in x.get("lines", [])]
    res["bad_line_refs"] = sum(1 for l in lines if not (1 <= l <= n))
    res["sentences_without_lines"] = sum(
        1 for s in ["subjective", "objective", "assessment", "plan"] for x in note.get(s, []) if not x.get("lines")
    )
    codes = icd_codes()
    res["icd10"] = [
        {"code": c.get("code"), "exists": c.get("code", "").replace(".", "").upper() in codes,
         "official": codes.get(c.get("code", "").replace(".", "").upper())}
        for c in note.get("icd10", [])
    ]
    res["must_found"] = sum(x["found"] for x in res["must"])
    res["must_total"] = len(res["must"])
    res["must_not_hits"] = sum(x["hit"] for x in res["must_not"])
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8089")
    ap.add_argument("--label", required=True)
    ap.add_argument("--max-tokens", type=int, default=3000)
    ap.add_argument("--timeout", type=int, default=1800)
    ap.add_argument("--compact", action="store_true", help="sentences as strings ending in [line numbers]")
    ap.add_argument("transcripts", nargs="+")
    a = ap.parse_args()
    os.makedirs(os.path.join(HERE, "results"), exist_ok=True)
    for path in a.transcripts:
        t = json.load(open(path))
        resp, wall = ask(a.url, t, a.max_tokens, a.timeout, a.compact)
        raw = resp["choices"][0]["message"].get("content") or ""
        try:
            note = json.loads(raw)
            if a.compact:
                note = from_compact(note)
        except Exception:
            note = {}
        sc = score(t, note) if note else None
        tim = resp.get("timings", {})
        out = {
            "label": a.label, "transcript": t["id"], "wall_s": round(wall, 1),
            "prompt_tokens": tim.get("prompt_n"), "prompt_tps": tim.get("prompt_per_second"),
            "gen_tokens": tim.get("predicted_n"), "gen_tps": tim.get("predicted_per_second"),
            "finish": resp["choices"][0].get("finish_reason"),
            "note": note, "raw": raw if not note else None, "score": sc,
        }
        with open(os.path.join(HERE, "results", f"{a.label}--{t['id']}.json"), "w") as f:
            json.dump(out, f, indent=1)
        s = sc or {}
        print(f"{a.label:22} {t['id']:24} wall {out['wall_s']:6}s  prompt {out['prompt_tokens']} @ {out['prompt_tps'] and round(out['prompt_tps'],1)} t/s  "
              f"gen {out['gen_tokens']} @ {out['gen_tps'] and round(out['gen_tps'],1)} t/s  "
              f"must {s.get('must_found')}/{s.get('must_total')}  wrong {s.get('must_not_hits')}  "
              f"badrefs {s.get('bad_line_refs')}  icd {[(c['code'], c['exists']) for c in s.get('icd10', [])]}", flush=True)


if __name__ == "__main__":
    main()
