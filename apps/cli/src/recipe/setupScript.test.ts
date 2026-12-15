// The setup script (recipe --script) run for real under sh and dash, against a fake `docker`
// and a fake `mysql` that keep four made-up `globals` rows in a file. No OpenEMR needed; the
// live check against OpenEMR containers is in the package's log. All values are made up.

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setupScript, type SetupScriptInput } from "./setupScript";

const SITE = "https://openemr.example.org";
const FAKE_PASS = "made-up-db-pass";

const has = (cmd: string) => spawnSync("sh", ["-c", `command -v ${cmd}`]).status === 0;
const SHELLS = ["sh", ...(has("dash") ? ["dash"] : [])];

function input(over: Partial<SetupScriptInput> = {}): SetupScriptInput {
  return {
    siteAddress: SITE,
    firstlineServer: "https://emr.example.org",
    commit: "abc1234",
    cliVersion: "0.1.0",
    writtenOn: "2026-12-15",
    connected: true,
    clients: { pull: "pull-made-up", send: "send-made-up" },
    ...over,
  };
}

// ── Fakes ──

const FAKE_DOCKER = [
  "#!/bin/sh",
  "# fake docker: ps lists $FAKE_DIR/ps.txt; exec runs the command here",
  'case "$1" in',
  '  ps) cat "$FAKE_DIR/ps.txt"; exit 0 ;;',
  "  exec)",
  "    shift",
  '    if [ "$1" = "-i" ]; then shift; fi',
  '    printf "%s\\n" "$1" >> "$FAKE_DIR/exec.log"',
  "    shift",
  '    exec "$@" ;;',
  "esac",
  "exit 1",
].join("\n");

const FAKE_MYSQL = [
  "#!/bin/sh",
  "# fake mysql: SELECT prints $FAKE_DIR/globals.tsv; UPDATE sets the four rows",
  'printf "%s\\n" "$*" >> "$FAKE_DIR/argv.log"',
  'if [ -n "$MYSQL_PWD" ]; then printf "%s\\n" "$MYSQL_PWD" >> "$FAKE_DIR/pwd.log"; fi',
  "sql=$(cat)",
  'printf "%s\\n" "$sql" >> "$FAKE_DIR/sql.log"',
  'case "$sql" in',
  '  SELECT*) cat "$FAKE_DIR/globals.tsv" ;;',
  "  UPDATE*)",
  "    addr=$(printf '%s' \"$sql\" | sed -n \"s/.*SET gl_value = '\\([^']*\\)' WHERE gl_name = 'site_addr_oath'.*/\\1/p\")",
  '    printf "rest_api\\t1\\nrest_fhir_api\\t1\\nrest_system_scopes_api\\t1\\nsite_addr_oath\\t%s\\n" "$addr" > "$FAKE_DIR/globals.tsv" ;;',
  "esac",
].join("\n");

let dir: string;

function writeExec(path: string, text: string) {
  writeFileSync(path, text + "\n");
  chmodSync(path, 0o755);
}

/** A made-up OpenEMR folder with sqlconf.php and version.php. */
function openemrDir(version = ["8", "6", "0"], withEnvSupport = true): string {
  const d = join(dir, "openemr");
  mkdirSync(join(d, "sites", "default"), { recursive: true });
  writeFileSync(
    join(d, "sites", "default", "sqlconf.php"),
    ["<?php", "$host\t= 'db.example.org';", "$port\t= '3306';", "$login\t= 'openemr';", `$pass\t= '${FAKE_PASS}';`, "$dbase\t= 'openemr';", "?>"].join("\n"),
  );
  writeFileSync(join(d, "version.php"), [`<?php`, `$v_major = '${version[0]}';`, `$v_minor = '${version[1]}';`, `$v_patch = '${version[2]}';`, `$v_tag = '';`].join("\n"));
  if (withEnvSupport) writeFileSync(join(d, "openemr.sh"), "# reads OPENEMR_SETTING_* on start\n");
  return d;
}

function globals(rows: Record<string, string>) {
  writeFileSync(join(dir, "globals.tsv"), Object.entries(rows).map(([k, v]) => `${k}\t${v}`).join("\n") + "\n");
}
const readGlobals = () => readFileSync(join(dir, "globals.tsv"), "utf8");
const OFF = { rest_api: "0", rest_fhir_api: "0", rest_system_scopes_api: "0", site_addr_oath: "" };

