// `firstline cases list | export | import` against a fake Firstline: what is asked for, what is
// printed and written, the import's dry run and --apply, and what is refused before any request.
// Every name, record number and mission here is made up.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import {
  CLI_CASES_IMPORT_PATH,
  CLI_CASES_PATH,
  CLI_CASES_PUBLISH_PATH,
  IMPORT_TEMPLATE_HEADER,
  parseImportCsv,
  type CaseListItem,
  type CliCasesResponse,
  type CliImportResponse,
  type DraftRow,
  type ImportInput,
  type PublishInput,
  type PublishResponse,
} from "@firstline/shared/my-cases";
import type { BinaryStdout, ExchangeIo } from "../files";
import { run } from "../main";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo, type TestIo } from "../fakeServer.test";
import { CASES_NOT_ON_SERVER, PUBLISH_WARNING, caseText, dayWindows, listQuery } from "./cases";

const DX = "/api/admin/data-exchange";
const NOW = new Date("2027-01-04T12:00:00.000Z");
const MISSION = { id: "11111111-1111-4111-8111-111111111111", name: "Made-up Mission" };

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
let work: string;
let t: TestIo;
let stdoutBytes: Buffer[];

function newIo(opts: Parameters<typeof testIo>[0] & { stdoutTTY?: boolean } = {}) {
  t = testIo({ start: NOW, ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
  stdoutBytes = [];
  const stdout: BinaryStdout = { isTTY: opts.stdoutTTY ?? false, write: async (c) => void stdoutBytes.push(Buffer.from(c)) };
  (t.io as ExchangeIo).stdout = stdout;
  (t.io as ExchangeIo).cwd = work;
  return t;
}
const calls = (method: string, path: string) => fl.fake.calls.filter((c) => c.method === method && c.path === path);
const result = (): CliResult => JSON.parse(t.stdout().trim().split("\n").pop()!);

function item(over: Partial<CaseListItem> & { id: string }): CaseListItem {
  return {
    patientId: `p-${over.id}`,
    missionId: MISSION.id,
    operation: "Inguinal hernia repair",
    hospital: null,
    status: "planned",
    plannedOn: "2027-01-04",
    room: "Room 1",
    listPosition: 1,
    plannedMinutes: 60,
    standby: false,
    confirmedAt: null,
    confirmedByName: null,
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    createdAt: "2026-12-20T10:00:00.000Z",
    updatedAt: "2026-12-20T10:00:00.000Z",
    patient: { id: `p-${over.id}`, firstName: "Amal", lastName: "Testpatient", initials: "A.T.", mrn: "1042", status: "Pre-Op / Cleared" },
    assignments: [
      {
        id: `a-${over.id}`,
        caseId: over.id,
        patientId: `p-${over.id}`,
        missionId: MISSION.id,
        userId: "u-1",
        name: "Test Clinician 1",
        localStaffId: null,
        role: "surgeon",
        state: "on",
        via: "planner",
        addedById: "u-0",
        addedByName: "Test Admin 1",
        publishedAt: "2026-12-20T10:00:00.000Z",
        removedAt: null,
        removedByName: null,
        createdAt: "2026-12-20T10:00:00.000Z",
        updatedAt: "2026-12-20T10:00:00.000Z",
      },
    ],
    openCalls: [],
    gaps: [],
    toConfirm: false,
    ...over,
  };
}

function listAnswer(over: Partial<CliCasesResponse["list"]> = {}, drafts: DraftRow[] | null = null): CliCasesResponse {
  return {
    server: fl.server,
    mission: MISSION,
    list: {
      missionId: MISSION.id,
      today: "2027-01-04",
      timeZone: "UTC",
      cases: [
        item({ id: "c1" }),
        item({ id: "c2", room: "Room 2", operation: "Cleft lip repair", patient: { id: "p-c2", firstName: "Bilal", lastName: "Testpatient", initials: "B.T.", mrn: "1043", status: null } }),
        item({ id: "c3", plannedOn: "2027-01-05", cancelledAt: "2026-12-21T10:00:00.000Z", operation: "Cancelled one" }),
      ],
      waiting: [{ id: "p-w", firstName: "Carmen", lastName: "Testpatient", initials: "C.T.", mrn: "1044", specialties: [] }],
      reminder: null,
      warnings: [],
      ...over,
    },
    drafts,
  };
}

function serve(opts: { list?: CliCasesResponse; importAnswer?: (input: ImportInput) => CliImportResponse } = {}) {
  fl.fake.on(`GET ${DX}/lookup`, (req, url) => {
    if (!fl.bearerOk(req)) return json({ error: "Sign in first" }, 401);
    return json({
      missions: url.searchParams.getAll("mission").map((name) => ({ name, matches: name === MISSION.name || name === MISSION.id ? [MISSION] : [] })),
      patients: [],
    });
  });
  fl.fake.on(`GET ${CLI_CASES_PATH}`, (req) => (fl.bearerOk(req) ? json(opts.list ?? listAnswer()) : json({ error: "Sign in first" }, 401)));
  fl.fake.on(`POST ${CLI_CASES_IMPORT_PATH}`, (req, _url, body) => {
    if (!fl.bearerOk(req)) return json({ error: "Sign in first" }, 401);
    const input = JSON.parse(body) as ImportInput;
    return json(opts.importAnswer ? opts.importAnswer(input) : importAnswer(input));
  });
}

/** Row 0 by record number matches, row 1 matches nobody, row 0 clashes. */
function importAnswer(input: ImportInput, via: "draft" | "live" = "draft"): CliImportResponse {
  return {
    dryRun: input.dryRun,
    matched: [{ index: 0, patientId: "p-w", matchedBy: "mrn", initials: "C.T.", plannedOn: input.rows[0]!.plannedOn, operation: input.rows[0]!.operation, surgeonId: null, notes: [] }],
    unmatched: input.rows.length > 1 ? [{ index: 1, reason: "no_match", text: "No patient with record number 9999" }] : [],
    written: input.dryRun ? 0 : 1,
    via,
    clashes: [{ index: 0, kind: "place_taken", text: "Room 1, place 1 on 2027-01-04 is already taken by Inguinal hernia repair" }],
  };
}

beforeEach(async () => {
  tmp = tempConfig();
  work = mkdtempSync(join(tmpdir(), "firstline-cases-"));
  fl = startFirstline({ scopes: ["export", "import"], now: () => NOW });
  expect(await run(["login", fl.server], testIo({ start: NOW, stdin: PAIR_CODE_TYPED, env: { FIRSTLINE_CONFIG: tmp.dir } }).io)).toBe(ExitCode.Ok);
});
afterEach(() => {
  fl.fake.stop();
  tmp.cleanup();
  rmSync(work, { recursive: true, force: true });
});

describe("pieces without a server", () => {
  test("--day, --from and --to become the route's query; wrong days are refused", () => {
    expect(listQuery(null, {})).toBe(`${CLI_CASES_PATH}?missionId=org`);
    expect(listQuery("m1", { day: "2027-01-04" })).toBe(`${CLI_CASES_PATH}?missionId=m1&from=2027-01-04&to=2027-01-04`);
    expect(listQuery("m1", { from: "2027-01-04", to: "2027-01-08" }, true)).toBe(`${CLI_CASES_PATH}?missionId=m1&from=2027-01-04&to=2027-01-08&draft=1`);
    expect(() => listQuery("m1", { day: "4/1/2027" })).toThrow("YYYY-MM-DD");
    expect(() => listQuery("m1", { to: "2027-01-08" })).toThrow("--to goes with --from");
    expect(() => listQuery("m1", { from: "2027-01-08", to: "2027-01-04" })).toThrow("before");
  });

  test("a case on one line: initials by default, the people by role, what is still open", () => {
    const line = caseText(
      { caseId: "c", day: "2027-01-04", room: "Room 1", position: 2, minutes: 90, standby: false, patientId: "p", initials: "A.T.", firstName: "Amal", lastName: "Testpatient", mrn: "1042", operation: "Hernia repair", status: "planned", confirmed: false, toConfirm: true, surgeons: ["Test Clinician 1"], assistants: [], anesthesia: ["Test Anesthetist"], nurses: [] },
      false,
    );
    expect(line).toContain("A.T.");
    expect(line).not.toContain("Amal");
    expect(line).toContain("Surgeon: Test Clinician 1 · Anesthesia: Test Anesthetist");
    expect(line).toContain("to confirm");
  });
});

describe("cases list", () => {
  test("asks for the mission by name, prints the days with initials and record numbers", async () => {
    serve();
    const code = await run(["cases", "list", "--mission", MISSION.name, "--from", "2027-01-04", "--to", "2027-01-05"], newIo().io);
    expect(code).toBe(ExitCode.Ok);
    expect(calls("GET", CLI_CASES_PATH)[0]!.search).toBe(`?missionId=${MISSION.id}&from=2027-01-04&to=2027-01-05`);
    const out = t.stdout();
    expect(out).toContain("Made-up Mission · 2027-01-04 to 2027-01-05");
    expect(out).toContain("Mon 4 Jan");
    expect(out).toContain("1042  A.T.  Inguinal hernia repair");
    expect(out).toContain("B.T.  Cleft lip repair");
    expect(out).not.toContain("Amal");
    // Cancelled cases are left out, like the day list.
    expect(out).not.toContain("Cancelled one");
    expect(out).toContain("No cases published.");
    expect(out).toContain("1 cleared patient is waiting for a case.");
  });

  test("an unknown mission is exit 4, and nothing else is asked", async () => {
    serve();
    expect(await run(["cases", "list", "--mission", "Nowhere"], newIo().io)).toBe(ExitCode.NotFound);
    expect(calls("GET", CLI_CASES_PATH)).toHaveLength(0);
  });

  test("--mission org asks for the organization's list", async () => {
    serve();
    expect(await run(["cases", "list", "--mission", "org", "--json"], newIo().io)).toBe(ExitCode.Ok);
    expect(calls("GET", CLI_CASES_PATH)[0]!.search).toBe("?missionId=org");
    expect(calls("GET", `${DX}/lookup`)).toHaveLength(0);
    const data = result().data as { cases: Array<Record<string, unknown>>; days: string[] };
    // The server's default: today and tomorrow.
    expect(data.days).toEqual(["2027-01-04", "2027-01-05"]);
    expect(data.cases[0]).not.toHaveProperty("firstName");
  });

  test("--names on a terminal needs --force; without a terminal it prints them", async () => {
    serve();
    expect(await run(["cases", "list", "--mission", MISSION.name, "--names"], newIo({ stdoutTTY: true }).io)).toBe(ExitCode.Usage);
    expect(t.stderr()).toContain("aren't printed to a terminal");
    expect(calls("GET", CLI_CASES_PATH)).toHaveLength(0);
    expect(await run(["cases", "list", "--mission", MISSION.name, "--names"], newIo().io)).toBe(ExitCode.Ok);
    expect(t.stdout()).toContain("Amal Testpatient");
  });

  test("--draft shows each day's draft as it will look after Publish", async () => {
    const draft: DraftRow = {
      id: "d1",
      missionId: MISSION.id,
      day: "2027-01-04",
      data: {
        version: 1,
        baseAt: "2027-01-03T10:00:00.000Z",
        cases: {
          n1: {
            new: { patientId: "p-w", operation: "Clubfoot release", stamp: { by: "u-0", byName: "Test Admin 1", at: "2027-01-03T11:00:00.000Z" } },
            fields: { plannedOn: "2027-01-04", room: "Room 1", listPosition: 2 },
            stamps: {},
          },
        },
        assignments: {},
      },
      editedById: "u-0",
      editedByName: "Test Admin 1",
      editedAt: "2027-01-03T11:00:00.000Z",
      editedOn: "web",
    };
    serve({ list: listAnswer({}, [draft]) });
    expect(await run(["cases", "list", "--mission", MISSION.name, "--day", "2027-01-04", "--draft"], newIo().io)).toBe(ExitCode.Ok);
    expect(calls("GET", CLI_CASES_PATH)[0]!.search).toContain("draft=1");
    const out = t.stdout();
    expect(out).toContain("Draft: 1 change not published, saved by Test Admin 1");
    expect(out).toMatch(/\* Room 1 +2 .*C\.T\.  Clubfoot release/);
  });

  test("a server without the routes says so (exit 6)", async () => {
    fl.fake.on(`GET ${DX}/lookup`, () => json({ missions: [{ name: MISSION.name, matches: [MISSION] }], patients: [] }));
    fl.fake.on(`GET ${CLI_CASES_PATH}`, () => new Response("<html>not here</html>", { status: 404 }));
    expect(await run(["cases", "list", "--mission", MISSION.name], newIo().io)).toBe(ExitCode.NotSetUp);
    expect(t.stderr()).toContain(CASES_NOT_ON_SERVER);
  });
});

describe("cases export", () => {
  test("writes a CSV owner-only, initials by default, and won't replace a file without --force", async () => {
    serve();
    const code = await run(["cases", "export", "--mission", MISSION.name, "--day", "2027-01-04", "--out", "list.csv"], newIo().io);
    expect(code).toBe(ExitCode.Ok);
    const path = join(work, "list.csv");
    const csv = readFileSync(path, "utf8");
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(csv.split("\r\n")[0]).toBe("plannedOn,room,listPosition,plannedMinutes,standby,mrn,initials,operation,status,confirmed,surgeons,assistants,anesthesiaTeam,nurses");
    expect(csv).toContain("2027-01-04,Room 1,1,60,no,1042,A.T.,Inguinal hernia repair,planned,no,Test Clinician 1,,,");
    expect(csv).not.toContain("Amal");
    // The import reads it back: day, room, order, minutes, record number, operation.
    const back = parseImportCsv(csv);
    expect(back.problems).toEqual([]);
    expect(back.rows[0]).toMatchObject({ mrn: "1042", plannedOn: "2027-01-04", room: "Room 1", listPosition: 1, plannedMinutes: 60, operation: "Inguinal hernia repair" });
    expect(await run(["cases", "export", "--mission", MISSION.name, "--out", "list.csv"], newIo().io)).toBe(ExitCode.Usage);
    expect(t.stderr()).toContain("already exists");
  });

  test("--out - refuses a terminal without --force, and writes to a pipe", async () => {
    serve();
    expect(await run(["cases", "export", "--mission", MISSION.name, "--out", "-"], newIo({ stdoutTTY: true }).io)).toBe(ExitCode.Usage);
    expect(calls("GET", CLI_CASES_PATH)).toHaveLength(0);
    expect(await run(["cases", "export", "--mission", MISSION.name, "--out", "-", "--names"], newIo().io)).toBe(ExitCode.Ok);
    const csv = Buffer.concat(stdoutBytes).toString("utf8");
    expect(csv).toContain("firstName,lastName");
    expect(csv).toContain("Amal,Testpatient");
    expect(t.stderr()).toContain("with full names");
  });
});

describe("cases import", () => {
  const sheet = (name: string, body: string) => {
    writeFileSync(join(work, name), body);
    return name;
  };

  test("--template writes the columns, with no key and no request", async () => {
    expect(await run(["cases", "import", "--template"], newIo().io)).toBe(ExitCode.Ok);
    expect(t.stdout()).toBe(`${IMPORT_TEMPLATE_HEADER}\r\n`);
    expect(await run(["cases", "import", "--template", "--out", "plan.csv"], newIo().io)).toBe(ExitCode.Ok);
    expect(readFileSync(join(work, "plan.csv"), "utf8")).toBe(`${IMPORT_TEMPLATE_HEADER}\r\n`);
    expect(fl.fake.calls.filter((c) => c.path.startsWith("/api/cli/cases"))).toHaveLength(0);
  });

  test("a dry run by default: matched, not matched, clashes; nothing written; exit 7 with unmatched rows", async () => {
    serve();
    const file = sheet("plan.csv", "MRN,Date,Operation,Room,Order\n1044,04/01/2027,Clubfoot release,Room 1,1\n9999,2027-01-05,Made-up row,,\n");
    const code = await run(["cases", "import", "--mission", MISSION.name, file], newIo().io);
    expect(code).toBe(ExitCode.DoneWithProblems);
    const sent = calls("POST", CLI_CASES_IMPORT_PATH);
    expect(sent).toHaveLength(1);
    const input = JSON.parse(sent[0]!.body) as ImportInput;
    expect(input.dryRun).toBe(true);
    expect(input.missionId).toBe(MISSION.id);
    // Day first, as paper lists write it.
    expect(input.rows[0]).toMatchObject({ mrn: "1044", plannedOn: "2027-01-04", operation: "Clubfoot release", room: "Room 1", listPosition: 1 });
    const out = t.stdout();
    expect(out).toContain('Dry run for "Made-up Mission": 2 rows, 1 matched, 1 not matched, 1 clash.');
    expect(out).toContain("row 1 (line 2)  C.T.  2027-01-04  Clubfoot release  (by record number)");
    expect(out).toContain("row 2 (line 3)  no patient matches: No patient with record number 9999");
    expect(out).toContain("Room 1, place 1 on 2027-01-04 is already taken");
    expect(out).toContain("Add --apply to write the 1 matched rows into each day's draft");
  });

  test("--apply sends the dry run, then the rows; says where they went", async () => {
    serve();
    const file = sheet("plan.csv", "mrn,plannedOn,operation\n1044,2027-01-04,Clubfoot release\n");
    expect(await run(["cases", "import", "--mission", MISSION.name, file, "--apply"], newIo().io)).toBe(ExitCode.Ok);
    const sent = calls("POST", CLI_CASES_IMPORT_PATH).map((c) => (JSON.parse(c.body) as ImportInput).dryRun);
    expect(sent).toEqual([true, false]);
    expect(t.stdout()).toContain("Wrote 1 rows into the drafts of 1 day. Publish them in the app");
  });

  test("--apply on a list that plans live says so", async () => {
    serve({ importAnswer: (input) => importAnswer(input, "live") });
    const file = sheet("plan.csv", "mrn,plannedOn,operation\n1044,2027-01-04,Clubfoot release\n");
    expect(await run(["cases", "import", "--mission", "org", file], newIo().io)).toBe(ExitCode.Ok);
    expect(t.stdout()).toContain("onto the list at once");
    expect(await run(["cases", "import", "--mission", "org", file, "--apply"], newIo().io)).toBe(ExitCode.Ok);
    expect(t.stdout()).toContain("Planned 1 cases on the list.");
  });

  test("a file that can't be read as the import is refused before any request", async () => {
    serve();
    for (const [name, body] of [
      ["no-day.csv", "mrn,operation\n1044,Hernia\n"],
      ["bad-order.csv", "mrn,plannedOn,operation,order\n1044,2027-01-04,Hernia,first\n"],
      ["empty.csv", ""],
    ] as const) {
      expect(await run(["cases", "import", "--mission", MISSION.name, sheet(name, body)], newIo().io)).toBe(ExitCode.Usage);
      expect(t.stderr()).toContain("nothing was sent");
    }
    expect(await run(["cases", "import", "--mission", MISSION.name, "missing.csv"], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["cases", "import", "--mission", MISSION.name], newIo().io)).toBe(ExitCode.Usage);
    expect(calls("POST", CLI_CASES_IMPORT_PATH)).toHaveLength(0);
    expect(existsSync(join(work, "missing.csv"))).toBe(false);
  });

  test("columns it doesn't read are named on stderr", async () => {
    serve();
    const file = sheet("plan.csv", "mrn,plannedOn,operation,Ward\n1044,2027-01-04,Clubfoot release,B\n");
    await run(["cases", "import", "--mission", MISSION.name, file], newIo().io);
    expect(t.stderr()).toContain("Columns not read: Ward");
  });
});

describe("cases publish", () => {
  const stamp = { by: "u-0", byName: "Test Admin 1", at: "2027-01-03T11:00:00.000Z" };
  /** A new case with a surgeon, a case moved to another room, and the admin put on a case. */
  const draft: DraftRow = {
    id: "d1",
    missionId: MISSION.id,
    day: "2027-01-04",
    data: {
      version: 1,
      baseAt: "2027-01-03T10:00:00.000Z",
      cases: {
        n1: { new: { patientId: "p-w", operation: "Clubfoot release", stamp }, fields: { plannedOn: "2027-01-04", room: "Room 2", listPosition: 1 }, stamps: {} },
        c2: { fields: { room: "Room 1", listPosition: 2 }, stamps: { room: stamp, listPosition: stamp } },
      },
      assignments: {
        "a-n1": { op: "add", caseId: "n1", userId: "u-2", name: "Test Clinician 2", role: "surgeon", stamp },
        "a-me": { op: "add", caseId: "c1", userId: "u-0", name: "Test Admin 1", role: "assistant", stamp },
      },
    },
    editedById: "u-0",
    editedByName: "Test Admin 1",
    editedAt: "2027-01-03T11:00:00.000Z",
    editedOn: "web",
  };
  /** Room 2's published team on that day: anesthesia, which the new case takes. */
  const team = {
    missionId: MISSION.id,
    day: "2027-01-04",
    room: "Room 2",
    surgeon: null,
    anesthesia: { userId: "u-3", localStaffId: null, name: "Test Clinician 3" },
    assistant: null,
    publishedAt: "2027-01-02T10:00:00.000Z",
    publishedByName: "Test Admin 1",
  };
  const published = (input: PublishInput): PublishResponse => ({
    publications: input.days.map((day) => ({
      id: `pub-${day}`,
      missionId: MISSION.id,
      day,
      publishedById: "u-0",
      publishedByName: "Test Admin 1",
      publishedAt: NOW.toISOString(),
      summary: { newCases: 1, moved: 1, cancelled: 0, putOn: 3, takenOff: 0, told: ["Test Clinician 1", "Test Clinician 2", "Test Clinician 3"] },
      sentToChat: false,
    })),
    told: 3,
    changes: 5,
    chat: null,
  });

  function servePublish(opts: { drafts?: DraftRow[]; draftDays?: string[]; planning?: "live" | "draft"; answer?: (input: PublishInput, n: number) => Response } = {}) {
    serve();
    fl.fake.on(`GET ${CLI_CASES_PATH}`, (req, url) => {
      if (!fl.bearerOk(req)) return json({ error: "Sign in first" }, 401);
      const a = listAnswer({}, url.searchParams.get("draft") === "1" ? (opts.drafts ?? [draft]) : null);
      return json({ ...a, draftDays: opts.draftDays ?? ["2027-01-04"], roomTeams: [team], you: { userId: "u-0", name: "Test Admin 1" }, planning: opts.planning ?? "draft" });
    });
    let n = 0;
    fl.fake.on(`POST ${CLI_CASES_PUBLISH_PATH}`, (req, _url, body) => {
      if (!fl.bearerOk(req)) return json({ error: "Sign in first" }, 401);
      const input = JSON.parse(body) as PublishInput;
      n += 1;
      return opts.answer ? opts.answer(input, n) : json(published(input));
    });
  }

  test("the preview: the day after Publish and who will be told, never the admin; --dry-run publishes nothing", async () => {
    servePublish();
    const code = await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04", "--dry-run"], newIo().io);
    expect(code).toBe(ExitCode.Ok);
    expect(calls("GET", CLI_CASES_PATH)[0]!.search).toBe(`?missionId=${MISSION.id}&from=2027-01-04&to=2027-01-04&draft=1`);
    const out = t.stdout();
    expect(out).toContain(`Publish "${MISSION.name}": 1 day, 5 changes.`);
    expect(out).toMatch(/\* Room 2 +1 .*C\.T\.  Clubfoot release/);
    expect(out).toContain("Who will be told (3 people;");
    expect(out).toContain("Test Clinician 1: Cleft lip repair (B.T.) moved to Mon 4 Jan, Room 1");
    expect(out).toContain("Test Clinician 2: put on Clubfoot release (C.T.), Mon 4 Jan, Room 2");
    expect(out).toContain("Test Clinician 3: put on the Room 2 team for Mon 4 Jan: 1 case");
    expect(out).not.toContain("Test Admin 1: ");
    expect(out).toContain("You (Test Admin 1) won't be told");
    expect(out).toContain(PUBLISH_WARNING);
    expect(out).toContain("Nothing was published (--dry-run).");
    expect(calls("POST", CLI_CASES_PUBLISH_PATH)).toHaveLength(0);
  });

  test("without a terminal it needs --yes (exit 2); on a terminal no publishes nothing (exit 1)", async () => {
    servePublish();
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04"], newIo().io)).toBe(ExitCode.Usage);
    expect(t.stderr()).toContain("add --yes");
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04"], newIo({ tty: true, answers: ["n"] }).io)).toBe(ExitCode.Failed);
    expect(t.stderr()).toContain("and tell 3 people? [y/N]");
    expect(t.stderr()).toContain("Nothing was published.");
    expect(calls("POST", CLI_CASES_PUBLISH_PATH)).toHaveLength(0);
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04"], newIo({ tty: true, answers: ["y"] }).io)).toBe(ExitCode.Ok);
    expect(calls("POST", CLI_CASES_PUBLISH_PATH)).toHaveLength(1);
  });

  test("--yes publishes the days and prints how many were told, from the server's answer", async () => {
    servePublish();
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04", "--yes", "--chat"], newIo().io)).toBe(ExitCode.Ok);
    const [post] = calls("POST", CLI_CASES_PUBLISH_PATH);
    expect(JSON.parse(post!.body)).toEqual({ missionId: MISSION.id, days: ["2027-01-04"], sendToChat: true });
    const out = t.stdout();
    expect(out).toContain("Published 1 day (5 changes). Told 3 people.");
    expect(out).toContain("Mon 4 Jan: 1 new, 1 moved, 0 cancelled, 3 put on, 0 taken off. Told: Test Clinician 1, Test Clinician 2, Test Clinician 3.");
    expect(out).not.toContain("The preview counted");
  });

  test("--json: the preview without patient names, and the server's answer", async () => {
    servePublish();
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04", "--yes", "--json"], newIo().io)).toBe(ExitCode.Ok);
    const r = result();
    const data = r.data as { preview: { told: Array<{ name: string }>; days: Array<{ lines: Array<Record<string, unknown>> }> }; published: PublishResponse };
    expect(data.published.told).toBe(3);
    expect(data.preview.told.map((p) => p.name)).toEqual(["Test Clinician 1", "Test Clinician 2", "Test Clinician 3"]);
    expect(data.preview.days[0]!.lines[0]).not.toHaveProperty("firstName");
  });

  test("--all asks for the days with drafts first, then reads those days", async () => {
    servePublish({ draftDays: ["2027-01-04"] });
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--all", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    const gets = calls("GET", CLI_CASES_PATH);
    expect(gets[0]!.search).toBe(`?missionId=${MISSION.id}&draft=1`);
    expect(gets[1]!.search).toBe(`?missionId=${MISSION.id}&from=2027-01-04&to=2027-01-04&draft=1`);
    expect(JSON.parse(calls("POST", CLI_CASES_PUBLISH_PATH)[0]!.body).days).toEqual(["2027-01-04"]);
  });

  test("nothing to publish is said, exit 0, no publish", async () => {
    servePublish({ drafts: [], draftDays: [] });
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--all", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(t.stdout()).toContain("Nothing to publish");
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-06", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(t.stdout()).toContain("Nothing to publish: 2027-01-06");
    expect(calls("POST", CLI_CASES_PUBLISH_PATH)).toHaveLength(0);
  });

  test("a list that plans live has nothing to publish, and says why (exit 0)", async () => {
    servePublish({ planning: "live", drafts: [], draftDays: [] });
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(t.stdout()).toContain("plans live (Pick your own, no planner)");
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--all", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(calls("POST", CLI_CASES_PUBLISH_PATH)).toHaveLength(0);
  });

  test("a conflict stops with exit 5 and the list; --override publishes anyway", async () => {
    const conflict = { day: "2027-01-04", caseId: "c2", changedAt: "2027-01-03T12:00:00.000Z", changedByName: "Test Clinician 1", what: "Cleft lip repair changed after this draft was started", overridable: true };
    const answer = (input: PublishInput) =>
      input.override?.length ? json(published(input)) : json({ error: "Changes were published meanwhile.", code: "publish_conflict", conflicts: [conflict] }, 409);
    servePublish({ answer });
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04", "--yes"], newIo().io)).toBe(ExitCode.WrongState);
    expect(t.stderr()).toContain("Cleft lip repair changed after this draft was started (by Test Clinician 1)");
    expect(t.stderr()).toContain("add --override");
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "2027-01-04", "--yes", "--override"], newIo().io)).toBe(ExitCode.Ok);
    const posts = calls("POST", CLI_CASES_PUBLISH_PATH);
    expect(JSON.parse(posts[posts.length - 1]!.body).override).toEqual(["c2"]);
    expect(t.stdout()).toContain("Told 3 people.");
  });

  test("--day or --all is needed, and a day is written YYYY-MM-DD", async () => {
    servePublish();
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--yes"], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["cases", "publish", "--mission", MISSION.name, "--day", "4 Jan", "--yes"], newIo().io)).toBe(ExitCode.Usage);
    expect(calls("POST", CLI_CASES_PUBLISH_PATH)).toHaveLength(0);
  });

  test("day windows keep each request within 62 days", () => {
    expect(dayWindows(["2027-03-10", "2027-01-01", "2027-01-05"])).toEqual([
      { from: "2027-01-01", to: "2027-01-05" },
      { from: "2027-03-10", to: "2027-03-10" },
    ]);
  });
});
