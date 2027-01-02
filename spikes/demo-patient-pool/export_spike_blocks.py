#!/usr/bin/env python3
"""Writes the earlier spike's look-first inputs for run_look_first.ts.

The 124 round-2 cases (cases.json) and the 46 MGT8 retry cases (cases_flag_retry.json) from
spikes/medgemma-telehealth-arabic, each as the Arabic patient block that spike sent
(run.py patient_block), with its label. Python 3.9 stdlib.

  python3 spikes/demo-patient-pool/export_spike_blocks.py   # -> results/look-first-retry/spike-blocks.json
"""
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).parent
SPIKE = HERE.parent / "medgemma-telehealth-arabic"
sys.path.insert(0, str(SPIKE))
import run as r1  # noqa: E402  (the spike's own patient block)

out = []
for name, path in (("round2", "cases.json"), ("retry", "cases_flag_retry.json")):
    for c in json.loads((SPIKE / path).read_text(encoding="utf-8"))["cases"]:
        out.append({
            "set": name,
            "id": c["id"],
            "kind": c["kind"],
            "group": c.get("group"),
            "topic": c["topic"],
            "flag": bool(c["red_flag"]["flag"]),
            "block": r1.patient_block(c, "ar"),
        })
dest = HERE / "results" / "look-first-retry"
dest.mkdir(parents=True, exist_ok=True)
(dest / "spike-blocks.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(out), "blocks;", sum(x["flag"] for x in out), "labelled look first")
