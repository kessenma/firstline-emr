#!/usr/bin/env bun
/**
 * Simulated iPhone pushes, one per kind in the shared catalog, for `xcrun simctl push`
 * (docs/features/notification-taps/plan.md, Phase 3). scripts/notifications/sim-push.sh runs it
 * (`write`) and pushes the files (`push`).
 *
 *   bun scripts/notifications/sim-push.ts --out <dir>
 *   source <stack state dir>/web.env      # DATABASE_URL of a LOCAL stack
 *   bun scripts/notifications/sim-push.ts --out <dir> --seed admin@… staff@…
 *
 * Each file is shaped as the push gateway sends an alert (apps/push-gateway/apns.go): `aps` with
 * the alert, the push data keys at the top level, every value a string, plus
 * "Simulator Target Bundle". Data as the server builds it: `type` (the kind's push type),
 * `notificationId` and `redirectTo` ("" = no link) for kinds with a row, `patientId`, and the
 * case-list `kind` / `missionId`. The alert's title is the kind id, so a banner says which it is.
 *
 * --seed: writes one `notifications` row per kind (an `admin_notifications` row for the
 * announcement) for every account named, with the catalog's sample text and the link built from
 * the accounts' own records (a patient on the first non-admin's care team, their mission, a
 * staff chat they are in), and puts the row's id in the push. Without --seed, or for a kind it
 * can't build, the push carries a made-up id, which exercises the fallback (route from the push
 * data). Six more files, `bogus--<kind>.apns`, always carry a made-up id.
 *
 * Kinds never pushed as alerts (call rings, kinds with no push type) get no file. Refuses a
 * DATABASE_URL that isn't on this computer, and NODE_ENV=production.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SQL } from "bun";
import { NOTICE_KIND_IDS, buildSample, noticeKind, type NoticeKindId } from "../../packages/shared/src/notifications";

const BUNDLE = "care.firstline";
const BOGUS_KINDS: NoticeKindId[] = [
  "admin.new_signup",
  "case_list.put_on",
  "patient.created",
  "messages.staff_message",
  "mission.updated",
  "account.two_factor_again",
];

function refuse(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const out = outAt >= 0 ? args[outAt + 1] : undefined;
if (!out) refuse("Name an output folder: --out <dir>.");
const seedAt = args.indexOf("--seed");
const emails = seedAt >= 0 ? args.slice(seedAt + 1).filter((a) => a.includes("@")) : [];
if (seedAt >= 0 && emails.length === 0) refuse("--seed needs at least one account email.");

/** A kind's case-list `kind` push field: the part after the dot (case_list.put_on → put_on). */
function caseKind(id: NoticeKindId): string | undefined {
  return id.startsWith("case_list.") || id.startsWith("anesthesia.request_") ? id.split(".")[1] : undefined;
}

interface Refs {
  patientId: string | null;
  missionId: string | null;
  threadId: string | null;
  email: string | null;
}

type Seeder = (id: NoticeKindId, message: string, link: string | undefined, patientId: string | null) => Promise<string>;

async function openSeed(): Promise<{ refs: Refs; seed: Seeder; close: () => Promise<void> } | null> {
  if (emails.length === 0) return null;
  const url = process.env.DATABASE_URL;
  if (!url) refuse("DATABASE_URL is not set (source the local stack's web.env).");
  if (process.env.NODE_ENV === "production") refuse("NODE_ENV is production.");
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) refuse(`DATABASE_URL points at ${host}: local databases only.`);

  const sql = new SQL(url);
  const users = await sql`
    select u.id, u.email, exists(select 1 from admins a where a.user_id = u.id) as is_admin
    from users u where u.email in ${sql(emails)}`;
  if (users.length !== emails.length) refuse(`Found ${users.length} of ${emails.length} accounts.`);
  const staff = users.find((u: { is_admin: boolean }) => !u.is_admin) ?? users[0];

  const [patient] = await sql`
    select p.id from patients p join patient_care_team t on t.patient_id = p.id
    where t.user_id = ${staff.id} limit 1`;
  const [anyPatient] = patient ? [patient] : await sql`select id from patients limit 1`;
  const [mission] = await sql`
    select m.id from missions m join team_members tm on tm.mission_id = m.id
    where tm.user_id = ${staff.id} limit 1`;
  const [anyMission] = mission ? [mission] : await sql`select id from missions limit 1`;
  const [thread] = await sql`
    select id from internal_message_threads where ${staff.id}::text = any(participants) limit 1`;

  const refs: Refs = {
    patientId: anyPatient?.id ?? null,
    missionId: anyMission?.id ?? null,
    threadId: thread?.id ?? null,
    email: emails[emails.length - 1],
  };

  const seed: Seeder = async (id, message, link, patientId) => {
    const entry = noticeKind(id);
    const at = new Date();
    if (entry.store === "admin_notifications") {
      const [row] = await sql`
        insert into admin_notifications (message, type, action_url, created_at)
        values (${message}, ${"announcement"}, ${link ?? null}, ${at}) returning id`;
      return row.id as string;
    }
    const sourceId = id === "mission.updated" ? refs.missionId : id === "messages.staff_message" ? refs.threadId : null;
    const [row] = await sql`
      insert into notifications (message, type, patient_id, redirect_to, category, source_id, created_at)
      values (${message}, ${entry.rowType}, ${patientId}, ${link ?? null}, ${entry.category}, ${sourceId}, ${at})
      returning id`;
    for (const u of users) {
      await sql`insert into user_notifications (user_id, notification_id, read, created_at) values (${u.id}, ${row.id}, false, ${at})`;
      await sql`insert into notification_recipients (notification_id, user_id) values (${row.id}, ${u.id})`;
    }
    return row.id as string;
  };

  return { refs, seed, close: () => sql.close() };
}

