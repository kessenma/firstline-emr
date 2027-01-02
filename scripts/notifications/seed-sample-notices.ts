#!/usr/bin/env bun
/**
 * One notice of each kind the server sends, for a LOCAL test database: checking what a tap
 * opens on the phone (docs/features/notification-taps, Phase 2 simulator pass).
 *
 *   source <stack state dir>/web.env      # DATABASE_URL of the local stack
 *   bun scripts/notifications/seed-sample-notices.ts amira@demo.firstline.local omar@demo.firstline.local
 *
 * Each message starts with a short tag ("N07 ·") so a card can be found in the list. Rows go to
 * every account named, newest first in tag order. Patients, missions and a staff thread come
 * from the database (the demo seed has them); a mission id that exists nowhere is used for the
 * "mission not on this phone" case. Adds one admin announcement too.
 *
 * Refuses a DATABASE_URL that isn't on this computer, and NODE_ENV=production.
 *
 * Links come from the shared catalog's builders (packages/shared/src/notifications), old forms
 * from LEGACY_NOTICE_LINKS. `firstline notices send` (Phase 4) replaces this script.
 */
import { SQL } from "bun";
import { LEGACY_NOTICE_LINKS, noticeLink, noticeLinks } from "../../packages/shared/src/notifications";

function refuse(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) refuse("DATABASE_URL is not set (source the local stack's web.env).");
if (process.env.NODE_ENV === "production") refuse("NODE_ENV is production.");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) refuse(`DATABASE_URL points at ${host}: local databases only.`);

const emails = process.argv.slice(2).filter((a) => a.includes("@"));
if (emails.length === 0) refuse("Name at least one account email.");

const sql = new SQL(url);

type Row = { tag: string; type: string; link: string | null; patient?: boolean; source?: "mission" | "thread"; category?: string; message: string };

