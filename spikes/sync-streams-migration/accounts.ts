// The accounts the spike needs on top of seed-demo.ts --my-cases. setup.sh copies this file into
// apps/web as .tmp-pss-accounts.ts and runs it there with DEMO_MODE=true (it imports the app's
// own demo entry, so visitors get their spaces exactly as on the demo server), then deletes it.
//
//  - visitor A enters as a doctor, visitor B as the admin: two demo spaces.
//  - youssef (Spine) gets PSS_HEAVY extra Spine patients: one chart bucket each, for the limits.
//  - lina leaves one mission (team_members.left_at), sara leaves one care team (removed_at).
//  - a few rows with awkward values for the value checks (item 4).
import { Pool } from "pg";
import { enterDemo } from "@/lib/demo/session";
import { newVisitorKey } from "@/lib/demo/visitorCookie";

const HEAVY = Number(process.env.PSS_HEAVY ?? 1100);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const q = async (text: string, values: unknown[] = []) => (await pool.query(text, values)).rows;

async function main() {
  const visitors: Record<string, string> = {};
  for (const [name, role, address] of [
    ["visitorA", "doctor", "198.51.100.11"],
    ["visitorB", "admin", "198.51.100.12"],
  ] as const) {
    const entry = await enterDemo(role, address, newVisitorKey());
    if (!entry.ok) throw new Error(`${name}: ${entry.status} ${entry.error}`);
    visitors[name] = entry.user.id;
  }

  // Extra Spine patients: the triggers in chart_sync_scope.sql give youssef one chart each.
  await q(
    `insert into patients (first_name, last_name, specialties, created_at, updated_at)
     select 'Pss', 'Heavy ' || g, array['Spine'], now() - (g || ' minutes')::interval, now()
       from generate_series(1, $1::int) g`,
    [HEAVY],
  );

  const lina = (await q(`select id from users where email = 'lina@demo.firstline.local'`))[0].id;
  const sara = (await q(`select id from users where email = 'sara@demo.firstline.local'`))[0].id;
  await q(
    `update team_members set left_at = now() - interval '1 hour'
      where id = (select id from team_members where user_id = $1 and kind = 'mission' and left_at is null
                  order by id limit 1)`,
    [lina],
  );
  await q(
    `update patient_care_team set removed_at = now() - interval '1 hour'
      where id = (select id from patient_care_team where user_id = $1 and removed_at is null order by id limit 1)`,
    [sara],
  );

  // Awkward values: microseconds, a time zone far from UTC, a JSON object with a boolean,
  // an empty array, unicode, a NULL enum.
  await q(
    `insert into patients (first_name, last_name, specialties, dob, phone, care_team, is_patient,
                           gender, previously_registered, created_at, updated_at, dashboard_notes)
     values ('Zoë', 'Értékes ✓', array['Spine'], '1990-01-02 03:04:05.123456+05:30',
             '{"mobile":"+962700000000","whatsapp":true}', '[]', false, null, null,
             '2026-12-31 23:59:59.999999+00', '2027-01-01 00:00:00+00', e'line 1\\nline 2 "quoted"')`,
  );

  const rows = await q(
    `select u.id, u.email, u.demo_space from users u where u.id = any($1::uuid[]) order by u.email`,
    [Object.values(visitors)],
  );
  console.log(JSON.stringify({ visitors, rows, heavy: HEAVY }));
  console.log("accounts: done");
}

main()
  .then(() => pool.end())
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
