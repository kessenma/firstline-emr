import { describe, expect, test } from "bun:test";
import { CLI_SCOPES, EXIT_CODE_MEANINGS } from "@firstline/shared/cli";
import { COMMANDS, GLOBAL_OPTIONS, commandName, type CommandSpec, type OptionSpec } from "./commands";
import { commandHelp, mainHelp, optionLabel } from "./help";
import { parseArgv, UsageError } from "./args";

// The commands of the plan (phase-8-cli.md → Commands), in its order.
const PLAN_COMMANDS = [
  "login",
  "logout",
  "whoami",
  "doctor",
  "export patient",
  "export all",
  "import",
  "import undo",
  "jobs",
  "jobs show",
  "jobs watch",
  "jobs download",
  "jobs cancel",
  "openemr status",
  "openemr connect",
  "openemr test",
  "openemr sign-in",
  "openemr pull",
  "openemr readiness",
  "openemr send",
  "openemr recipe",
  // Opened to command-line keys by Kyle, 2026-12-15.
  "openemr document-category",
  "openemr disconnect",
  "openemr auto-send status",
  "openemr auto-send on",
  "openemr auto-send missions",
  "openemr auto-send off",
  "api-clients list",
  "api-clients add",
  "api-clients edit",
  "api-clients revoke",
  "test-accounts create",
  "test-accounts status",
  "test-accounts list",
  "test-accounts rotate",
  "test-accounts remove",
  // Test notices (docs/features/notification-taps/plan.md, D9).
  "notices send",
  "notices kinds",
  // My cases (docs/features/my-cases/phases/C-cli.md).
  "cases list",
  "cases export",
  "cases import",
  "cases publish",
];

/** argv that sets one option on a command, with a value the parser accepts. */
function argvFor(c: CommandSpec, o: OptionSpec): string[] {
  const args = c.args.filter((a) => a.required).map((a) => a.choices?.[0] ?? "x");
  const opt = o.value ? [`--${o.name}`, o.choices?.[0] ?? "x"] : [`--${o.name}`];
  const needed = o.requires ? [`--${o.requires}`] : [];
  // A oneOf group needs one member; use this option when it is in the group.
  const oneOf = (c.oneOf ?? []).flatMap((g) => (g.includes(o.name) ? [] : [`--${g[0]}`, "x"]));
  return [...c.path, ...args, ...opt, ...needed, ...oneOf];
}

describe("the command table", () => {
  test("has exactly the plan's commands", () => {
    expect(COMMANDS.map(commandName)).toEqual(PLAN_COMMANDS);
  });

  test("an option name means the same thing everywhere (value or flag)", () => {
    const seen = new Map<string, boolean>();
    for (const o of [...GLOBAL_OPTIONS, ...COMMANDS.flatMap((c) => c.options)]) {
      if (seen.has(o.name)) expect(`${o.name}:${seen.get(o.name)}`).toBe(`${o.name}:${!!o.value}`);
      seen.set(o.name, !!o.value);
    }
  });

  test("no command repeats a global option or one of its own", () => {
    for (const c of COMMANDS) {
      const names = [...GLOBAL_OPTIONS, ...c.options].map((o) => o.name);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  test("every description is one line, and scopes are known", () => {
    for (const c of COMMANDS) {
      for (const text of [c.summary, ...c.options.map((o) => o.description), ...c.args.map((a) => a.description)]) {
        expect(text.includes("\n")).toBe(false);
        expect(text.length).toBeGreaterThan(3);
      }
      if (c.scope && c.scope !== "any" && c.scope !== "job") expect(CLI_SCOPES).toContain(c.scope);
    }
  });
});

describe("help lists everything (CD17)", () => {
  test("firstline --help names every command and every exit code", () => {
    const text = mainHelp();
    for (const c of COMMANDS) expect(text).toContain(`  ${commandName(c)}  `.replace(/ +$/, " "));
    for (const c of COMMANDS) expect(text).toContain(c.summary);
    for (const code of Object.keys(EXIT_CODE_MEANINGS)) expect(text).toContain(`  ${code} `);
    for (const o of GLOBAL_OPTIONS) expect(text).toContain(optionLabel(o));
  });

  test("every option the parser accepts for a command is in that command's help", () => {
    let checked = 0;
    for (const c of COMMANDS) {
      const help = commandHelp(c);
      for (const o of [...c.options, ...GLOBAL_OPTIONS]) {
        if (o.name === "help" || o.name === "version") continue;
        const parsed = parseArgv(argvFor(c, o));
        expect(parsed.command).toBe(c);
        expect(parsed.options[o.name]).toBeDefined();
        expect(help).toContain(`--${o.name}`);
        expect(help).toContain(o.description);
        checked++;
      }
      for (const a of c.args) expect(help).toContain(`<${a.name}>`);
    }
    const expected = COMMANDS.reduce((n, c) => n + c.options.length + GLOBAL_OPTIONS.length - 2, 0);
    expect(checked).toBe(expected);
  });

  test("and the parser accepts nothing else", () => {
    for (const c of COMMANDS) {
      expect(() => parseArgv([...c.path, "--not-an-option"])).toThrow(UsageError);
      // An option of another command is refused here too.
      const foreign = COMMANDS.flatMap((x) => x.options).find((o) => !c.options.some((m) => m.name === o.name));
      if (foreign) {
        const args = c.args.filter((a) => a.required).map((a) => a.choices?.[0] ?? "x");
        const argv = [...c.path, ...args, `--${foreign.name}`, ...(foreign.value ? ["x"] : [])];
        expect(() => parseArgv(argv)).toThrow(UsageError);
      }
    }
  });
});
