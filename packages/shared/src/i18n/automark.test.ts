// The build-time marker (packages/shared/i18n-tools/automark.cjs): what it marks, what it
// must never mark, what it leaves for a hand mark, and that English comes out unchanged.
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import React, { type ReactNode } from "react";
import ts from "typescript";
import { offeredLanguages, pluralMessage, setActiveI18n, setLanguage, stripIsolates } from "./index";
import { __t, __tx } from "./auto";
import { T } from "./react";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const marker = require("../../i18n-tools/automark.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const setting = require("../../i18n-tools/setting.cjs");

interface Marked {
  code: string;
  changed: boolean;
  error?: boolean;
  messages: { message: string; kind: string; line: number }[];
  leftovers: { why: string; text: string; line: number }[];
  handMarks: { kind: string; message: string; context?: string; line: number }[];
}
const mark = (source: string, file = "/repo/apps/web/components/Screen.tsx"): Marked => marker.transform(source, file);
const IMPORT_T = `import { __t } from "@firstline/shared/i18n/auto"; `;
const inComponent = (jsx: string) => `export function Screen(p: any) {\n  return ${jsx};\n}\n`;
/** The marked JSX of a small component (what stands between `return ` and `;`). */
const body = (jsx: string) => mark(inComponent(jsx)).code.split("\n").slice(1, -2).join("\n").replace(/^ {2}return /, "").replace(/;$/, "");
const parses = (code: string) =>
  (ts.createSourceFile("x.tsx", code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX) as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics.length === 0;

describe("what the marker marks", () => {
  test("text, mixed, attr, expr, template, call: each kind", () => {
    expect(body(`<p>Save</p>`)).toBe(`<p>{__t("Save")}</p>`);
    expect(body(`<p>Hello {name}, welcome</p>`)).toBe(`<p>{__tx("Hello {name}, welcome", { name })}</p>`);
    expect(body(`<p>Total: {order.total} of {limit.total}</p>`)).toBe(`<p>{__tx("Total: {total} of {total2}", { total: order.total, total2: limit.total })}</p>`);
    expect(body(`<input placeholder="Search patients" />`)).toBe(`<input placeholder={__t("Search patients")} />`);
    expect(body(`<b>{busy ? "Saving…" : "Save"}</b>`)).toBe(`<b>{busy ? __t("Saving…") : __t("Save")}</b>`);
    expect(body(`<b>{error && "Could not save"}</b>`)).toBe(`<b>{error && __t("Could not save")}</b>`);
    expect(body(`<b>{label || "Untitled"}</b>`)).toBe(`<b>{label || __t("Untitled")}</b>`);
    expect(body("<a title={`Delete ${user.name}`} />")).toBe(`<a title={__t("Delete {name}", { name: user.name })} />`);
    const calls = mark(
      `function save() {\n  toast("Saved");\n  Alert.alert("Remove?", "This cannot be undone.", [{ text: "Cancel" }, { text: "Remove", style: "destructive" }]);\n  setToast({ title: "Invalid Code", description: err.message || "Try again", variant: "destructive" });\n  setUploadError(\`Could not upload \${file.name}\`);\n  form.setError("email", { message: "Enter an email address" });\n}\n`,
    );
    expect(calls.code.split("\n").slice(1, 6)).toEqual([
      `  toast(__t("Saved"));`,
      `  Alert.alert(__t("Remove?"), __t("This cannot be undone."), [{ text: __t("Cancel") }, { text: __t("Remove"), style: "destructive" }]);`,
      `  setToast({ title: __t("Invalid Code"), description: err.message || __t("Try again"), variant: "destructive" });`,
      `  setUploadError(__t("Could not upload {name}", { name: file.name }));`,
      `  form.setError("email", { message: __t("Enter an email address") });`,
    ]);
    expect(calls.messages.map((m) => m.kind)).toEqual(Array(9).fill("call"));
  });

  test("the import goes after 'use client', on the line of the first statement, and names what is used", () => {
    const out = mark(`"use client";\n// a comment\nimport React from "react";\nexport const A = () => <p>Hello {name}</p>;\nexport const B = () => <p>Save</p>;\n`);
    expect(out.code.split("\n").slice(0, 3)).toEqual([`"use client";`, `// a comment`, `import { __t, __tx } from "@firstline/shared/i18n/auto"; import React from "react";`]);
    const only = mark(`// @ts-nocheck\nexport const B = () => <p>Save</p>;\n`);
    expect(only.code).toBe(`// @ts-nocheck\n${IMPORT_T}export const B = () => <p>{__t("Save")}</p>;\n`);
  });

  test("whitespace and entities are read the way the compiler reads them", () => {
    expect(body(`<p>\n      Save\n      changes\n    </p>`)).toBe(`<p>{__t("Save changes")}\n\n\n</p>`);
    expect(body(`<p> Save </p>`)).toBe(`<p>{" "}{__t("Save")}{" "}</p>`);
    expect(body(`<p>Don&apos;t show this again</p>`)).toBe(`<p>{__t("Don't show this again")}</p>`);
    expect(body(`<p>Terms &amp; conditions &rarr;</p>`)).toBe(`<p>{__t("Terms & conditions →")}</p>`);
    expect(body(`<p>Save{" "}{name}</p>`)).toBe(`<p>{__tx("Save {name}", { name })}</p>`);
    expect(body(`<a title="Don&apos;t" />`)).toBe(`<a title={__t("Don't")} />`);
    expect(body(`<p>{/* note */}Save</p>`)).toBe(`<p>{__t("Save")}</p>`);
    expect(body(`<p>&nbsp;</p>`)).toBe(`<p>&nbsp;</p>`);
  });

  test("line numbers stay as they were, and the output parses", () => {
    const source = `"use client";\nexport function Screen({ user }: { user: { name: string } }) {\n  return (\n    <div className="p-4">\n      <h1>\n        Welcome back,\n        {user.name}\n      </h1>\n      <p title={\`Signed in as\n        \${user.name}\`}>Line nine</p>\n      <button onClick={() => alert("Line eleven")}>Save</button>\n    </div>\n  );\n}\n`;
    const out = mark(source);
    expect(out.code.split("\n").length).toBe(source.split("\n").length);
    expect(out.code.split("\n")[10]).toContain(`alert(__t("Line eleven"))`);
    expect(parses(out.code)).toBe(true);
    expect(out.messages.map((m) => [m.message, m.line])).toEqual([
      ["Welcome back,{name}", 6], // no space: React drops the line break after the comma too
      ["Signed in as\n        {name}", 9],
      ["Line nine", 10],
      ["Line eleven", 11],
      ["Save", 11],
    ]);
  });
});

describe("what the marker must never mark", () => {
  // A screen with a stored value in every place a stored value can sit. Only the texts a
  // person reads may come back as messages. A translation of anything else would be sent,
  // stored or compared in Arabic.
  const STORED = `"use client";
import { useState } from "react";
const STATUSES = ["Active", "Post-Op / Discharged"];
const LABELS = { Active: "Active", title: "Patient status" };
export function StatusScreen({ patient, navigation }: any) {
  const [status, setStatus] = useState("Active");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("Dear patient, your visit is tomorrow");
  if (status === "Active" && patient.priority !== "Urgent") console.log("Still active");
  switch (patient.type) { case "Trauma case": break; }
  async function save() {
    setStatus("Post-Op / Discharged");
    setValue("status", "Active patient");
    setMessage("Dear patient, your visit is today");
    if (error === "Not allowed here") return;
    setError("Not allowed here");
    setError("Could not save the status");
    await fetch("/api/patient/1", { method: "PATCH", body: JSON.stringify({ status: "Active", note: "Changed by staff" }) });
    track("Status changed", { from: "Active" });
    logAudit({ action: "Status change", detail: \`Set to \${status}\` });
    navigation.navigate("Patient Chart", { tab: "Info tab" });
    localStorage.setItem("last status", "Active");
    const reply = prompt("New status:", "Active");
    throw new Error("Save failed badly");
  }
  return (
    <div className="flex items-center status card" data-testid="status screen" id="status panel" key="Status key">
      <h1>Patient status</h1>
      <select name="Status field" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="Active">Active</option>
        <option value="Post-Op / Discharged">Post-Op / Discharged</option>
      </select>
      <Link href="/patient list" type="Primary button" variant="Outline style">Back</Link>
      <Badge variant={status === "Active" ? "Green badge" : "Grey badge"}>{status === "Active" ? "Active" : "Not active"}</Badge>
      <code>Active</code>
      <span translate="no">Amoxicillin 500 mg</span>
      <Clinical>1.5 mg/kg</Clinical>
      <Text testID="Status text" style={{ fontFamily: "Inter Bold" }}>{status}</Text>
      <p>{error}</p>
    </div>
  );
}
`;

  test("stored values, keys, class names, test ids, routes, logs and sent text stay unmarked", () => {
    const out = mark(STORED);
    expect(out.messages.map((m) => `${m.kind}: ${m.message}`).sort()).toEqual(
      ["call: Could not save the status", "expr: Active", "expr: Not active", "text: Active", "text: Back", "text: Patient status", "text: Post-Op / Discharged"].sort(),
    );
    expect(out.leftovers).toEqual([{ why: "the code compares this text", text: "Not allowed here", line: 16 }]);
    // Every stored value is still in the output exactly as it was written.
    const kept = [
      `useState("Active")`, `status === "Active" && patient.priority !== "Urgent"`, `case "Trauma case"`, `setStatus("Post-Op / Discharged")`,
      `setValue("status", "Active patient")`, `setMessage("Dear patient, your visit is today")`, `error === "Not allowed here"`, `setError("Not allowed here")`,
      `{ status: "Active", note: "Changed by staff" }`, `track("Status changed", { from: "Active" })`, `action: "Status change"`, `navigate("Patient Chart", { tab: "Info tab" })`,
      `setItem("last status", "Active")`, `prompt("New status:", "Active")`, `new Error("Save failed badly")`, `className="flex items-center status card"`,
      `data-testid="status screen"`, `id="status panel"`, `key="Status key"`, `name="Status field"`, `<option value="Active">`, `<option value="Post-Op / Discharged">`,
      `href="/patient list"`, `type="Primary button"`, `variant="Outline style"`, `"Green badge" : "Grey badge"`, `<code>Active</code>`, `Amoxicillin 500 mg`,
      `<Clinical>1.5 mg/kg</Clinical>`, `testID="Status text"`, `fontFamily: "Inter Bold"`, `console.log("Still active")`, `const STATUSES = ["Active", "Post-Op / Discharged"]`,
      `{ Active: "Active", title: "Patient status" }`,
    ];
    for (const text of kept) expect(out.code.includes(text) ? "" : text).toBe("");
    expect(parses(out.code)).toBe(true);
  });

  test("a text the code compares is not marked where it is handed on: a component's prop, a setter", () => {
    // user-profile/ProfileField.tsx has `label === "Account Type"`; its caller is another file.
    const compared = new Set(["Account Type", "Active"]);
    const got = (jsx: string) => {
      const out = marker.transform(inComponent(jsx), "/repo/apps/web/components/Screen.tsx", { compared });
      return [out.messages.map((m: { message: string }) => m.message), out.leftovers.map((l: { why: string; text: string }) => `${l.why}: ${l.text}`)];
    };
    expect(got(`<ProfileField label="Account Type" />`)).toEqual([[], ["the code compares this text: Account Type"]]);
    expect(got(`<ProfileField label={p.admin ? "Account Type" : "Role"} />`)).toEqual([["Role"], ["the code compares this text: Account Type"]]);
    expect(got(`<Tabs.Trigger title={\`Active\`} />`)).toEqual([[], ["the code compares this text: Active"]]);
    expect(got(`<a onClick={() => setFormError("Account Type")} />`)).toEqual([[], ["the code compares this text: Account Type"]]);
    // Drawn straight away, with no code in between: still marked.
    expect(got(`<input placeholder="Account Type" />`)).toEqual([["Account Type"], []]);
    expect(got(`<p>Account Type</p>`)).toEqual([["Account Type"], []]);
    expect(got(`<b>{p.on ? "Active" : "Closed"}</b>`)).toEqual([["Active", "Closed"], []]);
    expect(got(`<a onClick={() => toast("Active")} />`)).toEqual([["Active"], []]);
    // Other text on the same component is marked as before.
    expect(got(`<ProfileField label="First Name" />`)).toEqual([["First Name"], []]);
  });

  test("attributes: the read list, look-alikes reported, example addresses left alone", () => {
    const got = (jsx: string) => {
      const out = mark(inComponent(jsx));
      return [out.messages.map((m) => m.message), out.leftovers.map((l) => `${l.why}: ${l.text}`)];
    };
    expect(got(`<TextFormField fieldLabel="New Password" tooltipText="At least 8 characters" />`)).toEqual([["New Password", "At least 8 characters"], []]);
    expect(got(`<ListEntriesInput addLabel="Add another allergy" removeLabel="Remove" />`)).toEqual([["Add another allergy", "Remove"], []]);
    // Named like a read attribute, but not on the list: said, never marked.
    expect(got(`<Share shareMessage="See this patient" searchText="knee pain" />`)).toEqual([[], ["attribute not on the read list: See this patient", "attribute not on the read list: knee pain"]]);
    expect(got(`<Field error={p.bad ? "Name is required." : undefined} />`)).toEqual([[], ["attribute not on the read list: Name is required."]]);
    // Attributes that carry data or looks: silent.
    expect(got(`<Row value="Not Selected" status="Pre-Op / Not Cleared" store="App Store" className="flex gap-2" />`)).toEqual([[], []]);
    // An example address is the same in every language; other placeholders are marked.
    expect(got(`<input placeholder="name@example.com" title="https://hospital-website.com" alt="e.g. Amman" />`)).toEqual([["e.g. Amman"], []]);
  });

  test("the compared texts are read from the app the file belongs to", () => {
    expect([...marker.comparedIn(`if (label === "Account Type" || 'Draft' !== s) {} switch (s) { case "Post-Op / Discharged": } r.startsWith("Not sent: "); const a = "Plain"; f(x == \`Tick\`)`)].sort()).toEqual(
      ["Account Type", "Draft", "Not sent: ", "Post-Op / Discharged", "Tick"],
    );
    const dir = mkdtempSync(join(tmpdir(), "automark-"));
    try {
      mkdirSync(join(dir, "app/components"), { recursive: true });
      mkdirSync(join(dir, "app/node_modules/lib"), { recursive: true });
      writeFileSync(join(dir, "app/package.json"), "{}");
      writeFileSync(join(dir, "app/components/Field.tsx"), `export function Field({ label }) { return <b title={label === "Account Type" ? "x" : ""}>{label}</b>; }`);
      writeFileSync(join(dir, "app/components/Field.test.tsx"), `expect(a === "Only In A Test").toBe(true);`);
      writeFileSync(join(dir, "app/node_modules/lib/index.js"), `if (a === "Only In A Library") {}`);
      const screen = join(dir, "app/components/Screen.tsx");
      const source = inComponent(`<div><Field label="Account Type" /><Field label="Only In A Test" /><Field label="Only In A Library" /></div>`);
      expect(marker.appRootOf(screen)).toBe(join(dir, "app"));
      const out = marker.transform(source, screen);
      expect(out.messages.map((m: { message: string }) => m.message)).toEqual(["Only In A Test", "Only In A Library"]);
      expect(out.leftovers).toEqual([{ why: "the code compares this text", text: "Account Type", line: 2 }]);
      // Switched off by the caller: marked (the tool can show the difference).
      expect(marker.transform(source, screen, { compared: false }).messages.length).toBe(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("nothing at module scope, nothing in a file switched off, nothing in a file that does not parse", () => {
    const top = mark(`const TITLE = <h1>Welcome</h1>;\nconst hint = <input placeholder="Search" />;\nalert("Loaded");\n`);
    expect([top.changed, top.code.includes("__t"), top.leftovers.map((l) => l.why)]).toEqual([false, false, ["module scope", "module scope"]]);
    const off = mark(`// i18n-auto: off\nexport const A = () => <p>Save</p>;\n`);
    expect([off.changed, off.messages.length]).toEqual([false, 0]);
    const broken = mark(`export const A = () => <p>Save</p\n`);
    expect([broken.changed, broken.error, broken.leftovers[0].why]).toEqual([false, true, "parse error"]);
  });

  test("words that are not prose are left alone where the place is not known to be drawn", () => {
    const out = mark(`function f() {\n  setError("required");\n  setError("NOT_FOUND");\n  setError("notFound");\n  setError("auth.failed");\n  setError("/login");\n  toast("ok");\n  toast("https://example.org/a b");\n  setError("flex items-center");\n}\n`);
    expect(out.messages).toEqual([]);
    for (const text of ["Search patients", "Save", "No patients yet.", "Übernehmen", "حفظ"]) expect(marker.looksProse(text)).toBe(true);
    for (const text of ["active", "ACTIVE_CASE", "patientId", "a.b.c", "#ff00aa", "rgba(0,0,0,1)", "./x", "12", "", "x", "text-sm"]) expect(`${text}:${marker.looksProse(text)}`).toBe(`${text}:false`);
  });

  test("path rules: api routes, tests, the shared package and node_modules are never handed over", () => {
    const rows: [string, boolean][] = [
      ["/repo/apps/web/components/a/B.tsx", true],
      ["/repo/apps/web/lib/x.ts", true],
      ["/repo/apps/mobile/src/screens/Home.tsx", true],
      ["/repo/apps/mobile/App.tsx", true],
      ["/app/components/a/B.tsx", true],
      ["/repo/apps/web/app/api/patient/route.ts", false],
      ["/app/app/api/patient/route.ts", false],
      ["/repo/apps/web/components/a/B.test.tsx", false],
      ["/repo/apps/mobile/src/utils/__tests__/a.ts", false],
      ["/repo/apps/mobile/src/testing/fake.ts", false],
      ["/repo/packages/shared/src/admin/sections.ts", false],
      ["/app/packages/shared/src/i18n/auto.ts", false],
      ["/repo/node_modules/.pnpm/x/node_modules/x/index.ts", false],
      ["/repo/apps/web/types/x.d.ts", false],
      ["/repo/apps/web/next.config.mjs", false],
      ["/repo/apps/mobile/index.js", false],
    ];
    for (const [file, want] of rows) expect(`${file}:${marker.shouldMark(file)}`).toBe(`${file}:${want}`);
  });
});

describe("what the marker leaves for a hand mark, and says why", () => {
  test("each reason", () => {
    const why = (jsx: string) => mark(inComponent(jsx)).leftovers.map((l) => l.why);
    expect(why(`<p>Read the <a href="/terms">terms</a> first</p>`)).toEqual(["words around an element"]);
    expect(why(`<p>Current: {getRole(user).label}</p>`)).toEqual(["text next to a computed value"]);
    expect(why("<a title={`Changed to ${format(x)}`} />")).toEqual(["template with a call or sum inside"]);
    expect(why(`<b>{count === 1 ? "patient" : "patients"}</b>`)).toEqual(["hand plural"]);
    expect(why(`<b title={"Error: " + reason} />`)).toEqual(["sentence joined with +"]);
    expect(why(`<p>Use {"{name}"} here</p>`)).toEqual(["braces"]);
    expect(why(`<a title="Use {x}" />`)).toEqual(["braces"]);
    expect(why(`<a title="Two\n lines" />`)).toEqual(["attribute text the compilers read differently"]);
  });

  test("a label next to an icon is one sentence; words on both sides, or beside words, are not", () => {
    const got = (jsx: string) => {
      const out = mark(inComponent(jsx));
      return [out.messages.map((m) => m.message), out.leftovers.map((l) => l.why)];
    };
    expect(body(`<Button><Plus className="h-4 w-4" /> Add vitals</Button>`)).toBe(`<Button><Plus className="h-4 w-4" />{" "}{__t("Add vitals")}</Button>`);
    expect(got(`<Button>{busy && <Loader2 className="spin" />}\n      Save details\n    </Button>`)).toEqual([["Save details"], []]);
    expect(got(`<a>Open Coolify <ExternalLink aria-hidden="true" /></a>`)).toEqual([["Open Coolify"], []]);
    expect(got(`<h3><Upload size={16} /> Pending ({items.length}) {done ? <Check /> : null}</h3>`)).toEqual([["Pending ({length})"], []]);
    expect(got(`<label><input type="checkbox" checked={on} /> Remember me</label>`)).toEqual([["Remember me"], []]);
    expect(got(`<p><span className="dot" /> Online</p>`)).toEqual([["Online"], []]);
    // Words on both sides of the element: the order may change in another language.
    expect(got(`<p>Maximum of <Count /> files</p>`)).toEqual([[], ["words around an element"]]);
    // The element holds words or a value of its own: it is part of the sentence.
    expect(got(`<p>Assigned to <b>{name}</b></p>`)).toEqual([[], ["words around an element"]]);
    expect(got(`<p>Signed in as <strong>admin</strong></p>`)).toEqual([["admin"], ["words around an element"]]);
    // A component with attributes beyond its looks may draw words: <UserName id={x} />.
    expect(got(`<p>Assigned to <UserName id={id} /></p>`)).toEqual([[], ["words around an element"]]);
    expect(got(`<p>Current: {getRole(user).label}</p>`)).toEqual([[], ["text next to a computed value"]]);
    expect(got(`<p>Status: {open ? <Badge /> : format(x)}</p>`)).toEqual([[], ["text next to a computed value"]]);
  });

  test("the pieces of a sentence with an element inside are still marked where they stand alone", () => {
    const out = mark(inComponent(`<p>Do not have an account? <Button title="Create one">Sign up</Button></p>`));
    expect(out.messages.map((m) => m.message)).toEqual(["Create one", "Sign up"]);
    expect(out.leftovers.map((l) => l.why)).toEqual(["words around an element"]);
  });
});

describe("hand marks", () => {
  const HAND = `import { msg, plural, t as tr } from "@firstline/shared/i18n";
import { T } from "@firstline/shared/i18n/react";
export const KINDS = [{ label: msg("Clinician") }, { label: msg("Order", { context: "noun" }) }];
export function Card({ count, code, host, label }: any) {
  return (
    <div>
      <p>{tr("Checking {host}…", { host })}</p>
      <p>{tr("Order", undefined, { context: "verb" })}</p>
      <p>{plural(count, { one: "# patient", other: "# patients" })}</p>
      <p>{tr(label)}</p>
      <T>No link? Send this code to the bot: <Code className="mono">{code}</Code> or <a href={host}>open the page</a><br /></T>
      <T context="footer">Done</T>
    </div>
  );
}
`;

  test("t, msg, plural and <T> are reported with the key the facade will look up", () => {
    const out = mark(HAND);
    expect(out.handMarks.map(({ line, ...rest }) => rest)).toEqual([
      { kind: "msg", message: "Clinician" },
      { kind: "msg", message: "Order", context: "noun" },
      { kind: "t", message: "Checking {host}…" },
      { kind: "t", message: "Order", context: "verb" },
      { kind: "plural", message: "{count, plural, one {# patient} other {# patients}}", forms: { one: "# patient", other: "# patients" } },
      { kind: "T", message: "No link? Send this code to the bot: <0>{code}</0> or <1>open the page</1><2/>" },
      { kind: "T", message: "Done", context: "footer" },
    ] as never);
    expect(out.messages).toEqual([]);
    expect(marker.pluralMessage({ one: "# patient", other: "# patients" })).toBe(pluralMessage({ one: "# patient", other: "# patients" }));
  });

  test("<T> gets its message, values and elements; its children stay as written", () => {
    const line = mark(HAND).code.split("\n")[10];
    expect(line).toBe(
      `      <T message={"No link? Send this code to the bot: <0>{code}</0> or <1>open the page</1><2/>"} values={{ code }} components={[<Code className="mono" />, <a href={host} />, <br />]}>` +
        `No link? Send this code to the bot: <Code className="mono">{code}</Code> or <a href={host}>open the page</a><br /></T>`,
    );
  });

  test("wrong hand marks are reported, not guessed", () => {
    const out = mark(
      `import { t, plural } from "@firstline/shared/i18n";\nimport { T } from "@firstline/shared/i18n/react";\nconst TOP = t("At module scope");\nexport function A({ n, a }: any) {\n  return <p>{t("Built " + a)}{plural(n, forms)}<T>Total {sum(a)}</T><T message="x">Mine</T></p>;\n}\n`,
    );
    expect(out.leftovers.map((l) => l.why)).toEqual([
      "hand mark: t at module scope",
      "hand mark: message is not a literal",
      "hand mark: plural forms are not literals",
      "<T>: a value in <T> that is not a plain name",
      "<T>: written by the marker only: message",
    ]);
  });

  test("a t that is not the facade's is not ours to report", () => {
    const out = mark(`import { t } from "./drizzle";\nexport const a = () => t("users");\n`);
    expect([out.handMarks, out.leftovers]).toEqual([[], []]);
    const server = mark(`export async function Page() {\n  const { t } = await requestI18n();\n  return <h1>{t("Page not found")}</h1>;\n}\n`);
    expect(server.handMarks.map((h) => h.message)).toEqual(["Page not found"]);
  });
});

// ── English comes out unchanged ──────────────────────────────────────────────────────────

/** Compiles a snippet as the builds do and runs it: the element its `Screen` returns. */
function run(source: string, props: Record<string, unknown>): ReactNode {
  const js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports: Record<string, (p: unknown) => ReactNode> = {};
  const req = (name: string) => (name.endsWith("/auto") ? { __t, __tx } : name.endsWith("/react") ? { T } : React);
  new Function("exports", "require", "React", "alert", js)(exports, req, React, () => {});
  return exports.Screen(props);
}
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (React.isValidElement(node)) {
    const el = node as React.ReactElement<Record<string, unknown>>;
    if (typeof el.type === "function") return textOf((el.type as (p: unknown) => ReactNode)(el.props));
    const attrs = ["title", "placeholder", "alt", "aria-label"].map((a) => (el.props[a] === undefined ? "" : `[${a}=${String(el.props[a])}]`)).join("");
    return attrs + textOf(el.props.children as ReactNode);
  }
  return "";
}

const SCREENS: [string, Record<string, unknown>][] = [
  [`<p>Save</p>`, {}],
  [`<p>Hello {p.name}, welcome</p>`, { name: "Amira" }],
  [`<p>Age: {p.age}</p>`, { age: undefined }],
  [`<p>Count: {p.n} {p.a}{p.b}</p>`, { n: 0, a: false, b: null }],
  [`<p>\n      Two\n      lines   here\n    </p>`, {}],
  [`<p> Padded {p.name} </p>`, { name: "x" }],
  [`<p>Don&apos;t &amp; won&apos;t &rarr; &nbsp;done</p>`, {}],
  [`<p>{p.icon} Saved for {p.name}</p>`, { icon: React.createElement("b", null, "!"), name: "Amira" }],
  [`<input placeholder="Search" title={p.busy ? "Saving…" : "Save"} alt={\`Photo of \${p.name}\`} />`, { busy: true, name: undefined }],
  [`<b>{p.error && "Could not save"}{p.label || "Untitled"}{p.x ?? "None"}</b>`, { error: "", label: "", x: null }],
  [`<b>{p.count === 1 ? "patient" : "patients"}</b>`, { count: 2 }],
  [`<div><h1>It''s {p.a} '{p.b}' #1</h1><p>50% &lt;done&gt;</p></div>`, { a: 1, b: 2 }],
  [`<>Plain <i>and</i> {p.name}</>`, { name: "N" }],
  [`<button><svg className="i" /> Add vitals</button>`, {}],
  [`<button>{p.busy && <i />}\n      Save details\n    </button>`, { busy: true }],
  [`<h3><i /> Pending ({p.n}) {p.done ? <b /> : null}</h3>`, { n: 3, done: false }],
  [`<a>Open the guide <br /></a>`, {}],
  [`<label><input type="checkbox" />\n      Remember me\n      <i />\n    </label>`, {}],
];

describe("English comes out unchanged", () => {
  test("every screen draws the same text and attributes with the marks as without", () => {
    setActiveI18n(null);
    for (const [jsx, props] of SCREENS) {
      const source = inComponent(jsx).replace("(p: any)", "(p)");
      const marked = mark(source);
      expect(`${jsx} => ${textOf(run(marked.code, props))}`).toBe(`${jsx} => ${textOf(run(source, props))}`);
    }
    // And the marks are really there: most of these screens were changed.
    expect(SCREENS.filter(([jsx]) => mark(inComponent(jsx)).changed).length).toBeGreaterThan(15);
  });

  test("<T> compiled by the marker: English is the children as written; Arabic is one sentence", () => {
    const source = `import { T } from "@firstline/shared/i18n/react";\nexport function Screen(p) {\n  return <p><T>Read the <a href="/terms">terms</a>, {p.name}</T></p>;\n}\n`;
    const marked = mark(source);
    expect(marked.changed).toBe(true);
    expect(textOf(run(marked.code, { name: "Amira" }))).toBe(textOf(run(source, { name: "Amira" })));
    setLanguage("ar", { "Read the <0>terms</0>, {name}": "{name}، اقرأ <0>الشروط</0>" });
    try {
      expect(stripIsolates(textOf(run(marked.code, { name: "Amira" })))).toBe("Amira، اقرأ الشروط");
    } finally {
      setActiveI18n(null);
    }
  });

  test("with a catalog the marked screen is translated, values in place", () => {
    setLanguage("de", { "Hello {name}, welcome": "Hallo {name}, willkommen", Search: "Suchen" });
    try {
      const marked = mark(inComponent(`<div><p>Hello {p.name}, welcome</p><input placeholder="Search" /></div>`).replace("(p: any)", "(p)"));
      expect(textOf(run(marked.code, { name: "Amira" }))).toBe("Hallo Amira, willkommen[placeholder=Suchen]");
    } finally {
      setActiveI18n(null);
    }
  });
});

describe("the setting", () => {
  test("the build configs' reader and the facade's reader agree", () => {
    const inputs = [undefined, null, "", " ", "en", "ar", "de", "en,ar", "en, ar, de", "AR;de", "fr", "fr,de", "true", "1", "en en", "ar,ar"];
    for (const input of inputs) {
      expect(`${input}: ${setting.offeredLanguages(input).join(",")}`).toBe(`${input}: ${offeredLanguages(input as string).join(",")}`);
    }
    // Unset or empty offers every language (on by default); only a value that names no
    // language besides English keeps the marker off.
    expect(inputs.filter((i) => setting.markerOn(i))).toEqual([undefined, null, "", " ", "ar", "de", "en,ar", "en, ar, de", "AR;de", "fr,de", "ar,ar"]);
  });
});
