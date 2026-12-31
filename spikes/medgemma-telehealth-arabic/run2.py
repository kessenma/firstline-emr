#!/usr/bin/env python3
"""Falcon comparison runs (v2): the same prompts as run.py, on the 124 cases, the public sample
and the translate-first variant. Python 3.9 stdlib. One model per server; label it with --model.

  python3 run2.py --model medgemma-e4b            # every run
  python3 run2.py --model falcon-h1-7b --runs spec,flag
  MG_URL=http://127.0.0.1:8097 PUBLIC_CSV=... python3 run2.py --model falcon-h1-3b

Runs:
  spec      specialty, Arabic as typed, list forced (enum)          all cases
  flag      look-first flag, Arabic                                  all cases
  brief_ar  case brief, Arabic output (ships, MGT3)                  selections.v2.brief
  brief_en  case brief, English output (for the record)              selections.v2.brief
  meds      medicine list                                            selections.v2.meds
  questions missing-information questions, patient's dialect         selections.v2.vague
  pub_spec  specialty on the public sample (text read from PUBLIC_CSV, never committed)
  tr_spec   translate-first: specialty on the opus-mt English         all cases (MedGemma only by default)
  tr_flag   translate-first: flag on the opus-mt English              all cases
Writes results/v2/<model>/<run>.jsonl and results/v2/<model>/memory.json.
"""
import argparse
import csv
import json
import os
import subprocess
import threading
import time
import urllib.request

import run as r1

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC_CSV = os.environ.get("PUBLIC_CSV", "/Volumes/Extra/ws-models/eval-data/altibbi-questions/questions.csv")
QUESTIONS_SYSTEM_DIALECT = r1.QUESTIONS_SYSTEM  # same wording as the first spike


def block_from_form(case, form):
    c = dict(case)
    c["form"] = form
    return r1.patient_block(c, "ar")


def public_items():
    d = json.load(open(os.path.join(HERE, "public_sample.json"), encoding="utf-8"))
    rows = list(csv.DictReader(open(PUBLIC_CSV, encoding="utf-8")))
    out = []
    for it in d["items"]:
        q = rows[it["row"]]["Question"].strip()
        out.append((it, "Intake form:\n- Complaint: " + q))
    return out


class MemWatch:
    """Samples the llama-server's resident memory (ps rss) every 2 s."""

    def __init__(self, port):
        self.port = port
        self.max_kb = 0
        self.samples = 0
        self._stop = False

    def pid(self):
        try:
            out = subprocess.check_output(["lsof", "-ti", "tcp:%d" % self.port, "-sTCP:LISTEN"]).decode().split()
            return out[0] if out else None
        except subprocess.CalledProcessError:
            return None

    def loop(self):
        p = self.pid()
        while not self._stop and p:
            try:
                kb = int(subprocess.check_output(["ps", "-o", "rss=", "-p", p]).decode().strip() or 0)
                self.max_kb = max(self.max_kb, kb)
                self.samples += 1
            except Exception:
                pass
            time.sleep(2)

    def start(self):
        self.t = threading.Thread(target=self.loop, daemon=True)
        self.t.start()

    def stop(self):
        self._stop = True


def plan(data, runs):
    cases = data["cases"]
    by_id = {c["id"]: c for c in cases}
    sel = data["selections"]["v2"]
    sp = data["specialties"]
    tr = None
    if any(x.startswith("tr_") for x in runs):
        tr = json.load(open(os.path.join(HERE, "translations_opus.json"), encoding="utf-8"))["forms"]
    p = {}
    for name in runs:
        if name == "spec":
            p[name] = [(c["id"], c["kind"], r1.specialty_system(sp), r1.patient_block(c, "ar"), r1.specialty_schema(sp, True)) for c in cases]
        elif name == "flag":
            p[name] = [(c["id"], c["kind"], r1.FLAG_SYSTEM, r1.patient_block(c, "ar"), r1.FLAG_SCHEMA) for c in cases]
        elif name in ("brief_ar", "brief_en"):
            lang = name[-2:]
            p[name] = [(i, by_id[i]["kind"], r1.brief_system(lang), r1.patient_block(by_id[i], "ar"), r1.BRIEF_SCHEMA) for i in sel["brief"]]
        elif name == "meds":
            p[name] = [(i, by_id[i]["kind"], r1.MEDS_SYSTEM, r1.patient_block(by_id[i], "ar"), r1.MEDS_SCHEMA) for i in sel["meds"]]
        elif name == "questions":
            p[name] = [(i, by_id[i]["kind"], QUESTIONS_SYSTEM_DIALECT, r1.patient_block(by_id[i], "ar"), r1.QUESTIONS_SCHEMA) for i in sel["vague"]]
        elif name == "pub_spec":
            p[name] = [(it["id"], "public", r1.specialty_system(sp), user, r1.specialty_schema(sp, True)) for it, user in public_items()]
        elif name == "tr_spec":
            p[name] = [(c["id"], c["kind"], r1.specialty_system(sp), block_from_form(c, tr[c["id"]]), r1.specialty_schema(sp, True)) for c in cases]
        elif name == "tr_flag":
            p[name] = [(c["id"], c["kind"], r1.FLAG_SYSTEM, block_from_form(c, tr[c["id"]]), r1.FLAG_SCHEMA) for c in cases]
    return p


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--runs", default="spec,flag,brief_ar,brief_en,meds,questions,pub_spec")
    ap.add_argument("--port", type=int, default=8097)
    args = ap.parse_args()
    runs = args.runs.split(",")
    data = json.load(open(os.path.join(HERE, "cases.json"), encoding="utf-8"))
    todo = plan(data, runs)
    outdir = os.path.join(HERE, "results", "v2", args.model)
    os.makedirs(outdir, exist_ok=True)
    props = json.loads(urllib.request.urlopen(r1.URL + "/props", timeout=30).read().decode("utf-8"))
    model_file = os.path.basename(props.get("model_path", "") or "")
    mem = MemWatch(args.port)
    mem.start()
    t_all = time.time()
    for name in runs:
        path = os.path.join(outdir, name + ".jsonl")
        with open(path, "w", encoding="utf-8") as f:
            for cid, kind, system, user, schema in todo[name]:
                try:
                    res = r1.chat(system, user, schema)
                except Exception as e:  # keep going; an error is a result too
                    res = {"content": "", "reasoning": "", "parsed": None, "valid_json": False,
                           "finish_reason": "error: %s" % e, "usage": None, "timings": None, "wall_s": None}
                row = {"run": name, "id": cid, "kind": kind, "model": args.model, "model_file": model_file}
                if name == "pub_spec":  # a reason can paraphrase the real question: keep only the specialties
                    if isinstance(res.get("parsed"), dict):
                        res["parsed"]["reason"] = "[removed: public-set row]"
                    res["content"] = "[removed: public-set row]"
                    res["reasoning"] = ""
                row.update(res)
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
                f.flush()
        print(name, "done", round(time.time() - t_all), "s", flush=True)
    mem.stop()
    memf = os.path.join(outdir, "memory.json")
    prev = json.load(open(memf)) if os.path.exists(memf) else {}
    prev[",".join(runs)] = {"max_rss_gb": round(mem.max_kb / 1048576.0, 2), "samples": mem.samples,
                            "model_file": model_file, "seconds": round(time.time() - t_all, 1)}
    json.dump(prev, open(memf, "w"), indent=1)
    print("max rss GB", round(mem.max_kb / 1048576.0, 2))


if __name__ == "__main__":
    main()
