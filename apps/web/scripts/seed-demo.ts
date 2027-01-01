// Docs: https://docs.firstline.care/developers/local-development/
/**
 * Fill an EMPTY local database with made-up demo data: staff in every role,
 * patients across every status and priority, notes, prescriptions, Telegram
 * threads, notifications and admin queues. Used for local demos and the docs
 * screenshots.
 *
 *   pnpm db:check-pending -- --apply   # fresh database: installs the baseline schema
 *   pnpm db:seed-demo                  # then this (add -- --my-cases for the case lists)
 *   bun scripts/load-codes.ts --startup  # bundled code lists (the migrate service runs this)
 *
 * The data itself lives in lib/demo/seed.ts; this script checks the target
 * and calls it. Every person, phone number and chat ID there is invented. All
 * staff accounts share one password: DEMO_PASSWORD, or "firstline-demo" when
 * unset.
 *
 * Safety: refuses to run when NODE_ENV=production, when DATABASE_URL isn't a
 * local host (override with --allow-remote), or when the database already has
 * users or patients.
 */
import { config } from "dotenv";
import { resolve } from "path";
import { sql } from "drizzle-orm";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "firstline-demo";

function refuse(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function checkTarget() {
  if (process.env.NODE_ENV === "production") {
    refuse(
      "NODE_ENV is production. The demo seeder only runs on local databases.",
    );
  }
  const url = process.env.DATABASE_URL;
  if (!url) refuse("DATABASE_URL is not set (root .env).");
  const host = new URL(url).hostname;
  const local = ["localhost", "127.0.0.1", "::1", "postgres", "db"].includes(
    host,
  );
  if (!local && !process.argv.includes("--allow-remote")) {
    refuse(
      `DATABASE_URL points at ${host}. Pass --allow-remote if that is really a demo database.`,
    );
  }
}

async function main() {
  checkTarget();
  // Imported after the checks so a bad DATABASE_URL fails with a clear message.
  const { db: rootDb } = await import("../db");
  const { seedDemo, writeDemoMarker } = await import("../lib/demo/seed");

  const [{ users: userCount, patients: patientCount }] = (
    await rootDb.execute(
      sql`select (select count(*) from users)::int as users, (select count(*) from patients)::int as patients`,
    )
  ).rows as Array<{ users: number; patients: number }>;
  if (userCount > 0 || patientCount > 0) {
    refuse(
      `Database isn't empty (${userCount} users, ${patientCount} patients). ` +
        "Seed a fresh database instead.",
    );
  }

  // One transaction: a failed seed leaves the database empty, not half-filled.
  // The database was empty, so it is also marked as holding demo data
  // (demo_state). That changes nothing unless the server sets DEMO_MODE=true.
  const seeded = await rootDb.transaction(async (tx) => {
    const result = await seedDemo(tx, {
      password: { mode: "shared", password: DEMO_PASSWORD },
      // The two missions' case lists, as a demo server has them (lib/demo/myCasesSample.ts).
      myCases: process.argv.includes("--my-cases"),
    });
    await writeDemoMarker(tx);
    return result;
  });

  console.log("✔ Demo data seeded.");
  console.log(
    `  ${seeded.staff.length} staff accounts (password: ${process.env.DEMO_PASSWORD ? "$DEMO_PASSWORD" : DEMO_PASSWORD}):`,
  );
  for (const s of seeded.staff) {
    const role = `${s.accountType}${s.admin ? " + admin" : ""}`;
    const state =
      s.authorized === null
        ? " (pending approval)"
        : s.authorized === false
          ? " (denied)"
          : "";
    console.log(`    ${s.email}  ${role}${state}`);
  }
  console.log(`  ${seeded.patients} patients, mission "${seeded.missionName}"`);
  console.log(`  Intake form: ${seeded.intakePath}`);
  process.exit(0);
}

main().catch((error) => {
  console.error("✖ Seeding failed:", error);
  process.exit(1);
});
