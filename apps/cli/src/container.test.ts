// apps/cli/src/container.test.ts
// The CLI inside the web image (OpenEMR plan, Phase 8 → P8-E): the wrapper on PATH, the file the
// server offers at /cli/firstline.mjs and the keys folder on a named volume must name the same
// paths in the wrapper, apps/web/Dockerfile and both compose files.
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLI_DOWNLOAD_PATH } from "@firstline/shared/cli";

const root = join(import.meta.dir, "../../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const WRAPPER = "apps/cli/container/firstline";
const KEYS_DIR = "/var/lib/firstline-cli";

describe("firstline in the web image", () => {
  test("the wrapper runs the file the server offers", () => {
    const wrapper = read(WRAPPER);
    const dockerfile = read("apps/web/Dockerfile");
    expect(wrapper).toContain(`exec bun /app/public${CLI_DOWNLOAD_PATH} "$@"`);
    // /app is the app folder of the standalone output (/srv/firstline/apps/web, a link).
    expect(dockerfile).toContain(`/out/firstline.mjs /srv/firstline/apps/web/public${CLI_DOWNLOAD_PATH}`);
    expect(dockerfile).toContain("ln -s /srv/firstline/apps/web /app");
    expect(dockerfile).toContain(`COPY --chmod=755 ${WRAPPER} /usr/local/bin/firstline`);
  });

  test("the keys folder is made owner-only in the image and kept on a named volume", () => {
    expect(read(WRAPPER)).toContain(`FIRSTLINE_CONFIG:-${KEYS_DIR}`);
    const dockerfile = read("apps/web/Dockerfile");
    expect(dockerfile).toContain(`chown nextjs:nodejs ${KEYS_DIR}`);
    expect(dockerfile).toContain(`chmod 700 ${KEYS_DIR}`);
    for (const compose of ["docker-compose.web.yml", "docker-compose.yaml"]) {
      const text = read(compose);
      expect(text).toContain(`- firstline-cli:${KEYS_DIR}`);
      expect(text).toMatch(/^volumes:\n(?:  .*\n)*  firstline-cli:/m);
    }
  });

  test("the wrapper points the CLI at the container's own port and keeps given settings", () => {
    const dir = mkdtempSync(join(tmpdir(), "fl-wrapper-"));
    try {
      // A stand-in `bun` that prints what the wrapper hands it.
      const fake = join(dir, "bun");
      writeFileSync(fake, '#!/bin/sh\necho "$FIRSTLINE_CONNECT_URL|$FIRSTLINE_CONFIG|$*"\n');
      chmodSync(fake, 0o755);
      const runWrapper = (env: Record<string, string>) =>
        Bun.spawnSync(["sh", join(root, WRAPPER), "doctor", "--json"], { env: { PATH: `${dir}:/usr/bin:/bin`, ...env } })
          .stdout.toString()
          .trim();
      expect(runWrapper({})).toBe(`http://127.0.0.1:3000|${KEYS_DIR}|/app/public${CLI_DOWNLOAD_PATH} doctor --json`);
      expect(runWrapper({ PORT: "3483" })).toBe(`http://127.0.0.1:3483|${KEYS_DIR}|/app/public${CLI_DOWNLOAD_PATH} doctor --json`);
      expect(runWrapper({ FIRSTLINE_CONNECT_URL: "http://localhost:9", FIRSTLINE_CONFIG: "/tmp/k" })).toBe(
        `http://localhost:9|/tmp/k|/app/public${CLI_DOWNLOAD_PATH} doctor --json`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
