#!/usr/bin/env python3
"""Confidence runs on the specialty task (Python 3.9 stdlib).

  python3 conf.py --model medgemma-e4b      # all three passes, 124 cases + public sample

Passes (each a separate request per case, temperature 0, enum-forced JSON schema):
  tok     the usual specialty prompt + logprobs (OpenAI-style logprobs/top_logprobs). Token
          confidence = product of the probabilities of the tokens that spell the FIRST specialty
          (raw model probabilities, before the grammar narrows the choice), plus the share of the
          first token's top-5 mass that the chosen option holds among the list's options.
  self    the same prompt asking for a `confidence` 0-100 that the first specialty is right
  notsure the enum gains "Not sure", and the prompt says to answer ["Not sure"] when the form
          doesn't say enough
Writes results/v2/<model>/conf_<pass>.jsonl (model output and numbers only; public question text
is never stored).
"""
import argparse
import json
import math
import os
import time
import urllib.request

import run as r1
import run2

HERE = os.path.dirname(os.path.abspath(__file__))
NOT_SURE = "Not sure"


def chat_lp(system, user, schema):
    body = {
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": 0, "max_tokens": r1.MAX_TOKENS,
        "logprobs": True, "top_logprobs": 5,
        "response_format": {"type": "json_schema", "json_schema": {"name": "answer", "schema": schema}},
    }
    req = urllib.request.Request(r1.URL + "/v1/chat/completions", data=json.dumps(body).encode("utf-8"),
                                 headers={"Content-Type": "application/json"})
    t0 = time.time()
    out = json.loads(urllib.request.urlopen(req, timeout=600).read().decode("utf-8"))
    ch = out["choices"][0]
    content = ch["message"].get("content") or ""
    try:
        parsed = json.loads(content)
    except ValueError:
        parsed = None
    return content, parsed, (ch.get("logprobs") or {}).get("content") or [], out.get("usage"), round(time.time() - t0, 2)


def first_specialty_conf(content, lp, parsed, options):
    """Probability of the tokens spelling the first specialty, and its share among list options
    at its first token."""
    try:
        first = parsed["specialties"][0]
    except (TypeError, KeyError, IndexError):
        return None
    start = content.find('"' + first + '"', content.find("specialties"))
    if start < 0:
        return None
    start += 1
    end = start + len(first)
    # the server may strip leading whitespace from content: align the token stream to it
    joined = "".join(t.get("token", "") for t in lp)
    shift = joined.find(content[:30]) if content else 0
    pos = -max(shift, 0)
    logp = 0.0
    first_tok = None
    for t in lp:
        tok = t.get("token", "")
        a, b = pos, pos + len(tok)
        pos = b
        if b <= start or a >= end:
            continue
        if first_tok is None:
            first_tok = t
        logp += t.get("logprob", 0.0)
    if first_tok is None:
        return None
    # share among list options at the first token: top-5 candidates that can start an option
    share = None
    cands = first_tok.get("top_logprobs") or []
    # a candidate token may carry the opening '["' before the name: strip it
    mass_opt = 0.0
    mass_chosen = 0.0
    for c in cands:
        s = c.get("token", "")
        p = math.exp(c.get("logprob", -99))
        stripped = s.lstrip('"[ ')
        if not stripped:
            continue
        if any(o.startswith(stripped) or stripped.startswith(o) for o in options):
            mass_opt += p
            if first.startswith(stripped) or stripped.startswith(first):
                mass_chosen += p
    if mass_opt > 0:
        share = mass_chosen / mass_opt
    return {"first": first, "p_tokens": math.exp(logp), "p_first_token": math.exp(first_tok.get("logprob", -99)),
            "share_first_token": share}


def self_schema(sp):
    s = r1.specialty_schema(sp, True)
    s["properties"]["confidence"] = {"type": "integer", "minimum": 0, "maximum": 100}
    s["required"] = ["specialties", "confidence", "reason"]
    return s


def self_system(sp):
    return r1.specialty_system(sp) + (" Also give confidence: a whole number from 0 to 100 for how "
                                      "likely it is that your first specialty is the right one.")


def notsure_system(sp):
    return r1.specialty_system(sp + [NOT_SURE]).replace(
        'If the form does not say enough to choose, answer with an empty list and the reason "not sure".',
        'If the form does not say enough to choose, answer with ["%s"] only.' % NOT_SURE)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--passes", default="tok,self,notsure")
    args = ap.parse_args()
    data = json.load(open(os.path.join(HERE, "cases.json"), encoding="utf-8"))
    sp = data["specialties"]
    items = [(c["id"], c["kind"], r1.patient_block(c, "ar")) for c in data["cases"]]
    items += [(it["id"], "public", user) for it, user in run2.public_items()]
    outdir = os.path.join(HERE, "results", "v2", args.model)
    os.makedirs(outdir, exist_ok=True)
    t_all = time.time()
    for ps in args.passes.split(","):
        if ps == "tok":
            system, schema, opts = r1.specialty_system(sp), r1.specialty_schema(sp, True), sp
        elif ps == "self":
            system, schema, opts = self_system(sp), self_schema(sp), sp
        else:
            system, schema, opts = notsure_system(sp), r1.specialty_schema(sp + [NOT_SURE], True), sp + [NOT_SURE]
        with open(os.path.join(outdir, "conf_%s.jsonl" % ps), "w", encoding="utf-8") as f:
            for cid, kind, user in items:
                try:
                    if ps == "tok":
                        content, parsed, lp, usage, wall = chat_lp(system, user, schema)
                        conf = first_specialty_conf(content, lp, parsed, opts)
                    else:
                        res = r1.chat(system, user, schema)
                        content, parsed, usage, wall, conf = res["content"], res["parsed"], res["usage"], res["wall_s"], None
                except Exception as e:
                    content, parsed, usage, wall, conf = "", None, None, None, {"error": str(e)}
                if kind == "public" and isinstance(parsed, dict):  # a reason can paraphrase the real question
                    parsed["reason"] = "[removed: public-set row]"
                row = {"pass": ps, "id": cid, "kind": kind, "model": args.model, "parsed": parsed,
                       "conf": conf, "usage": usage, "wall_s": wall}
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
                f.flush()
        print(ps, "done", round(time.time() - t_all), "s", flush=True)


if __name__ == "__main__":
    main()