function apns(title: string, body: string, data: Record<string, string>): string {
  return `${JSON.stringify({ "Simulator Target Bundle": BUNDLE, aps: { alert: { title, body }, sound: "default" }, ...data }, null, 2)}\n`;
}

async function main() {
  mkdirSync(out!, { recursive: true });
  const db = await openSeed();
  const made: string[] = [];
  const skipped: string[] = [];

  for (const id of NOTICE_KIND_IDS) {
    const entry = noticeKind(id);
    if (!entry.pushDataType) continue; // never pushed as an alert (call rings have their own path)
    const refs: Refs = db?.refs ?? { patientId: null, missionId: null, threadId: null, email: null };
    const sample = buildSample(id, refs);
    const built = sample.ok
      ? sample
      : // No record of the account's own: the catalog's made-up ids (the fetch then falls back).
        buildSample(id, { patientId: "00000000-0000-4000-8000-00000000a001", missionId: "00000000-0000-4000-8000-00000000a002", threadId: "00000000-0000-4000-8000-00000000a003", email: "sara@demo.firstline.local" });
    if (!built.ok) {
      skipped.push(`${id}: ${built.missing.join(", ")}`);
      continue;
    }
    const message = `${id} · ${entry.sample.message}`;
    const data: Record<string, string> = { type: entry.pushDataType };
    // Kinds that open a chart with no link in their sample (the lead request answers, a resolved
    // lead conflict) still store the patient, as their senders do.
    if (!built.patientId && entry.opens === "screen:PatientChart" && refs.patientId) built.patientId = refs.patientId;
    if (built.patientId) data.patientId = built.patientId;
    const ck = caseKind(id);
    if (ck) {
      data.kind = ck;
      data.missionId = refs.missionId ?? "org";
    } else if (id.startsWith("mission.") && refs.missionId) {
      // Mission notices carry the mission, as update-mission, delete-mission and the member
      // routes send it.
      data.missionId = refs.missionId;
    }

    if (entry.store === "notifications" || entry.store === "admin_notifications") {
      let notificationId: string = crypto.randomUUID();
      if (db && sample.ok) notificationId = await db.seed(id, message, built.link, built.patientId);
      else if (db) skipped.push(`${id}: no record of the accounts' own, made-up id`);
      data.notificationId = notificationId;
      if (entry.store === "notifications") data.redirectTo = built.link ?? "";
    } else if (id === "push.test") {
      data.device_id = "00000000-0000-4000-8000-0000000000d1";
      data.timestamp = new Date().toISOString();
    }

    writeFileSync(join(out!, `${id}.apns`), apns(id, message, data));
    made.push(id);

    if (BOGUS_KINDS.includes(id)) {
      const bogus = { ...data, notificationId: crypto.randomUUID() };
      writeFileSync(join(out!, `bogus--${id}.apns`), apns(`${id} (made-up id)`, message, bogus));
      made.push(`bogus--${id}`);
    }
  }

  await db?.close();
  writeFileSync(join(out!, "kinds.txt"), `${made.join("\n")}\n`);
  console.log(`✔ ${made.length} push files in ${out}${db ? ` (rows for ${emails.length} account(s))` : " (made-up ids)"}`);
  for (const line of skipped) console.log(`  · ${line}`);
}

main().catch((error) => {
  console.error("✖ Writing pushes failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
