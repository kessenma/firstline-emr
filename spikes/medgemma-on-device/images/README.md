# MedGemma image evaluation (rounds 6 and 7, spike only)

The open-image check behind the MGT-IMG1 gate. Results and the gate are in
[on-device-e4b.md](../../../docs/features/medgemma/research/on-device-e4b.md#rounds-6-and-7-images-mirage-and-medgemma-in-cactus-format-od28od36).
No images are committed: `build_set.py` downloads them again from their sources.

| File | What it is |
| --- | --- |
| `build_set.py` | Builds `set/` (206 images): ISIC 2016 test with CC-0 masks, PAD-UFES-20 via the ISIC API (CC-BY), NIH ChestX-ray14 boxes (single files read out of the Hugging Face zips), Kermany (CC BY 4.0), SLAKE (CC BY 4.0), VQA-RAD (CC0) |
| `set/manifest.json`, `set/manifest-summary.json` | Per image: source, URL, licence, attribution, label, boxes and mask path. Counts by group |
| `serve.sh`, `env.sh` | llama-server on port 8197 with the server's GGUF and ggml-org's `mmproj-medgemma-2-E4B-it-Q8_0.gguf`; caches kept on the external disk |
| `eval_medgemma.py` | Tasks a (description + needs a closer look), b (name from a list), c (one box), d (VQA-RAD yes/no), temperature 0, JSON schema; resumable. `MG_LOG` and `MG_GROUPS` pick the output file and the image groups |
| `eval_mirage.py` | Cactus Mirage (cactus-compute 4.x) outlines, with and without a keyword hint |
| `score.py` | Scores into `results/scores.json` and `results/per_image.json`, with centre-box and centre-ellipse baselines |
| `contact_sheet.py` | The worst failures as a PNG contact sheet plus `results/worst-failures.json` |
| `results/medgemma.jsonl`, `results/medgemma-cxr1120.jsonl`, `results/mirage.jsonl` | Raw answers: 280 image tokens; chest X-rays at 1,120 tokens; Mirage |
| `round6/` | The first look: Mirage and MedGemma on 8 open images, with their summaries |

Run: `. ./env.sh && python build_set.py`, then `./serve.sh` and `python eval_medgemma.py
http://127.0.0.1:8197`, then `python score.py`. The paths in `env.sh` and `serve.sh` are this Mac's;
change them for another machine.
