#!/usr/bin/env bun
// scripts/fhir-api-client/cli.ts — the sample client from the command line (see README.md).
//
//   bun scripts/fhir-api-client/cli.ts keygen [--alg ES384|RS384]
//   bun scripts/fhir-api-client/cli.ts token
//   bun scripts/fhir-api-client/cli.ts problems <patient id>
//   bun scripts/fhir-api-client/cli.ts search <Type> [name=value ...]
//   bun scripts/fhir-api-client/cli.ts export [--group <mission id> | --patients] [--since <instant>]
//                                             [--type Patient,Condition] [--out <folder>]
//
// Settings: FHIR_BASE (`<server>/api/fhir`), FHIR_CLIENT_ID (shown after registering),
// FHIR_CLIENT_DIR (where the key lives; default scripts/fhir-api-client/.keys, git-ignored).

import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FhirApiClient, keyFromPrivateJwk, makeKeyPair, privateJwk, publicJwks, type Alg } from "./client";

const DIR = process.env.FHIR_CLIENT_DIR ?? join(import.meta.dir, ".keys");
const KEY_FILE = join(DIR, "private-key.json");
const [command, ...args] = process.argv.slice(2);

function flag(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

function client(): FhirApiClient {
  const fhirBase = process.env.FHIR_BASE;
  const clientId = process.env.FHIR_CLIENT_ID;
  if (!fhirBase || !clientId) throw new Error("Set FHIR_BASE (<server>/api/fhir) and FHIR_CLIENT_ID.");
  if (!existsSync(KEY_FILE)) throw new Error(`No key in ${DIR}: run keygen first.`);
  const key = keyFromPrivateJwk(JSON.parse(readFileSync(KEY_FILE, "utf8")));
  return new FhirApiClient({ fhirBase, clientId, key });
}

async function main() {
  switch (command) {
    case "keygen": {
      const alg = (flag("alg") ?? "ES384") as Alg;
      if (alg !== "ES384" && alg !== "RS384") throw new Error("--alg is ES384 or RS384.");
      if (existsSync(KEY_FILE) && !args.includes("--force")) throw new Error(`${KEY_FILE} exists; add --force to replace it.`);
      const key = makeKeyPair(alg);
      mkdirSync(DIR, { recursive: true, mode: 0o700 });
      writeFileSync(KEY_FILE, JSON.stringify(privateJwk(key)), { mode: 0o600 });
      chmodSync(KEY_FILE, 0o600);
      writeFileSync(join(DIR, "public-jwks.json"), JSON.stringify(publicJwks(key), null, 2));
      console.error(`Private key saved to ${KEY_FILE} (only you can read it). Paste this public key set into Firstline:`);
      console.log(JSON.stringify(publicJwks(key), null, 2));
      return;
    }
    case "token": {
      const c = client();
      await c.token();
      console.log(`Token received; scope: ${c.grantedScope}`);
      return;
    }
    case "problems": {
      const id = args[0];
      if (!id) throw new Error("problems <patient id>");
      for (const r of await client().problems(id)) {
        const text = r.code?.text ?? r.code?.coding?.[0]?.display ?? "(no text)";
        console.log(`${r.id}  ${r.clinicalStatus?.coding?.[0]?.code ?? "-"}  ${text}`);
      }
      return;
    }
    case "search": {
      const [type, ...pairs] = args;
      if (!type) throw new Error("search <Type> [name=value ...]");
      const params = Object.fromEntries(pairs.map((p: string) => p.split("=", 2) as [string, string]));
      const pages = await client().searchAll(type, params);
      const ids = pages.flatMap((p) => (p.entry ?? []).map((e: any) => `${e.resource.resourceType}/${e.resource.id}`));
      console.log(`${pages.length} page(s), ${ids.length} resource(s)`);
      for (const id of ids) console.log(id);
      return;
    }
    case "export": {
      const group = flag("group");
      const level = group ? "group" : args.includes("--patients") ? "patient" : "system";
      const types = flag("type")?.split(",").filter(Boolean);
      const out = flag("out") ?? join(DIR, "..", "out", new Date().toISOString().replace(/[:.]/g, "-"));
      const c = client();
      const { manifest } = await c.bulkExport({
        level,
        group,
        types,
        since: flag("since"),
        onPoll: (status, progress) => console.error(`  status ${status}${progress ? ` · ${progress}` : ""}`),
      });
      const files = await c.download(manifest, out);
      console.log(`transactionTime ${manifest.transactionTime}; files in ${out}`);
      for (const kind of ["output", "deleted", "error"] as const) {
        for (const [type, lines] of Object.entries(files[kind])) console.log(`  ${kind} ${type}: ${lines.length}`);
      }
      return;
    }
    default:
      console.log(readFileSync(new URL(import.meta.url)).toString().split("\n").slice(1, 13).join("\n"));
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