/** Runs the script with a bin folder holding the fakes asked for (and nothing else but /usr/bin:/bin). */
function runScript(shell: string, args: string[], opts: { tools?: Array<"docker" | "mysql">; script?: string; env?: Record<string, string> } = {}) {
  const bin = join(dir, `bin-${(opts.tools ?? ["docker", "mysql"]).join("-")}`);
  mkdirSync(bin, { recursive: true });
  for (const t of opts.tools ?? ["docker", "mysql"]) {
    if (t === "docker") writeExec(join(bin, "docker"), FAKE_DOCKER);
    if (t === "mysql") {
      writeExec(join(bin, "mysql"), FAKE_MYSQL);
      writeExec(join(bin, "mariadb"), FAKE_MYSQL);
    }
  }
  const file = join(dir, "setup-openemr.sh");
  writeFileSync(file, opts.script ?? setupScript(input()));
  const r = spawnSync(shell, [file, ...args], {
    env: { PATH: `${bin}:/usr/bin:/bin`, FAKE_DIR: dir, HOME: dir, ...(opts.env ?? {}) },
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
  });
  return { code: r.status, out: r.stdout, err: r.stderr, all: r.stdout + r.stderr };
}
const log = (name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "");

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fl-setup-"));
  writeFileSync(join(dir, "ps.txt"), "");
  globals(OFF);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the script's text", () => {
  test("parses under sh, dash and (when installed) shellcheck -s sh", () => {
    const file = join(dir, "s.sh");
    writeFileSync(file, setupScript(input()));
    for (const shell of SHELLS) expect(spawnSync(shell, ["-n", file]).status).toBe(0);
    if (has("shellcheck")) {
      const r = spawnSync("shellcheck", ["-s", "sh", file], { encoding: "utf8" });
      expect(r.stdout).toBe("");
      expect(r.status).toBe(0);
    }
  });

  test("its SQL names no table but globals and no setting but the four", () => {
    const text = setupScript(input());
    const tables = [...text.matchAll(/\b(?:UPDATE|FROM|INTO|TABLE|JOIN)\s+([a-z_]+)/g)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThan(0);
    expect(new Set(tables)).toEqual(new Set(["globals"]));
    expect(text).not.toMatch(/\b(DELETE|INSERT|DROP|ALTER|TRUNCATE)\b/);
    expect(text).not.toMatch(/patient_data|oauth_clients|users_secure/);
  });

  test("holds no secret and refuses an address that could break out of SQL or sh", () => {
    expect(setupScript(input())).not.toContain(FAKE_PASS);
    expect(() => setupScript(input({ siteAddress: "https://a.example.org'; x" }))).toThrow();
    expect(() => setupScript(input({ siteAddress: "https://a.example.org/$(id)" }))).toThrow();
  });
});

