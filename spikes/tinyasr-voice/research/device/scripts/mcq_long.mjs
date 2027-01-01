// Variant for models that explain instead of answering with a bare letter (Granite 4.2 in
// non-thinking mode): same Belebele / INCLUDE prompts as harness.mjs, but max_tokens 320, and the
// answer is read from the END of the reply ("answer is C", "**C**", "C." on the last lines).
// usage: node mcq_long.mjs <label> <belebele|include> [port]   -> results/<label>.<suite>-long.jsonl + a score line
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(process.env.HOME, '.hermes/cache/scratch/voice-device-models');
const [label, suite, portArg] = process.argv.slice(2);
const URL = `http://127.0.0.1:${portArg || '8341'}/v1/chat/completions`;
const CONC = 4;
const mcq = (it) => `Question: ${it.q}\nA. ${it.opts[0]}\nB. ${it.opts[1]}\nC. ${it.opts[2]}\nD. ${it.opts[3]}\nAnswer:`;
const HEAD = 'The following is a multiple choice question. Answer with only the letter of the correct option (A, B, C or D).\n\n';

async function chat(content) {
  const body = { messages: [{ role: 'user', content }], temperature: 0, top_p: 1, max_tokens: 320, seed: 0, chat_template_kwargs: { enable_thinking: false } };
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 200));
      return j.choices[0].message.content ?? '';
    } catch (e) {
      if (a === 2) return `ERROR ${e}`;
      await new Promise((res) => setTimeout(res, 2000));
    }
  }
}

export function finalLetter(text) {
  const t = (text || '').trim();
  const bare = t.match(/^\(?([ABCD])(?:[).:\s*]|$)/);
  if (bare) return bare[1];
  const pats = [/answer(?: is)?\s*[:：]?\s*\**\(?([ABCD])\b/gi, /\*\*\(?([ABCD])[).]?\*\*/g, /(?:^|\n)\s*\(?([ABCD])[).]\s/g];
  let best = null;
  for (const p of pats) {
    for (const m of t.matchAll(p)) if (!best || m.index > best.index) best = { index: m.index, l: m[1].toUpperCase() };
  }
  return best ? best.l : null;
}

const items = suite === 'belebele'
  ? Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'belebele_items.json'), 'utf8'))).flat()
  : Object.values(JSON.parse(fs.readFileSync(path.join(ROOT, 'include_items.json'), 'utf8')).langs).flat();
const out = new Array(items.length);
let i = 0;
await Promise.all(Array.from({ length: CONC }, async () => {
  while (i < items.length) {
    const k = i++;
    const it = items[k];
    const prompt = suite === 'belebele'
      ? 'Read the passage and answer the multiple choice question. Answer with only the letter of the correct option (A, B, C or D).\n\nPassage: ' + it.passage + '\n\n' + mcq(it)
      : HEAD + mcq(it);
    const text = await chat(prompt);
    out[k] = { id: it.id, lang: it.lang, group: it.group, answer: it.answer, out: text, letter: finalLetter(text) };
  }
}));
fs.writeFileSync(path.join(ROOT, 'results', `${label}.${suite}-long.jsonl`), out.map((x) => JSON.stringify(x)).join('\n') + '\n');
const by = {};
for (const r of out) {
  const b = (by[r.lang] ??= { n: 0, ok: 0, none: 0 });
  b.n++; if (r.letter === r.answer) b.ok++; if (!r.letter) b.none++;
}
const all = Object.values(by).reduce((a, b) => ({ n: a.n + b.n, ok: a.ok + b.ok, none: a.none + b.none }), { n: 0, ok: 0, none: 0 });
console.log(label, suite + '-long', Object.entries(by).map(([l, b]) => `${l} ${Math.round((100 * b.ok) / b.n)}`).join(' | '), `| all ${Math.round((100 * all.ok) / all.n)} | no letter ${all.none}/${all.n}`);
