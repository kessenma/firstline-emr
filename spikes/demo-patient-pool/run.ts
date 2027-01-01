// spikes/demo-patient-pool/run.ts
//
// Runs the SHIPPED MedGemma requests on the demo patient pool (apps/web/lib/demo/pool):
// the specialty suggestion (prompt, schema, too-thin rule and answer reading from
// @firstline/shared/medgemma, the call from apps/web/lib/medgemma/client.ts) and the look-first
// check, exactly as lib/medgemma/triageSpecialty.ts suggestFor and lib/medgemma/lookFirst.ts
// flagFor build them, with the specialty list a demo visitor of each kind is offered, once per
// language of the pool (the same case seeded in Arabic, then in English).
// A no-answer is tried once more, as the batch does.
//
// Throwaway. Run from apps/web (so `@/` and `@firstline/shared` resolve):
//   cp ../../spikes/demo-patient-pool/run.ts ./.pool-run.ts
//   MEDGEMMA_URL=http://127.0.0.1:8097 bun --no-install ./.pool-run.ts ../../spikes/demo-patient-pool/results
//   rm ./.pool-run.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  isFormTooThin,
  LOOK_FIRST_MAX_TOKENS,
  lookFirstSchema,
  lookFirstSystemPrompt,
  readLookFirstAnswer,
  readTriageSpecialtyAnswer,
  triageSpecialtyPatientBlock,
  triageSpecialtySchema,
  triageSpecialtySystemPrompt,
  TRIAGE_SPECIALTY_MAX_TOKENS,
} from "@firstline/shared/medgemma";
import { chat, MEDGEMMA_CALL_TIMEOUT_MS } from "@/lib/medgemma/client";
import { poolSpecialtyNames, poolTriageFields, SURGICAL_POOL, TELEHEALTH_POOL, type PoolKind, type PoolLanguage } from "@/lib/demo/pool/pool";

const out = process.argv[2];
if (!out) throw new Error("usage: run.ts <results dir>");
mkdirSync(out, { recursive: true });
const conn = { url: process.env.MEDGEMMA_URL ?? "http://127.0.0.1:8097", apiKey: null, model: null };

async function ask(system: string, user: string, schema: Record<string, unknown>, maxTokens: number) {
  return chat(conn, { system, user, schema, maxTokens, timeoutMs: MEDGEMMA_CALL_TIMEOUT_MS });
}

async function runPool(kind: PoolKind, lang: PoolLanguage) {
  const doc = kind === "telehealth" ? TELEHEALTH_POOL : SURGICAL_POOL;
  const list = poolSpecialtyNames(kind);
  const service = doc.service;
  const spec: string[] = [];
  const look: string[] = [];
  for (const p of doc.patients) {
    const fields = poolTriageFields(p, lang);
    const user = triageSpecialtyPatientBlock(fields);
    // Specialty (suggestFor): too thin -> needs a person without a call.
    if (isFormTooThin(fields)) {
      spec.push(JSON.stringify({ id: p.id, state: "needs_person", why: "too_thin", suggestions: [], confidence: null, attempts: 0 }));
    } else {
      let row: Record<string, unknown> = {};
      for (let attempt = 1; attempt <= 2; attempt++) {
        const a = await ask(triageSpecialtySystemPrompt(list, service), user, triageSpecialtySchema(list), TRIAGE_SPECIALTY_MAX_TOKENS);
        const answer = readTriageSpecialtyAnswer(a.content, list);
        row = {
          id: p.id,
          ...(answer.state === "suggested"
            ? { state: "suggested", suggestions: answer.suggestions, reason: answer.reason, confidence: answer.confidence }
            : answer.state === "needs_person"
              ? { state: "needs_person", why: "not_sure", suggestions: [], confidence: answer.confidence }
              : { state: "no_answer", suggestions: [], confidence: null }),
          attempts: attempt,
          ms: a.ms,
          promptTokens: a.promptTokens,
          completionTokens: a.completionTokens,
          finish: a.finishReason,
        };
        if (answer.state !== "no_answer") break;
      }
      spec.push(JSON.stringify(row));
    }
    // Look-first (flagFor): every patient with something to read, no too-thin rule.
    let lrow: Record<string, unknown> = {};
    for (let attempt = 1; attempt <= 2; attempt++) {
      const a = await ask(lookFirstSystemPrompt(), user, lookFirstSchema(), LOOK_FIRST_MAX_TOKENS);
      const answer = readLookFirstAnswer(a.content);
      lrow = { id: p.id, state: answer.state, attempts: attempt, ms: a.ms, promptTokens: a.promptTokens, completionTokens: a.completionTokens };
      if (answer.state !== "no_answer") break;
    }
    look.push(JSON.stringify(lrow));
    process.stdout.write(`${p.id}.${lang} `);
  }
  writeFileSync(join(out, `${kind}-${lang}-specialty.jsonl`), spec.join("\n") + "\n");
  writeFileSync(join(out, `${kind}-${lang}-look-first.jsonl`), look.join("\n") + "\n");
}

const models = await fetch(`${conn.url}/v1/models`).then((r) => r.json()).catch(() => null);
writeFileSync(join(out, "run-info.json"), JSON.stringify({ startedAt: new Date().toISOString(), models: models?.data?.map((m: { id: string }) => m.id.split("/").pop()) ?? null }, null, 2) + "\n");
for (const doc of [TELEHEALTH_POOL, SURGICAL_POOL]) {
  for (const lang of doc.languages) await runPool(doc.pool, lang);
}
console.log("\ndone");
