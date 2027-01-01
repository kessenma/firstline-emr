// Harness: runs INCLUDE MCQ and the app's dictation prompts against a llama-server.
// usage: node harness.mjs <modelLabel> <suite: include|task|include5|taskc> [port]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-llm-research');
const [label, suite, portArg] = process.argv.slice(2);
const PORT = portArg || '8321';
const URL = `http://127.0.0.1:${PORT}/v1/chat/completions`;
const CONC = Number(process.env.CONC || 4);
fs.mkdirSync(path.join(ROOT, 'results'), { recursive: true });

// --- the app's prompts, copied verbatim from origin/main constants.ts + react-native-executorch 0.8.4 ---
const PROCEDURE_NOTE_SCHEMA = {
  type: 'object',
  properties: {
    procedureName: { type: 'string', description: 'Name of the surgical procedure performed' },
    diagnosis: { type: 'string', description: 'Primary diagnosis or indication for the procedure' },
    notes: { type: 'string', description: 'Detailed procedure notes including technique, findings, and complications' },
    plan: { type: 'string', description: 'Post-operative plan including follow-up, medications, and activity restrictions' },
  },
  required: ['procedureName', 'diagnosis', 'notes', 'plan'],
};
const EXTRACTION_SYSTEM_PROMPT =
  'You are a medical scribe assistant. Extract structured information from a surgeon\'s dictated procedure notes. Be concise and use medical terminology appropriately. Only include information explicitly stated in the transcript.';
const PROOFREADING_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          original: { type: 'string', description: 'Exact text span that needs correction' },
          corrected: { type: 'string', description: 'Corrected version of the text' },
          reason: { type: 'string', description: 'Brief reason for the correction (1 sentence)' },
        },
        required: ['original', 'corrected', 'reason'],
      },
    },
  },
  required: ['suggestions'],
};
const PROOFREADING_SYSTEM_PROMPT =
  'You are a helpful assistant for orthopedic surgeons on medical trips dictating procedure notes. ' +
  'Look for transcription errors, typos, and suggest edits for quality medical scribing. ' +
  'Only suggest changes for clear errors. If text looks clean, return empty suggestions array. ' +
  'Do not change medical terminology unless clearly wrong. Do not rewrite -- only fix errors.';
const DEFAULT_STRUCTURED_OUTPUT_PROMPT = (s) => `The output should be formatted as a JSON instance that conforms to the JSON schema below.

As an example, for the schema {"properties": {"foo": {"title": "Foo", "description": "a list of strings", "type": "array", "items": {"type": "string"}}}, "required": ["foo"]}
the object {"foo": ["bar", "baz"]} is a well-formatted instance of the schema. The object {"properties": {"foo": ["bar", "baz"]}} is not well-formatted.

Here is the output schema:
${s}
`;
const getStructuredOutputPrompt = (schema) => DEFAULT_STRUCTURED_OUTPUT_PROMPT(JSON.stringify(schema));
export const extractionPrompt = (t) => [EXTRACTION_SYSTEM_PROMPT, '', 'Transcript:', t, '', getStructuredOutputPrompt(PROCEDURE_NOTE_SCHEMA)].join('\n');
export const proofPrompt = (field, t) => [PROOFREADING_SYSTEM_PROMPT, '', `Field: ${field}`, 'Text to proofread:', t, '', getStructuredOutputPrompt(PROOFREADING_SCHEMA)].join('\n');

async function chat(content, maxTokens, schema) {
  const body = {
    messages: [{ role: 'user', content }],
    temperature: 0, top_p: 1, max_tokens: maxTokens, seed: 0,
    chat_template_kwargs: { enable_thinking: false },
  };
  if (schema) body.response_format = { type: 'json_schema', json_schema: { name: 'out', schema } };
  const t0 = Date.now();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 300));
      const m = j.choices[0].message;
      return { text: m.content ?? '', reasoning: m.reasoning_content ?? '', finish: j.choices[0].finish_reason,
        usage: j.usage, timings: j.timings, ms: Date.now() - t0 };
    } catch (e) {
      if (attempt === 2) return { error: String(e), ms: Date.now() - t0 };
      await new Promise((res) => setTimeout(res, 2000));
    }
  }
}

async function pool(jobs, fn) {
  const out = new Array(jobs.length);
  let i = 0;
  await Promise.all(Array.from({ length: CONC }, async () => {
    while (i < jobs.length) { const k = i++; out[k] = await fn(jobs[k], k); }
  }));
  return out;
}