async function main() {
  const users = await sql`select u.id, u.email, exists(select 1 from admins a where a.user_id = u.id) as is_admin from users u where u.email in ${sql(emails)}`;
  if (users.length !== emails.length) refuse(`Found ${users.length} of ${emails.length} accounts.`);

  const staff = users.find((u: { is_admin: boolean }) => !u.is_admin) ?? users[0];
  const [patient] = await sql`
    select p.id from patients p join patient_care_team t on t.patient_id = p.id
    where t.user_id = ${staff.id} limit 1`;
  const [anyPatient] = patient ? [patient] : await sql`select id from patients limit 1`;
  const [mission] = await sql`
    select m.id, m.name from missions m join team_members tm on tm.mission_id = m.id
    where tm.user_id = ${staff.id} limit 1`;
  const [anyMission] = mission ? [mission] : await sql`select id, name from missions limit 1`;
  const [thread] = await sql`
    select id from internal_message_threads where ${staff.id}::text = any(participants) limit 1`;
  if (!anyPatient || !anyMission) refuse("The database has no patient or mission (seed it first).");

  const P = anyPatient.id as string;
  const M = anyMission.id as string;
  const missionName = anyMission.name as string;
  const missingMission = crypto.randomUUID();

  const rows: Row[] = [
    { tag: "N01", type: "patient_update", link: noticeLink("patient.created", { patientId: P })!, patient: true, category: "patient_action", message: "New patient registered from the Telegram intake form" },
    { tag: "N02", type: "patient_update", link: noticeLink("patient.prescription_cancelled", { patientId: P })!, patient: true, category: "patient_action", message: "A prescription was cancelled by the pharmacy" },
    { tag: "N03", type: "patient_update", link: noticeLinks.myCases(), patient: true, category: "case_list", message: "You were put on a case tomorrow at 09:00" },
    { tag: "N04", type: "message", link: thread ? noticeLinks.messagesThread(thread.id) : noticeLinks.messages(), source: thread ? "thread" : undefined, category: "internal_message", message: "New staff chat message" },
    { tag: "N05", type: "missed_call", link: noticeLinks.messages(), category: "missed_call", message: "Missed call from a colleague" },
    { tag: "N06", type: "new_user_signup", link: LEGACY_NOTICE_LINKS[0].form, message: "New sign-up waiting for approval (old link)" },
    { tag: "N07", type: "new_user_signup", link: noticeLink("admin.new_signup")!, message: "New sign-up waiting for approval (new link)" },
    { tag: "N08", type: "alert", link: LEGACY_NOTICE_LINKS[1].form, message: "New feedback from a user" },
    { tag: "N09", type: "profile_update_request", link: LEGACY_NOTICE_LINKS[2].form.replace("<id>", "00000000-0000-4000-8000-000000000001"), message: "A user asks to change their profile (old link)" },
    { tag: "N10", type: "system_notification", link: noticeLink("admin.two_factor_reset_request", { email: emails[emails.length - 1] })!, message: "An admin asks to reset two-factor sign-in for a colleague" },
    { tag: "N11", type: "system_notification", link: noticeLink("anesthesia.list_changed")!, message: "The anesthesia drug list was changed" },
    { tag: "N12", type: "system_notification", link: noticeLinks.admin(), message: "The command-line key expires in 3 days" },
    { tag: "N13", type: "patient_update", link: noticeLink("anesthesia.lead_marked", { missionId: M })!, category: "case_list", message: `You were marked head of anesthesia for ${missionName}` },
    { tag: "N14", type: "alert", link: LEGACY_NOTICE_LINKS[3].form.replace("<missionId>", M), message: `Mission "${missionName}" updated: dates (old link)` },
    { tag: "N15", type: "alert", link: noticeLink("mission.updated")!, source: "mission", message: `Mission "${missionName}" updated: hospitals (new link)` },
    { tag: "N16", type: "alert", link: LEGACY_NOTICE_LINKS[3].form.replace("<missionId>", missingMission), message: 'Mission "Closed mission" updated: dates (not on this phone)' },
    { tag: "N17", type: "system_notification", link: noticeLinks.myProfileTwoFactorAgain(), message: "Your backup codes run out tomorrow: set up two-factor sign-in again" },
    { tag: "N18", type: "system_notification", link: noticeLinks.myProfile(), message: `You were added to the mission ${missionName}` },
    { tag: "N19", type: "profile_update_denied", link: noticeLinks.myProfile(), message: "Your profile change was not approved" },
    { tag: "N20", type: "profile_update_approved", link: noticeLinks.myProfile(), message: "Your profile change was approved" },
    { tag: "N21", type: "system_notification", link: null, message: "Your account has been approved. You can now access the app." },
    { tag: "N22", type: "specialty_no_clinicians", link: noticeLink("patient.specialty_no_doctors", { patientId: P })!, patient: true, category: "patient_action", message: "New Oncology patient: no clinicians with this specialty yet" },
    { tag: "N23", type: "alert", link: "https://example.org/agenda", message: "Read the agenda on the organizer's page" },
    { tag: "N24", type: "alert", link: null, patient: true, message: "Your request to lead this patient's care was accepted (no link)" },
    { tag: "N25", type: "patient_update", link: null, message: "A day list was published (old row, no link)" },
    { tag: "N27", type: "message", link: null, message: "A notice written by an admin tool (no link)" },
  ];

  const base = Date.now();
  let made = 0;
  for (const [i, r] of rows.entries()) {
    // N01 newest: it sits at the top of the list.
    const at = new Date(base - i * 60_000);
    const sourceId = r.source === "mission" ? M : r.source === "thread" ? thread?.id ?? null : null;
    const [n] = await sql`
      insert into notifications (message, type, patient_id, redirect_to, category, source_id, created_at)
      values (${`${r.tag} · ${r.message}`}, ${r.type}, ${r.patient ? P : null}, ${r.link}, ${r.category ?? null}, ${sourceId}, ${at})
      returning id`;
    for (const u of users) {
      await sql`insert into user_notifications (user_id, notification_id, read, created_at) values (${u.id}, ${n.id}, false, ${at})`;
      await sql`insert into notification_recipients (notification_id, user_id) values (${n.id}, ${u.id})`;
      made += 1;
    }
  }
  await sql`
    insert into admin_notifications (message, type, action_url, description, created_at)
    values (${"N26 · Surgery lists for day 3 are final"}, ${"announcement"}, ${noticeLinks.myCases()},
            ${"- Check your cases\n- Tell the planner about changes"}, ${new Date(base + 60_000)})`;

  console.log(`✔ ${rows.length} notices for ${users.length} account(s) (${made} rows) and 1 announcement.`);
  console.log(`  patient ${P}, mission "${missionName}", thread ${thread ? "yes" : "none"}`);
  await sql.close();
}

main().catch((error) => {
  console.error("✖ Seeding failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