for (const shell of SHELLS) {
  describe(`run under ${shell}`, () => {
    test("dry run: shows now → would be, changes nothing, exit 0", () => {
      const d = openemrDir();
      const r = runScript(shell, ["--container", "oe-made-up", "--openemr-dir", d]);
      expect(r.code).toBe(0);
      expect(r.out).toContain("OpenEMR 8.6.0 in container oe-made-up");
      expect(r.out).toMatch(/rest_api\s+0 -> 1/);
      expect(r.out).toContain(`-> ${SITE}`);
      expect(r.out).toContain("Dry run: nothing was changed");
      expect(r.out).toContain("OPENEMR_SETTING_rest_api: 1");
      expect(log("sql.log")).not.toContain("UPDATE");
      expect(readGlobals()).toContain("rest_api\t0");
    });

    test("--apply without a terminal and without --yes: declined, exit 3, nothing changed", () => {
      const r = runScript(shell, ["--apply", "--container", "oe-made-up", "--openemr-dir", openemrDir()]);
      expect(r.code).toBe(3);
      expect(log("sql.log")).not.toContain("UPDATE");
    });

    test("--apply --yes: sets the four rows, reads them back, prints the screen steps; a rerun has nothing to change", () => {
      const d = openemrDir();
      const r = runScript(shell, ["--apply", "--yes", "--container", "oe-made-up", "--openemr-dir", d]);
      expect(r.code).toBe(0);
      expect(r.out).toContain("Read back from OpenEMR");
      expect(r.out).toContain("Done: the four settings are on.");
      expect(r.out).toContain('Edit \\"Firstline (pull)\\"'.replace(/\\/g, ""));
      expect(r.out).toContain("firstline openemr test pull");
      expect(readGlobals()).toBe(`rest_api\t1\nrest_fhir_api\t1\nrest_system_scopes_api\t1\nsite_addr_oath\t${SITE}\n`);
      // The password reached mysql through MYSQL_PWD only, never as an argument.
      expect(log("pwd.log")).toContain(FAKE_PASS);
      expect(log("argv.log")).not.toContain(FAKE_PASS);
      expect(r.all).not.toContain(FAKE_PASS);
      // Every statement it sent reads or updates globals.
      for (const stmt of log("sql.log").split(";").map((s) => s.trim()).filter(Boolean)) {
        expect(stmt).toMatch(/^(SELECT gl_name, gl_value FROM globals WHERE|UPDATE globals SET gl_value = )/);
      }
      const again = runScript(shell, ["--apply", "--yes", "--container", "oe-made-up", "--openemr-dir", d]);
      expect(again.code).toBe(0);
      expect(again.out).toContain("Nothing to change");
      expect(log("sql.log").match(/UPDATE/g)?.length).toBe(2);
    });

    test("--site-address overrides the address in the script", () => {
      const r = runScript(shell, ["--container", "oe-made-up", "--openemr-dir", openemrDir(), "--site-address", "https://other.example.org/"]);
      expect(r.code).toBe(0);
      expect(r.out).toContain("-> https://other.example.org");
    });

    test("a script without an address needs --site-address (exit 2)", () => {
      const r = runScript(shell, ["--container", "oe-made-up", "--openemr-dir", openemrDir()], { script: setupScript(input({ siteAddress: "" })) });
      expect(r.code).toBe(2);
      expect(r.err).toContain("--site-address");
    });

    test("a bad --site-address is refused before anything runs (exit 2)", () => {
      const r = runScript(shell, ["--site-address", "https://x.example.org/'; DROP TABLE x"]);
      expect(r.code).toBe(2);
      expect(log("sql.log")).toBe("");
    });

    test("two OpenEMR containers: lists them, exit 2", () => {
      writeFileSync(join(dir, "ps.txt"), "oe-one openemr/openemr:8.6.0\nweb nginx:1\noe-two openemr/openemr:7.0.0\n");
      const r = runScript(shell, []);
      expect(r.code).toBe(2);
      expect(r.err).toContain("oe-one");
      expect(r.err).toContain("oe-two");
      expect(r.err).toContain("--container");
    });

    test("one OpenEMR container is found by its image", () => {
      writeFileSync(join(dir, "ps.txt"), "web nginx:1\noe-only openemr/openemr:8.6.0\n");
      const r = runScript(shell, []);
      // The fake container has no OpenEMR at the usual paths: the script says so and prints the SQL.
      expect(r.code).toBe(2);
      expect(r.err).toContain("inside container oe-only");
      expect(r.out).toContain("UPDATE globals SET gl_value = '1'");
    });

    test("neither Docker nor a known install: prints the SQL, exit 2", () => {
      const r = runScript(shell, [], { tools: ["mysql"] });
      expect(r.code).toBe(2);
      expect(r.out).toContain(`UPDATE globals SET gl_value = '${SITE}' WHERE gl_name = 'site_addr_oath';`);
    });

    test("plain install with --openemr-dir: the same change through the host's mysql", () => {
      const r = runScript(shell, ["--apply", "--yes", "--openemr-dir", openemrDir()], { tools: ["mysql"] });
      expect(r.code).toBe(0);
      expect(r.out).toContain("OpenEMR 8.6.0 at ");
      expect(readGlobals()).toContain("rest_system_scopes_api\t1");
      expect(log("exec.log")).toBe("");
    });

    test("plain install without a mysql client: prints the SQL, exit 2", () => {
      const r = runScript(shell, ["--apply", "--yes", "--openemr-dir", openemrDir()], { tools: [] });
      expect(r.code).toBe(2);
      expect(r.err).toContain("No mysql or mariadb client");
      expect(r.out).toContain("UPDATE globals");
    });

    test("a 7.x image (reads the variables only at its first install): the database change, no compose lines", () => {
      const r = runScript(shell, ["--apply", "--yes", "--container", "oe-old", "--openemr-dir", openemrDir(["7", "0", "0"], false)]);
      expect(r.code).toBe(0);
      expect(r.out).toContain("OpenEMR 7.0.0");
      expect(r.out).toContain("reads OPENEMR_SETTING_* only when it first installs OpenEMR");
      expect(r.out).not.toContain("OPENEMR_SETTING_rest_api: 1");
    });

    test("the container's own OPENEMR_SETTING_* lines that disagree are named", () => {
      const r = runScript(shell, ["--container", "oe-made-up", "--openemr-dir", openemrDir()], {
        env: { OPENEMR_SETTING_rest_api: "0", OPENEMR_SETTING_rest_fhir_api: "1" },
      });
      expect(r.code).toBe(0);
      expect(r.out).toContain("OPENEMR_SETTING_rest_api");
      expect(r.out).not.toMatch(/^\s+OPENEMR_SETTING_rest_fhir_api$/m);
    });

    test("a missing globals row: says to save the Connectors page once, exit 1, nothing changed", () => {
      globals({ rest_api: "0", rest_fhir_api: "0", site_addr_oath: "" });
      const r = runScript(shell, ["--apply", "--yes", "--container", "oe-made-up", "--openemr-dir", openemrDir()]);
      expect(r.code).toBe(1);
      expect(r.out).toContain("(no row)");
      expect(log("sql.log")).not.toContain("UPDATE");
    });
  });
}
