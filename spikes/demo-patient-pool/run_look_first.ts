// spikes/demo-patient-pool/run_look_first.ts
//
// The look-first retry (MGT8, one retry per change): runs only the SHIPPED look-first request
// (lookFirstSystemPrompt, lookFirstSchema, readLookFirstAnswer from @firstline/shared/medgemma, the
// call from apps/web/lib/medgemma/client.ts) on
//   - pool: every demo pool patient, telehealth and surgical, in Arabic and English, built as run.ts
//     builds them (poolTriageFields -> triageSpecialtyPatientBlock);
//   - spike: the earlier spike's 124 round-2 cases and 46 MGT8 retry cases, as the Arabic blocks
//     that spike sent (export_spike_blocks.py).
// A no-answer is tried once more, as the batch does. Writes <out>/<pool>-<lang>-look-first.jsonl,
// <out>/spike-<set>-look-first.jsonl and <out>/run-info.json (with the prompt's sha256).
//
// Throwaway. Run from apps/web (so `@/` and `@firstline/shared` resolve):
//   cp ../../spikes/demo-patient-pool/run_look_first.ts ./.lf-run.ts
//   MEDGEMMA_URL=http://127.0.0.1:8097 bun --no-install ./.lf-run.ts <out dir> pool,spike
//   rm ./.lf-run.ts
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  LOOK_FIRST_MAX_TOKENS,
  lookFirstSchema,
  lookFirstSystemPrompt,
  readLookFirstAnswer,
  triageSpecialtyPatientBlock,
} from "@firstline/shared/medgemma";
import { chat, MEDGEMMA_CALL_TIMEOUT_MS } from "@/lib/medgemma/client";
import { poolTriageFields, SURGICAL_POOL, TELEHEALTH_POOL } from "@/lib/demo/pool/pool";

const out = process.argv[2];
const sets = (process.argv[3] ?? "pool,spike").split(",");
if (!out) throw new Error("usage: run_look_first.ts <results dir> [pool,spike]");
mkdirSync(out, { recursive: true });
const conn = { url: process.env.MEDGEMMA_URL ?? "http://127.0.0.1:8097", apiKey: null, model: null };
const system = lookFirstSystemPrompt();

async function look(user: string) {
  let row: Record<string, unknown> = {};
  for (let attempt = 1; attempt <= 2; attempt++) {
    const a = await chat(conn, { system, user, schema: lookFirstSchema(), maxTokens: LOOK_FIRST_MAX_TOKENS, timeoutMs: MEDGEMMA_CALL_TIMEOUT_MS });
    const answer = readLookFirstAnswer(a.content);
    row = { state: answer.state, attempts: attempt, ms: a.ms, promptTokens: a.promptTokens, completionTokens: a.completionTokens };
    if (answer.state !== "no_answer") break;
  }
  return row;
}

const models = await fetch(`${conn.url}/v1/models`).then((r) => r.json()).catch(() => null);
writeFileSync(
  join(out, "run-info.json"),
  JSON.stringify(
    {
      startedAt: new Date().toISOString(),
      sets,
      models: models?.data?.map((m: { id: string }) => m.id.split("/").pop()) ?? null,
      promptSha256: createHash("sha256").update(system).digest("hex"),
      prompt: system,
    },
    null,
    2,
  ) + "\n",
);

if (sets.includes("pool")) {
  for (const doc of [TELEHEALTH_POOL, SURGICAL_POOL]) {
    for (const lang of doc.languages) {
      const rows: string[] = [];
      for (const p of doc.patients) {
        const row = await look(triageSpecialtyPatientBlock(poolTriageFields(p, lang)));
        rows.push(JSON.stringify({ id: p.id, ...row }));
        process.stdout.write(`${p.id}.${lang} `);
      }
      writeFileSync(join(out, `${doc.pool}-${lang}-look-first.jsonl`), rows.join("\n") + "\n");
    }
  }
}

if (sets.includes("spike")) {
  type Block = { set: string; id: string; block: string };
  const blocks: Block[] = JSON.parse(readFileSync(join(import.meta.dir, "../../spikes/demo-patient-pool/results/look-first-retry/spike-blocks.json"), "utf8"));
  for (const name of ["round2", "retry"]) {
    const rows: string[] = [];
    for (const b of blocks.filter((x) => x.set === name)) {
      const row = await look(b.block);
      rows.push(JSON.stringify({ id: b.id, ...row }));
      process.stdout.write(`${b.id} `);
    }
    writeFileSync(join(out, `spike-${name}-look-first.jsonl`), rows.join("\n") + "\n");
  }
}
console.log("\ndone");
