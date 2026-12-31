#!/usr/bin/env python3
"""Pick the public-set sample for the specialty run (Python 3.9 stdlib).

The public set is "Medical Consultation Questions in Arabic" (47,705 questions from the Altibbi
site, each with the site's category): https://huggingface.co/datasets/Youssefx64/Medical-Consultation-Questions-in-Arabic
(Apache-2.0 tag on the card; the same source as AHD, CC BY 4.0, https://doi.org/10.17632/mgj29ndgrk.5).

Real people's questions (anonymised by the source), so **no question text is committed**: this
script writes only row numbers, the site's category, our bucket and the accepted specialties to
public_sample.json. run.py reads the text from the CSV on the local disk.

  PUBLIC_CSV=/Volumes/Extra/ws-models/eval-data/altibbi-questions/questions.csv python3 sample_public.py
"""
import csv
import hashlib
import json
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))
CSV = os.environ.get("PUBLIC_CSV", "/Volumes/Extra/ws-models/eval-data/altibbi-questions/questions.csv")
PER_BUCKET = 15
SEED = 20261231

# site category -> bucket; bucket -> specialties on the telehealth list that count as right
BUCKETS = {
    "women": (["أمراض نسائية", "الحمل والولادة"], ["Women's health"]),
    "dermatology": (["الأمراض الجلدية"], ["Dermatology"]),
    "pediatrics": (["أمراض الأطفال", "صحة الطفل"], ["Pediatrics"]),
    "mental": (["أمراض نفسية", "الصحة النفسية"], ["Psychiatry", "Psychotherapy", "Mental health"]),
    "endocrine": (["أمراض الغدد الصماء", "مرض السكري"], ["Endocrinology and diabetes"]),
    "cardiology": (["أمراض القلب و الشرايين"], ["Cardiology"]),
    "hypertension": (["ارتفاع ضغط الدم"], ["Cardiology", "Internal medicine", "Family medicine"]),
    "internal": (["أمراض باطنية", "أمراض الجهاز الهضمي"], ["Internal medicine", "Family medicine"]),
    "general": (["الطب العام"], ["Family medicine", "Internal medicine"]),
    "musculoskeletal": (["أمراض العضلات والعظام و المفاصل"], ["Rheumatology", "Family medicine"]),
}


def main():
    raw = open(CSV, "rb").read()
    sha = hashlib.sha256(raw).hexdigest()
    rows = list(csv.DictReader(raw.decode("utf-8").splitlines()))
    rng = random.Random(SEED)
    items = []
    for bucket, (cats, accept) in BUCKETS.items():
        pool = [i for i, r in enumerate(rows)
                if r["Category"].strip() in cats and 30 <= len(r["Question"].strip()) <= 500]
        for i in sorted(rng.sample(pool, PER_BUCKET)):
            items.append({"id": "pub%05d" % i, "row": i, "site_category": rows[i]["Category"].strip(),
                          "bucket": bucket, "accept": accept})
    out = {"source": "https://huggingface.co/datasets/Youssefx64/Medical-Consultation-Questions-in-Arabic",
           "csv_sha256": sha, "seed": SEED, "per_bucket": PER_BUCKET, "n": len(items), "items": items}
    with open(os.path.join(HERE, "public_sample.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(len(items), sha)


if __name__ == "__main__":
    main()
