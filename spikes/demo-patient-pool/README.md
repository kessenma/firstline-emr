# MedGemma on the demo patient pool

Throwaway scripts and raw answers for
[`docs/features/medgemma/research/demo-patient-pool.md`](../../docs/features/medgemma/research/demo-patient-pool.md)
(the write-up and the numbers). The cases are in `apps/web/lib/demo/pool/` (synthetic, labels set
and pushed before this run). Nothing here is imported by the apps.

- `run.ts`: runs the shipped specialty suggestion and look-first requests (prompts, schemas, the
  too-thin rule and the answer readers from `@firstline/shared/medgemma`, the call from
  `apps/web/lib/medgemma/client.ts`) on all 200 patients, once per language of the pool
  (Arabic, then English).
- `score.py`: scores the answers against the labels per pool and language, writes
  `results/summary.json`.
- `results/`: one line per patient and request (`<pool>-<lang>-specialty.jsonl`,
  `<pool>-<lang>-look-first.jsonl`),
  with the model's suggestions, its short English reason (which can paraphrase the invented
  complaint), confidence, tokens and time.

```sh
memory_pressure | tail -1            # keep > 25% free
~/ws/llama.cpp/build/bin/llama-server -m ~/ws/models/medgemma-2-e4b/medgemma-2-E4B-it-Q4_K_M.gguf \
  --jinja -c 4096 --parallel 1 --reasoning-budget 0 --cache-ram 0 --no-webui --host 127.0.0.1 --port 8097
cd apps/web && cp ../../spikes/demo-patient-pool/run.ts ./.pool-run.ts
MEDGEMMA_URL=http://127.0.0.1:8097 bun --no-install ./.pool-run.ts ../../spikes/demo-patient-pool/results
rm ./.pool-run.ts && cd ../.. && python3 spikes/demo-patient-pool/score.py
```

Run on 31 Dec 2026: MedGemma 2 E4B Q4_K_M, llama.cpp `fa9f928`, Mac mini (Metal), about 19 minutes.
`run.ts` is copied into `apps/web` so `@/` and `@firstline/shared` resolve; never run it against
the shared llama-server on port 8090.