function mcq(it) {
  return `Question: ${it.q}\nA. ${it.opts[0]}\nB. ${it.opts[1]}\nC. ${it.opts[2]}\nD. ${it.opts[3]}\nAnswer:`;
}
const MCQ_HEAD = 'The following is a multiple choice question. Answer with only the letter of the correct option (A, B, C or D).\n\n';
const MCQ_HEAD5 = 'The following are multiple choice questions. Answer the last one with only the letter of the correct option (A, B, C or D).\n\n';

async function runInclude(shots) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'include_items.json'), 'utf8'));
  const jobs = Object.values(data.langs).flat();
  const file = path.join(ROOT, 'results', `${label}.include${shots ? '5' : ''}.jsonl`);
  const t0 = Date.now();
  const res = await pool(jobs, async (it) => {
    let prompt;
    if (shots) {
      const ex = data.shots[it.lang].map((s) => `${mcq(s)} ${s.answer}`).join('\n\n');
      prompt = MCQ_HEAD5 + ex + '\n\n' + mcq(it);
    } else prompt = MCQ_HEAD + mcq(it);
    const r = await chat(prompt, 12);
    return { id: it.id, lang: it.lang, group: it.group, answer: it.answer, out: r.text, reasoning: r.reasoning, error: r.error, ms: r.ms };
  });
  fs.writeFileSync(file, res.map((x) => JSON.stringify(x)).join('\n') + '\n');
  console.log(`include${shots ? '5' : ''}: ${res.length} in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${file}`);
}

async function runTask(constrained, variant = '') {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'task/notes.json'), 'utf8'));
  const jobs = [];
  const EXTRA_EX = ' Write every field in the same language as the transcript. Copy drug names, doses and numbers exactly as dictated.';
  const EXTRA_PR = ' Write "corrected" in the same language as the text. Never change drug names, doses or numbers unless they are clearly misheard.';
  for (const n of data.notes) for (const [lang, t] of Object.entries(n.texts)) {
    let pe = extractionPrompt(t.text), pp = proofPrompt('notes', t.text);
    if (variant === 'L') {
      pe = pe.replace(EXTRACTION_SYSTEM_PROMPT, EXTRACTION_SYSTEM_PROMPT + EXTRA_EX);
      pp = pp.replace(PROOFREADING_SYSTEM_PROMPT, PROOFREADING_SYSTEM_PROMPT + EXTRA_PR);
    }
    jobs.push({ note: n.id, lang, kind: 'extract', prompt: pe, schema: PROCEDURE_NOTE_SCHEMA });
    jobs.push({ note: n.id, lang, kind: 'proof', prompt: pp, schema: PROOFREADING_SCHEMA });
  }
  const file = path.join(ROOT, 'results', `${label}.task${constrained ? 'c' : ''}${variant}.jsonl`);
  const t0 = Date.now();
  const res = await pool(jobs, async (j) => {
    const r = await chat(j.prompt, 1024, constrained ? j.schema : null);
    return { note: j.note, lang: j.lang, kind: j.kind, out: r.text, reasoning: r.reasoning, finish: r.finish, usage: r.usage, timings: r.timings, error: r.error, ms: r.ms };
  });
  fs.writeFileSync(file, res.map((x) => JSON.stringify(x)).join('\n') + '\n');
  console.log(`task${constrained ? 'c' : ''}: ${res.length} in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${file}`);
}

async function runBelebele() {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'belebele_items.json'), 'utf8'));
  const jobs = Object.values(data).flat();
  const file = path.join(ROOT, 'results', `${label}.belebele.jsonl`);
  const t0 = Date.now();
  const res = await pool(jobs, async (it) => {
    const prompt = 'Read the passage and answer the multiple choice question. Answer with only the letter of the correct option (A, B, C or D).\n\nPassage: ' + it.passage + '\n\n' + mcq(it);
    const r = await chat(prompt, 12);
    return { id: it.id, lang: it.lang, group: 'belebele', answer: it.answer, out: r.text, error: r.error, ms: r.ms };
  });
  fs.writeFileSync(file, res.map((x) => JSON.stringify(x)).join('\n') + '\n');
  console.log(`belebele: ${res.length} in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${file}`);
}

if (suite === 'belebele') await runBelebele();
else if (suite === 'include') await runInclude(false);
else if (suite === 'include5') await runInclude(true);
else if (suite === 'task') await runTask(false);
else if (suite === 'taskc') await runTask(true);
else if (suite === 'taskL') await runTask(false, 'L');
else if (suite === 'taskcL') await runTask(true, 'L');
else if (suite === 'prompt') console.log(extractionPrompt('TRANSCRIPT'));
else console.error('suite?');
