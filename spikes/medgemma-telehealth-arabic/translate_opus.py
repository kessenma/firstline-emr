#!/usr/bin/env python3
"""Translate every case's form to English with the app's own translation model
(Helsinki-NLP/opus-mt-ar-en, as apps/translation-service uses), field by field, for the
translate-first run. Needs torch + transformers + sentencepiece (not stdlib): run with the
llama.cpp venv, e.g.

  HF_HUB_CACHE=/Volumes/Extra/ws-models/hf-cache ~/ws/llama.cpp/.venv/bin/python translate_opus.py

Writes translations_opus.json (synthetic cases only).
"""
import json
import os
import time

from transformers import MarianMTModel, MarianTokenizer

HERE = os.path.dirname(os.path.abspath(__file__))
NAME = "Helsinki-NLP/opus-mt-ar-en"


def main():
    tok = MarianTokenizer.from_pretrained(NAME)
    model = MarianMTModel.from_pretrained(NAME)
    model.eval()
    cases = json.load(open(os.path.join(HERE, "cases.json"), encoding="utf-8"))["cases"]
    out = {}
    t0 = time.time()
    for c in cases:
        tr = {}
        for k, v in c["form"].items():
            v = (v or "").strip()
            if not v:
                tr[k] = ""
                continue
            batch = tok([v], return_tensors="pt", truncation=True, max_length=512)
            gen = model.generate(**batch, max_new_tokens=256, num_beams=4)
            tr[k] = tok.decode(gen[0], skip_special_tokens=True)
        out[c["id"]] = tr
    json.dump({"model": NAME, "seconds": round(time.time() - t0, 1), "forms": out},
              open(os.path.join(HERE, "translations_opus.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(out), "cases", round(time.time() - t0, 1), "s")


if __name__ == "__main__":
    main()
