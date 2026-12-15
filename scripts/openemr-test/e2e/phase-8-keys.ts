// Command-line keys through the admin routes, for phase-8-test-install.sh (the CLI itself never
// makes keys: an admin does, in Data exchange). Signs in with the mobile login (E2E_EMAIL /
// E2E_PASSWORD, as the other e2e scripts) on BASE_URL. Prints no secret: the one-time code goes
// to a 0600 file only.
//
//   bun phase-8-keys.ts make <name> <scopes,comma,separated> <code file>   → prints the key id
//   bun phase-8-keys.ts revoke <key id>…        → revokes each (one already revoked is fine)
//   bun phase-8-keys.ts states <key id>…        → "<key id> <state>" per key (from the list)

import { writeFileSync } from "node:fs";

const BASE_URL = (process.env.BASE_URL ?? "").replace(/\/$/, "");
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? "";
const KEYS = "/api/admin/data-exchange/cli-keys";
const [cmd, ...args] = process.argv.slice(2);

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}
if (!BASE_URL || !PASSWORD) fail("needs BASE_URL and E2E_PASSWORD");

async function call(method: string, path: string, token: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

const login = await call("POST", "/api/auth/mobile-login", "", { email: EMAIL, password: PASSWORD });
if (login.status !== 200 || !login.json?.authToken) fail(`admin sign-in answered ${login.status}`);
const token = login.json.authToken as string;

if (cmd === "make") {
  const [name, scopes, codeFile] = args;
  if (!name || !scopes || !codeFile) fail("make <name> <scopes> <code file>");
  const res = await call("POST", KEYS, token, { name, scopes: scopes.split(","), expiresInDays: 30 });
  if (res.status !== 201 || !res.json?.code) fail(`key not made: ${res.status} ${res.json?.error ?? ""}`);
  writeFileSync(codeFile, `${res.json.code}\n`, { mode: 0o600 });
  console.log(res.json.key.id);
} else if (cmd === "revoke") {
  for (const id of args) {
    const res = await call("DELETE", `${KEYS}/${id}`, token);
    if (res.status !== 200 && res.status !== 409) fail(`revoking ${id} answered ${res.status}`);
  }
} else if (cmd === "states") {
  const res = await call("GET", KEYS, token);
  if (res.status !== 200) fail(`key list answered ${res.status}`);
  for (const id of args) console.log(`${id} ${(res.json.keys as any[]).find((k) => k.id === id)?.state ?? "missing"}`);
} else {
  fail("usage: make | revoke | states");
}
