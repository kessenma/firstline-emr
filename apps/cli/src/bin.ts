// apps/cli/src/bin.ts
// The bundled file's entry (`bun build` → dist/firstline.mjs). Runs on Node 20+ or Bun.
import { run } from "./main";

const MIN_NODE_MAJOR = 20;
const isBun = typeof (process.versions as Record<string, string | undefined>).bun === "string";
const nodeMajor = Number(process.versions.node.split(".")[0]);

if (!isBun && nodeMajor < MIN_NODE_MAJOR) {
  process.stderr.write(`firstline needs Node ${MIN_NODE_MAJOR} or newer (this is Node ${process.versions.node}).\n`);
  process.exit(2);
}

run(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: unknown) => {
    // The error class only: messages can carry server or file details.
    process.stderr.write(`firstline failed unexpectedly (${(err as Error)?.name ?? "Error"}).\n`);
    process.exit(1);
  },
);
