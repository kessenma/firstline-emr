// Measures what a phone downloads from PowerSync, per bucket, by reading the sync stream the
// way the app does (HTTP streaming, JSON lines). Local test stack only (up.sh).
//
//   BASE_URL=http://localhost:3418 POWERSYNC_URL=http://localhost:6096 \
//     bun scripts/openemr-test/powersync/measure-buckets.ts [--email someone@…] [--json out.json]
//
// Sign-in: E2E_EMAIL / E2E_PASSWORD (default: the demo admin and the seed's public demo
// password). Prints, per bucket and table: rows (PUT ops) and bytes. "data bytes" is the row's
// JSON text; "op bytes" is the whole op as sent (op id, type, id, checksum, data); the gzip
// figure is the bucket's ops gzip-compressed together. The real stream may be compressed or
// binary, so treat gzip as the lower and op bytes as the upper bound.

import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3418").replace(/\/$/, "");
const POWERSYNC_URL = (process.env.POWERSYNC_URL ?? "http://localhost:6096").replace(/\/$/, "");
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const email = arg("--email") ?? process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const password = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";

const login = await fetch(`${BASE_URL}/api/auth/mobile-login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
const { powerSyncToken } = (await login.json()) as { powerSyncToken?: string };
if (!powerSyncToken) throw new Error(`mobile login answered ${login.status} without a PowerSync token`);

const res = await fetch(`${POWERSYNC_URL}/sync/stream`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Token ${powerSyncToken}` },
  body: JSON.stringify({ buckets: [], include_checksum: true, raw_data: true, client_id: "measure-buckets" }),
});
if (!res.ok || !res.body) throw new Error(`sync stream answered ${res.status}: ${await res.text()}`);

type Stat = { rows: number; dataBytes: number; opBytes: number; ops: string[] };
const stats = new Map<string, Stat>();
let streamBytes = 0;
const decoder = new TextDecoder();
const reader = res.body.getReader();
let buffer = "";
let done = false;
const deadline = Date.now() + 120_000;

while (!done && Date.now() < deadline) {
  const chunk = await reader.read();
  if (chunk.done) break;
  streamBytes += chunk.value.byteLength;
  buffer += decoder.decode(chunk.value, { stream: true });
  let nl: number;
  while ((nl = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.data) {
      const bucket = String(msg.data.bucket).replace(/^\d+#/, "").replace(/\[.*$/, "");
      for (const op of msg.data.data ?? []) {
        const key = `${bucket}\t${op.object_type ?? "-"}`;
        const s = stats.get(key) ?? { rows: 0, dataBytes: 0, opBytes: 0, ops: [] };
        const text = JSON.stringify(op);
        if (op.op === "PUT") s.rows += 1;
        s.dataBytes += typeof op.data === "string" ? Buffer.byteLength(op.data) : 0;
        s.opBytes += Buffer.byteLength(text);
        s.ops.push(text);
        stats.set(key, s);
      }
    }
    if (msg.checkpoint_complete) done = true;
  }
}
await reader.cancel().catch(() => {});
if (!done) console.error("warning: no checkpoint_complete within 120 s; numbers are partial");

const rows = [...stats.entries()]
  .map(([key, s]) => {
    const [bucket, table] = key.split("\t");
    return {
      bucket,
      table,
      rows: s.rows,
      dataBytes: s.dataBytes,
      opBytes: s.opBytes,
      gzipBytes: gzipSync(s.ops.join("\n")).byteLength,
    };
  })
  .sort((a, b) => a.bucket.localeCompare(b.bucket) || a.table.localeCompare(b.table));

console.log(`user ${email}: stream ${streamBytes} bytes (JSON lines, uncompressed)`);
console.log(["bucket", "table", "rows", "data bytes", "op bytes", "gzip bytes"].join("\t"));
for (const r of rows) console.log([r.bucket, r.table, r.rows, r.dataBytes, r.opBytes, r.gzipBytes].join("\t"));
const out = arg("--json");
if (out) writeFileSync(out, JSON.stringify({ email, streamBytes, rows }, null, 2));
