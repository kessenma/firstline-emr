/**
 * Fill an EMPTY local database with made-up demo data: staff in every role,
 * patients across every status and priority, notes, prescriptions, Telegram
 * threads, notifications and admin queues. Used for local demos and the docs
 * screenshots.
 *
 *   pnpm db:check-pending -- --apply   # fresh database: installs the baseline schema
 *   pnpm db:seed-demo                  # then this
 *   bun scripts/load-codes.ts --startup  # bundled code lists (the migrate service runs this)
 *
 * Medical history (problems, surgeries, family history, allergies, medicines) is seeded as list
 * rows through lib/clinical/listItems.ts, which also writes the old text columns on `patients`.
 *
 * Every person, phone number and chat ID here is invented. All staff accounts
 * share one password: DEMO_PASSWORD, or "firstline-demo" when unset.
 *
 * Safety: refuses to run when NODE_ENV=production, when DATABASE_URL isn't a
 * local host (override with --allow-remote), or when the database already has
 * users or patients.
 *
 * Not seeded: media files (need object storage), live video rooms, and the
 * public prescription links (create a prescription in the app to get those).
 */
import { config } from "dotenv";
import { resolve } from "path";
import bcrypt from "bcryptjs";
import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "crypto";
import { DoctorSpecialtyList as S } from "@/data/doctorSpecialty.enum";

config({ path: resolve(process.cwd(), "../../.env"), quiet: true });

const DEMO_DOMAIN = "demo.firstline.local";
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

const daysAgo = (n: number, hours = 0) =>
  new Date(Date.now() - n * 86_400_000 - hours * 3_600_000);
const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000);

async function main() {
  checkTarget();
  // Imported after the checks so a bad DATABASE_URL fails with a clear message.
  const { db: rootDb } = await import("../db");
  const t = await import("../db/schema");
  const { createListItems } = await import("../lib/clinical/listItems");
  const visits = await import("../lib/visits/service");
  const { writeRxItems } = await import("../lib/rx/items");
  const V = await import("@firstline/shared/visits");
  const { CODE_SYSTEMS, NO_KNOWN_ALLERGIES } = await import("@firstline/shared/clinical");
  type ListItemInput = import("@firstline/shared/clinical").ListItemInput;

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

  const password = await bcrypt.hash(DEMO_PASSWORD, 10);

  // One transaction: a failed seed leaves the database empty, not half-filled.
  await rootDb.transaction(async (db) => {
    // ── Staff ────────────────────────────────────────────────────────────────
    type StaffSeed = {
      key: string;
      firstName: string;
      lastName: string;
      accountType: "Doctor" | "Triage";
      specialties?: string[];
      gender: "Male" | "Female";
      languages: string[];
      admin?: boolean;
      authorized: boolean | null;
      approvedDaysAgo?: number;
    };
    const staffSeed: StaffSeed[] = [
      {
        key: "amira",
        firstName: "Amira",
        lastName: "Haddad",
        accountType: "Triage",
        gender: "Female",
        languages: ["Arabic", "English"],
        admin: true,
        authorized: true,
        approvedDaysAgo: 120,
      },
      {
        key: "omar",
        firstName: "Omar",
        lastName: "Khalil",
        accountType: "Doctor",
        specialties: [S.TRAUMA, S.HAND],
        gender: "Male",
        languages: ["Arabic", "English"],
        admin: true,
        authorized: true,
        approvedDaysAgo: 110,
      },
      {
        key: "sara",
        firstName: "Sara",
        lastName: "Nasser",
        accountType: "Doctor",
        specialties: [S.FOOT_AND_ANKLE],
        gender: "Female",
        languages: ["Arabic", "English", "French"],
        authorized: true,
        approvedDaysAgo: 90,
      },
      {
        key: "youssef",
        firstName: "Youssef",
        lastName: "Darwish",
        accountType: "Doctor",
        specialties: [S.SPINE],
        gender: "Male",
        languages: ["Arabic", "English"],
        authorized: true,
        approvedDaysAgo: 80,
      },
      {
        key: "lina",
        firstName: "Lina",
        lastName: "Mansour",
        accountType: "Doctor",
        specialties: [S.PEDIATRICS],
        gender: "Female",
        languages: ["Arabic", "English"],
        authorized: true,
        approvedDaysAgo: 60,
      },
      {
        key: "james",
        firstName: "James",
        lastName: "Whitfield",
        accountType: "Doctor",
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY, S.SPORTS_ARTHROSCOPY],
        gender: "Male",
        languages: ["English"],
        authorized: true,
        approvedDaysAgo: 45,
      },
      {
        key: "huda",
        firstName: "Huda",
        lastName: "Saleh",
        accountType: "Triage",
        gender: "Female",
        languages: ["Arabic", "English", "Farsi"],
        authorized: true,
        approvedDaysAgo: 100,
      },
      {
        key: "karim",
        firstName: "Karim",
        lastName: "Aziz",
        accountType: "Triage",
        gender: "Male",
        languages: ["Arabic", "English", "Pashto"],
        authorized: true,
        approvedDaysAgo: 30,
      },
      // Admin queues: one waiting for approval, one denied.
      {
        key: "nadia",
        firstName: "Nadia",
        lastName: "Fares",
        accountType: "Doctor",
        specialties: [S.ONCOLOGY],
        gender: "Female",
        languages: ["Arabic", "English"],
        authorized: null,
      },
      {
        key: "tom",
        firstName: "Tom",
        lastName: "Becker",
        accountType: "Doctor",
        specialties: [S.SPORTS_ARTHROSCOPY],
        gender: "Male",
        languages: ["English", "German"],
        authorized: false,
      },
    ];

    const staff: Record<string, typeof t.users.$inferSelect> = {};
    for (const s of staffSeed) {
      const [row] = await db
        .insert(t.users)
        .values({
          email: `${s.key}@${DEMO_DOMAIN}`,
          firstName: s.firstName,
          lastName: s.lastName,
          accountType: s.accountType,
          password,
          doctorSpecialty: s.specialties ?? [],
          languages: s.languages,
          countries: ["Jordan"],
          gender: s.gender,
          authorized: s.authorized,
          approvalDate: s.approvedDaysAgo ? daysAgo(s.approvedDaysAgo) : null,
          denialDate: s.authorized === false ? daysAgo(3) : null,
          lastLogin: s.authorized ? daysAgo(0, 2) : null,
          createdAt: daysAgo(s.approvedDaysAgo ? s.approvedDaysAgo + 1 : 2),
        })
        .returning();
      staff[s.key] = row;
      await db.insert(t.userSettings).values({ userId: row.id });
      if (s.admin) {
        await db.insert(t.admins).values({
          userId: row.id,
          firstName: row.firstName,
          lastName: row.lastName,
          email: row.email,
          adminStartDate: row.approvalDate ?? new Date(),
        });
      }
    }
    const name = (key: string) =>
      `${staff[key].firstName} ${staff[key].lastName}`;

    // ── Mission ──────────────────────────────────────────────────────────────
    const [mission] = await db
      .insert(t.missions)
      .values({
        name: "Amman Orthopedic Mission",
        country: "Jordan",
        city: "Amman",
        description:
          "Two-week surgical mission for refugees and host-community patients. (Demo data.)",
        status: "active",
        startDate: daysAgo(10),
        endDate: daysFromNow(4),
        hospitals: [
          { name: "Al-Amal Field Hospital", visibility: "public" },
          { name: "Northern District Clinic", visibility: "private" },
        ],
        defaultIntakeHospital: "Al-Amal Field Hospital",
        isActiveIntake: true,
        createdBy: staff.amira.id,
      })
      .returning();
    await db.insert(t.missions).values({
      name: "Irbid Follow-up Clinic",
      country: "Jordan",
      city: "Irbid",
      description: "Post-op follow-up visits. (Demo data.)",
      status: "planned",
      startDate: daysFromNow(30),
      endDate: daysFromNow(37),
      hospitals: [{ name: "Irbid Community Clinic", visibility: "public" }],
      createdBy: staff.amira.id,
    });

    // ── Patients ─────────────────────────────────────────────────────────────
    type Status = typeof t.patients.$inferInsert.status;
    type Priority = typeof t.patients.$inferInsert.priority;
    type PatientSeed = {
      firstName: string;
      lastName: string;
      gender: "Male" | "Female";
      age: number;
      city: string;
      language: string;
      complaint: string;
      status: Status;
      priority: Priority;
      specialties: string[];
      telegram?: boolean;
      lead?: string; // staff key of the lead surgeon
      // History told at intake: by the patient on the Telegram form, else by staff at
      // registration. A patient who filled the form and lists no allergy gets the
      // "no known allergies" row (the form's "No" answer).
      history?: ListItemInput[];
      // Rows a clinician (staff key) added to the chart later, e.g. a coded problem.
      recorded?: { by: string; items: ListItemInput[] };
      submitted?: boolean;
    };
    const ICD10CM = CODE_SYSTEMS.icd10cm;
    const isoDaysAgo = (n: number) => daysAgo(n).toISOString().slice(0, 10);
    const patientSeed: PatientSeed[] = [
      {
        firstName: "Mahmoud",
        lastName: "Qasem",
        gender: "Male",
        age: 34,
        city: "Amman",
        language: "Arabic",
        complaint:
          "Right tibia fracture from a fall, swelling and pain when walking.",
        status: "Pre-Op / Not Cleared",
        priority: "Urgent",
        specialties: [S.TRAUMA],
        telegram: true,
        lead: "omar",
        history: [
          { kind: "allergy", text: "Penicillin" },
          { kind: "medication", text: "Paracetamol 1 g as needed" },
        ],
      },
      {
        firstName: "Rania",
        lastName: "Odeh",
        gender: "Female",
        age: 52,
        city: "Zarqa",
        language: "Arabic",
        complaint: "Left knee pain for 3 years, worse on stairs.",
        status: "Pre-Op / Cleared",
        priority: "Moderate",
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY],
        telegram: true,
        lead: "james",
        history: [{ kind: "medication", text: "Metformin 500 mg twice daily" }],
        recorded: {
          by: "james",
          items: [
            {
              kind: "problem",
              text: "Type 2 diabetes",
              codeSystem: ICD10CM,
              code: "E11.9",
              codeDisplay: "Type 2 diabetes mellitus without complications",
            },
            { kind: "family_history", text: "Type 2 diabetes", relation: "Mother" },
          ],
        },
      },
      {
        firstName: "Ahmad",
        lastName: "Hamdan",
        gender: "Male",
        age: 9,
        city: "Mafraq",
        language: "Arabic",
        complaint: "Clubfoot, previous casting incomplete.",
        status: "Pre-Op / Not Cleared",
        priority: "Routine",
        specialties: [S.PEDIATRICS, S.FOOT_AND_ANKLE],
        telegram: true,
        lead: "lina",
      },
      {
        firstName: "Zahra",
        lastName: "Ahmadi",
        gender: "Female",
        age: 41,
        city: "Amman",
        language: "Farsi",
        complaint: "Low back pain radiating to the left leg, numbness in toes.",
        status: "Peri-Op / In Surgery",
        priority: "Urgent",
        specialties: [S.SPINE],
        telegram: true,
        lead: "youssef",
        history: [{ kind: "allergy", text: "Ibuprofen (rash)" }],
      },
      {
        firstName: "Gul",
        lastName: "Rahimi",
        gender: "Male",
        age: 27,
        city: "Irbid",
        language: "Pashto",
        complaint:
          "Gunshot wound to the right forearm 2 months ago, limited grip.",
        status: "Post-Op / In-Patient",
        priority: "Emergency",
        specialties: [S.HAND, S.TRAUMA],
        telegram: true,
        lead: "omar",
      },
      {
        firstName: "Layla",
        lastName: "Barakat",
        gender: "Female",
        age: 63,
        city: "Salt",
        language: "Arabic",
        complaint: "Right hip pain, difficulty walking more than 100 m.",
        status: "Post-Op / Discharged",
        priority: "Moderate",
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY],
        telegram: true,
        lead: "james",
        history: [
          { kind: "problem", text: "Hypertension" },
          { kind: "medication", text: "Amlodipine 5 mg daily" },
        ],
        recorded: {
          by: "james",
          items: [
            { kind: "surgery", text: "Right total hip replacement", startDate: isoDaysAgo(12) },
            {
              kind: "medication",
              text: "Enoxaparin 40 mg daily",
              status: "inactive",
              startDate: isoDaysAgo(12),
              endDate: isoDaysAgo(2),
              note: "Stopped at discharge.",
            },
          ],
        },
      },
      {
        firstName: "Yusuf",
        lastName: "Saad",
        gender: "Male",
        age: 19,
        city: "Amman",
        language: "Arabic",
        complaint: "Knee gave way playing football, can't fully straighten it.",
        status: "Pre-Op / Not Cleared",
        priority: "Not Selected",
        specialties: [],
        telegram: true,
      },
      {
        firstName: "Mariam",
        lastName: "Haddad",
        gender: "Female",
        age: 6,
        city: "Jerash",
        language: "Arabic",
        complaint: "Elbow fracture, healed crooked.",
        status: "Pre-Op / Not Cleared",
        priority: "Not Selected",
        specialties: [],
        telegram: true,
      },
      {
        firstName: "Daniel",
        lastName: "Morales",
        gender: "Male",
        age: 38,
        city: "Amman",
        language: "Spanish",
        complaint: "Ankle instability after repeated sprains.",
        status: "Pre-Op / Cleared",
        priority: "Routine",
        specialties: [S.FOOT_AND_ANKLE, S.SPORTS_ARTHROSCOPY],
        telegram: true,
        lead: "sara",
      },
      {
        firstName: "Fatima",
        lastName: "Noori",
        gender: "Female",
        age: 45,
        city: "Zarqa",
        language: "Urdu",
        complaint: "Swelling above the knee, growing over 6 months.",
        status: "Pre-Op / Not Cleared",
        priority: "Urgent",
        specialties: [S.ONCOLOGY],
        telegram: true,
      },
      {
        firstName: "Hassan",
        lastName: "Jaber",
        gender: "Male",
        age: 56,
        city: "Amman",
        language: "Arabic",
        complaint: "Neck pain and weakness in both hands.",
        status: "Pre-Op / Cleared",
        priority: "Moderate",
        specialties: [S.SPINE],
        lead: "youssef",
        recorded: {
          by: "youssef",
          items: [{ kind: "family_history", text: "Rheumatoid arthritis", relation: "Father" }],
        },
      },
      {
        firstName: "Noor",
        lastName: "Khatib",
        gender: "Female",
        age: 30,
        city: "Madaba",
        language: "English",
        complaint: "Carpal tunnel symptoms, night numbness in right hand.",
        status: "Post-Op / Discharged",
        priority: "Routine",
        specialties: [S.HAND],
        lead: "omar",
        recorded: {
          by: "omar",
          items: [{ kind: "surgery", text: "Right carpal tunnel release", startDate: isoDaysAgo(30) }],
        },
      },
      {
        firstName: "Samir",
        lastName: "Awad",
        gender: "Male",
        age: 71,
        city: "Amman",
        language: "Arabic",
        complaint: "Infected hip prosthesis, fever.",
        status: "Post-Op / In-Patient",
        priority: "Emergency",
        specialties: [S.TOTAL_JOINTS_ARTHROPLASTY, S.TRAUMA],
        lead: "james",
        history: [
          { kind: "allergy", text: "Sulfa drugs", reaction: "Hives", severity: "moderate" },
          { kind: "surgery", text: "Left total hip replacement", startDate: "2019-05-14" },
          { kind: "medication", text: "Warfarin", doseText: "5 mg daily", status: "inactive" },
        ],
        recorded: {
          by: "james",
          items: [
            {
              kind: "problem",
              text: "Infected left hip prosthesis",
              codeSystem: ICD10CM,
              code: "T84.52XA",
              codeDisplay:
                "Infection and inflammatory reaction due to internal left hip prosthesis, initial encounter",
            },
            { kind: "medication", text: "Vancomycin", doseText: "1 g IV every 12 hours" },
          ],
        },
      },
      {
        firstName: "Huda",
        lastName: "Yasin",
        gender: "Female",
        age: 12,
        city: "Irbid",
        language: "Arabic",
        complaint: "Curved spine noticed at school screening.",
        status: "Pre-Op / Not Cleared",
        priority: "Routine",
        specialties: [S.PEDIATRICS, S.SPINE],
      },
      {
        firstName: "Omid",
        lastName: "Karimi",
        gender: "Male",
        age: 24,
        city: "Amman",
        language: "Farsi",
        complaint: "Shoulder dislocates when lifting the arm.",
        status: "Pre-Op / Not Cleared",
        priority: "Moderate",
        specialties: [S.SPORTS_ARTHROSCOPY],
      },
      // Telegram patient who hasn't filled in the intake form yet.
      {
        firstName: "",
        lastName: "",
        gender: "Male",
        age: 0,
        city: "",
        language: "Arabic",
        complaint: "",
        status: "Pre-Op / Not Cleared",
        priority: "Not Selected",
        specialties: [],
        telegram: true,
        submitted: false,
      },
    ];

    const patients: Array<typeof t.patients.$inferSelect> = [];
    let chat = 900000100;
    for (const [i, p] of patientSeed.entries()) {
      const submitted = p.submitted !== false;
      const created = daysAgo(14 - Math.min(i, 13), i);
      const [row] = await db
        .insert(t.patients)
        .values({
          firstName: p.firstName || null,
          lastName: p.lastName || null,
          gender: submitted ? p.gender : null,
          dob: submitted
            ? new Date(new Date().getFullYear() - p.age, i % 12, 10 + (i % 15))
            : null,
          phone: submitted
            ? {
                countryCode: "+962",
                phoneNumber: `79000${String(1000 + i * 37).slice(-4)}`,
              }
            : undefined,
          country: submitted ? "Jordan" : null,
          city: p.city || null,
          language: p.language,
          chiefComplaint: p.complaint || null,
          hospital: submitted ? "Al-Amal Field Hospital" : null,
          status: p.status,
          priority: p.priority,
          specialties: p.specialties,
          isPatient: submitted ? p.age >= 16 : null,
          patientRelation: submitted && p.age < 16 ? "Parent" : null,
          genderPreference: submitted ? "No preference" : null,
          telegramChatId: p.telegram ? String(chat++) : null,
          missionId: mission.id,
          hasSubmittedInfo: submitted,
          triagedBy:
            p.specialties.length > 0
              ? {
                  firstName: staff.huda.firstName,
                  lastName: staff.huda.lastName,
                  email: staff.huda.email,
                }
              : undefined,
          careTeam: p.lead
            ? [
                {
                  userId: staff[p.lead].id,
                  firstName: staff[p.lead].firstName,
                  lastName: staff[p.lead].lastName,
                  email: staff[p.lead].email,
                  role: "surgeon",
                  isLead: true,
                },
              ]
            : [],
          createdById: p.telegram ? null : staff.huda.id,
          createdAt: created,
          updatedAt: created,
        })
        .returning();
      patients.push(row);

      // History as list rows; the service fills the old text columns from them.
      const told = [...(p.history ?? [])];
      if (submitted && !told.some((h) => h.kind === "allergy")) {
        told.push({
          kind: "allergy",
          text: NO_KNOWN_ALLERGIES.text,
          codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
          code: NO_KNOWN_ALLERGIES.code,
          codeDisplay: NO_KNOWN_ALLERGIES.codeDisplay,
        });
      }
      if (told.length > 0) {
        await createListItems(
          db,
          row.id,
          told,
          p.telegram ? { source: "patient" } : { source: "clinician", user: { id: staff.huda.id } },
        );
      }
      if (p.recorded) {
        await createListItems(db, row.id, p.recorded.items, {
          source: "clinician",
          user: { id: staff[p.recorded.by].id },
        });
      }
      if (told.length > 0 || p.recorded) {
        // Keep the seeded edit time (the service stamps the patient when it rewrites the columns).
        await db.update(t.patients).set({ updatedAt: created }).where(eq(t.patients.id, row.id));
      }

      if (p.lead) {
        await db.insert(t.patientCareTeam).values({
          patientId: row.id,
          userId: staff[p.lead].id,
          role: "surgeon",
          isLead: true,
          assignedBy: staff.huda.id,
          assignedAt: daysAgo(5),
        });
      }
    }
    const byName = (first: string) =>
      patients.find((p) => p.firstName === first)!;

    // Extra care-team members, and one patient with two lead surgeons (admin conflict queue).
    await db.insert(t.patientCareTeam).values([
      {
        patientId: byName("Mahmoud").id,
        userId: staff.sara.id,
        role: "consulting",
        isLead: false,
        assignedBy: staff.omar.id,
      },
      {
        patientId: byName("Gul").id,
        userId: staff.huda.id,
        role: "triage",
        isLead: false,
        assignedBy: staff.huda.id,
      },
      {
        patientId: byName("Samir").id,
        userId: staff.omar.id,
        role: "surgeon",
        isLead: true,
        assignedBy: staff.omar.id,
      },
    ]);
    await db.insert(t.careTeamConflicts).values({
      patientId: byName("Samir").id,
      conflictingUserIds: [staff.james.id, staff.omar.id],
      status: "unresolved",
    });

    // ── Notes ────────────────────────────────────────────────────────────────
    type NoteInsert = typeof t.notes.$inferInsert;
    const noteRows: Array<{
      note: NoteInsert;
      author: string;
      edits: Array<"created" | "updated" | "published">;
    }> = [
      {
        author: "huda",
        edits: ["created", "published"],
        note: {
          patientId: byName("Mahmoud").id,
          email: staff.huda.email,
          noteType: "triage",
          date: daysAgo(6),
          content: {
            triageDetails:
              "Fell from a ladder 10 days ago. Closed fracture on X-ray from local clinic. Neurovascularly intact per patient photos. Needs ortho trauma review this week.",
          },
          draft: false,
        },
      },
      {
        author: "omar",
        edits: ["created", "updated", "published"],
        note: {
          patientId: byName("Mahmoud").id,
          email: staff.omar.email,
          noteType: "subjective",
          date: daysAgo(4),
          content: {
            subjective: "Pain 7/10 on weight bearing, using crutches.",
            objective:
              "Swelling over mid-shaft right tibia, skin intact, distal pulses present.",
            assessment: "Closed mid-shaft tibia fracture, displaced.",
            plan: "Intramedullary nailing on the mission's day 3 list. Pre-op bloods.",
            icd10Codes: [
              {
                code: "S82.201A",
                description:
                  "Fracture of shaft of right tibia, initial encounter",
              },
            ],
          },
          draft: false,
        },
      },
      {
        author: "youssef",
        edits: ["created", "published"],
        note: {
          patientId: byName("Zahra").id,
          email: staff.youssef.email,
          noteType: "procedure",
          date: daysAgo(1),
          content: {
            attendingPhysician: name("youssef"),
            procedureName: "L4-L5 microdiscectomy",
            diagnosis: "L4-L5 disc herniation with left L5 radiculopathy",
            cptCodes: [
              {
                code: "63030",
                description:
                  "Laminotomy with decompression, lumbar, one interspace",
              },
            ],
            notes: "Uncomplicated. Minimal blood loss.",
            plan: "Mobilise tomorrow. Review leg numbness at 2 weeks.",
          },
          draft: false,
        },
      },
      {
        author: "james",
        edits: ["created"],
        note: {
          patientId: byName("Rania").id,
          email: staff.james.email,
          noteType: "blank",
          date: daysAgo(0, 3),
          content: {
            noteField:
              "Cleared by anaesthesia. Discuss implant size with team before listing.",
          },
          draft: true,
        },
      },
      {
        author: "omar",
        edits: ["created", "published"],
        note: {
          patientId: byName("Gul").id,
          email: staff.omar.email,
          noteType: "procedure",
          date: daysAgo(2),
          content: {
            attendingPhysician: name("omar"),
            procedureName: "Tendon transfer, right forearm",
            diagnosis: "Malunion and tendon loss after gunshot wound",
            notes: "Debridement and transfer completed.",
            plan: "Splint 4 weeks, hand therapy referral.",
          },
          draft: false,
        },
      },
    ];
    for (const n of noteRows) {
      const author = staff[n.author];
      const [note] = await db
        .insert(t.notes)
        .values({
          ...n.note,
          authorId: author.id,
          authorName: name(n.author),
          attendingPhysicianId:
            author.accountType === "Doctor" ? author.id : null,
          attendingPhysicianName:
            author.accountType === "Doctor" ? name(n.author) : null,
          lastEditorId: author.id,
          lastEditorName: name(n.author),
          lastEditorAccountType: author.accountType,
          createdAt: n.note.date as Date,
          updatedAt: n.note.date as Date,
        })
        .returning();
      for (const [k, editType] of n.edits.entries()) {
        await db.insert(t.noteEdits).values({
          noteId: note.id,
          editorId: author.id,
          editorName: name(n.author),
          editorAccountType: author.accountType,
          editorCareTeamRole:
            author.accountType === "Doctor" ? "surgeon" : "triage",
          editType,
          contentSnapshot: n.note.content,
          createdAt: new Date((n.note.date as Date).getTime() + k * 600_000),
        });
      }
    }

    // ── Visits, vitals and labs (OpenEMR plan, Phase 4) ─────────────────────
    // Mahmoud: a fracture clinic visit with a full set of vitals (BP, height and weight, so BMI
    // shows) and a pre-op visit with vitals and the pre-op labs. His SOAP note sits in the first.
    const mahmoud = byName("Mahmoud");
    const omarUser = { id: staff.omar.id };
    const vital = (
      key: keyof typeof V.VITAL_SIGNS,
      at: Date,
      value: number | null,
      extra: Partial<import("@firstline/shared/visits").ObservationInput> = {},
    ): import("@firstline/shared/visits").ObservationInput => {
      const def = V.VITAL_SIGNS[key];
      return {
        category: "vital_signs",
        codeSystem: V.LOINC_SYSTEM,
        code: def.code,
        codeDisplay: def.display,
        text: def.label,
        valueNum: value,
        unit: def.units[0].ucum,
        effectiveAt: at.toISOString(),
        ...extra,
      };
    };
    const bloodPressure = (at: Date, systolic: number, diastolic: number) => {
      const [sys, dia] = V.VITAL_SIGNS.blood_pressure.components!;
      return vital("blood_pressure", at, null, {
        components: [
          { code: sys.code, value: systolic, unit: sys.unit.ucum },
          { code: dia.code, value: diastolic, unit: dia.unit.ucum },
        ],
      });
    };
    const labResult = (
      key: import("@firstline/shared/visits").LabKey,
      at: Date,
      value: number | string,
      range: string | null = null,
    ): import("@firstline/shared/visits").ObservationInput => {
      const def = V.labByKey(key);
      return {
        category: "laboratory",
        codeSystem: V.LOINC_SYSTEM,
        code: def.code,
        codeDisplay: def.display,
        text: def.label,
        ...(typeof value === "number"
          ? { valueNum: value, unit: def.unit }
          : { valueText: value }),
        referenceRangeText: range,
        effectiveAt: at.toISOString(),
      };
    };

    const clinicAt = daysAgo(4, 1);
    const clinicVisit = await visits.createEncounter(
      db,
      mahmoud.id,
      {
        class: "AMB",
        status: "finished",
        startAt: clinicAt.toISOString(),
        endAt: new Date(clinicAt.getTime() + 30 * 60_000).toISOString(),
        reasonText: "Fracture clinic review, right tibia",
        missionId: mission.id,
      },
      omarUser,
    );
    const vitalsAt = new Date(clinicAt.getTime() + 5 * 60_000);
    await visits.createObservations(
      db,
      mahmoud.id,
      {
        items: [
          vital("temperature", vitalsAt, 36.8, { encounterId: clinicVisit.id }),
          vital("heart_rate", vitalsAt, 84, { encounterId: clinicVisit.id }),
          vital("respiratory_rate", vitalsAt, 16, { encounterId: clinicVisit.id }),
          { ...bloodPressure(vitalsAt, 128, 82), encounterId: clinicVisit.id },
          vital("oxygen_saturation", vitalsAt, 98, { encounterId: clinicVisit.id }),
          vital("height", vitalsAt, 176, { encounterId: clinicVisit.id }),
          vital("weight", vitalsAt, 81.5, { encounterId: clinicVisit.id }),
        ],
      },
      omarUser,
    );
    await db
      .update(t.notes)
      .set({ encounterId: clinicVisit.id })
      .where(
        and(
          eq(t.notes.patientId, mahmoud.id),
          eq(t.notes.noteType, "subjective"),
        ),
      );

    const preOpAt = daysAgo(1, 3);
    const preOpVisit = await visits.createEncounter(
      db,
      mahmoud.id,
      {
        class: "AMB",
        status: "finished",
        startAt: preOpAt.toISOString(),
        endAt: new Date(preOpAt.getTime() + 45 * 60_000).toISOString(),
        reasonText: "Pre-op assessment for intramedullary nailing",
        missionId: mission.id,
      },
      omarUser,
    );
    const preOpVitalsAt = new Date(preOpAt.getTime() + 10 * 60_000);
    const labsAt = new Date(preOpAt.getTime() + 40 * 60_000);
    const inPreOp = { encounterId: preOpVisit.id };
    await visits.createObservations(
      db,
      mahmoud.id,
      {
        items: [
          vital("temperature", preOpVitalsAt, 37.1, inPreOp),
          vital("heart_rate", preOpVitalsAt, 78, inPreOp),
          { ...bloodPressure(preOpVitalsAt, 124, 80), ...inPreOp },
          { ...labResult("hba1c", labsAt, 5.4, "4.0-5.6"), ...inPreOp },
          { ...labResult("hemoglobin", labsAt, 13.9, "13.5-17.5"), ...inPreOp },
          { ...labResult("wbc", labsAt, 7.2, "4.5-11.0"), ...inPreOp },
          { ...labResult("platelets", labsAt, 265, "150-400"), ...inPreOp },
          { ...labResult("inr", labsAt, 1.0, "0.8-1.2"), ...inPreOp },
          { ...labResult("type_and_screen", labsAt, "O positive, antibody screen negative"), ...inPreOp },
          { ...labResult("covid_test", labsAt, "Negative"), ...inPreOp },
        ],
      },
      omarUser,
    );

    // ── Medications ──────────────────────────────────────────────────────────
    const medFor = (
      p: (typeof patients)[number],
      drKey: string,
      meds: Array<[string, string, string, string, string]>,
      daysBack: number,
      validated = false,
    ) => ({
      oid: `MO-${p.id.slice(0, 6).toUpperCase()}`,
      doctorSpecialty: staff[drKey].doctorSpecialty?.[0] ?? "",
      prescribingDr: name(drKey),
      drEmail: staff[drKey].email,
      drId: staff[drKey].id,
      orderDate: daysAgo(daysBack),
      patientName: `${p.firstName} ${p.lastName}`,
      patientPhone:
        `${p.phone?.countryCode ?? ""} ${p.phone?.phoneNumber ?? ""}`.trim(),
      patientCity: p.city ?? "",
      patientCountry: p.country ?? "",
      patientId: p.id,
      validated,
      medications: meds.map(
        ([diagnosis, medication, dosage, frequency, quantity], idx) => ({
          _id: `${idx + 1}`,
          diagnosis,
          medication,
          dosage,
          frequency,
          quantity,
        }),
      ),
    });
    await db.insert(t.medOrders).values([
      medFor(
        byName("Mahmoud"),
        "omar",
        [
          ["Tibia fracture", "Enoxaparin", "40 mg", "Once daily", "14"],
          ["Post-op pain", "Paracetamol", "1 g", "Every 6 hours", "40"],
        ],
        2,
      ),
      medFor(
        byName("Gul"),
        "omar",
        [
          [
            "Wound infection prophylaxis",
            "Cefazolin",
            "1 g",
            "Every 8 hours",
            "9",
          ],
        ],
        2,
        true,
      ),
      medFor(
        byName("Samir"),
        "james",
        [
          [
            "Prosthetic joint infection",
            "Vancomycin",
            "15 mg/kg",
            "Every 12 hours",
            "28",
          ],
        ],
        1,
      ),
    ]);

    const rx = (
      p: (typeof patients)[number],
      drKey: string,
      status: "not reviewed" | "partially filled" | "declined" | "completed",
      daysBack: number,
      items: Array<[string, string, string, string]>,
      extra: Partial<typeof t.rxOrders.$inferInsert> = {},
    ) => ({
      patientId: p.id,
      rxOrderId: `RX-${p.id.slice(0, 4).toUpperCase()}${daysBack}`,
      doctorSpecialty: staff[drKey].doctorSpecialty?.[0] ?? null,
      prescribingDr: name(drKey),
      drEmail: staff[drKey].email,
      drId: staff[drKey].id,
      prescribedDate: daysAgo(daysBack),
      validTill: daysFromNow(30 - daysBack),
      city: p.city ?? "Amman",
      prescriptions: items.map(
        ([diagnosis, medication, dosage, frequency]) => ({
          diagnosis,
          medication,
          dosage,
          frequency,
        }),
      ),
      rxStatus: status,
      submitted: status !== "not reviewed",
      ...extra,
    });
    const rxRows = await db.insert(t.rxOrders).values([
      rx(
        byName("Layla"),
        "james",
        "completed",
        6,
        [
          ["Post-op pain", "Paracetamol", "1 g", "Every 6 hours"],
          ["DVT prophylaxis", "Rivaroxaban", "10 mg", "Once daily"],
        ],
        {
          rxDispenserName: "City Pharmacy (demo)",
          rxDispenserContact: "+962 6 000 0000",
        },
      ),
      rx(
        byName("Noor"),
        "omar",
        "partially filled",
        4,
        [
          ["Post-op pain", "Ibuprofen", "400 mg", "Every 8 hours"],
          ["Post-op pain", "Tramadol", "50 mg", "As needed"],
        ],
        {
          rxDispenserName: "Al-Shifa Pharmacy (demo)",
          partialRxNotes: "Tramadol out of stock.",
        },
      ),
      // Three drugs: three item rows; tied to the pre-op visit.
      rx(
        byName("Mahmoud"),
        "omar",
        "not reviewed",
        1,
        [
          ["Tibia fracture", "Paracetamol", "1 g", "Every 6 hours"],
          ["DVT prophylaxis", "Enoxaparin", "40 mg", "Once daily"],
          ["Gastric protection", "Omeprazole", "20 mg", "Once daily"],
        ],
        { encounterId: preOpVisit.id },
      ),
    ]).returning();
    // One row per prescribed drug, as every prescription write does (lib/rx/items.ts).
    for (const order of rxRows) await writeRxItems(db, order);

    // ── Telegram threads and messages ────────────────────────────────────────
    type Msg = [
      sender: string,
      text: string,
      hoursAgo: number,
      translated?: string,
    ];
    const threads: Record<string, Msg[]> = {
      Mahmoud: [
        [
          "patient",
          "السلام عليكم، رجلي ما زالت منتفخة ولا أستطيع المشي",
          30,
          "Hello, my leg is still swollen and I can't walk",
        ],
        [
          "huda",
          "Thank you Mahmoud. Please send a photo of your leg and your X-ray.",
          29,
        ],
        ["patient", "شكرا، أرسلت الصور", 28, "Thanks, I sent the pictures"],
        [
          "omar",
          "Your surgery is planned for Thursday at Al-Amal Field Hospital. Please don't eat after midnight.",
          5,
        ],
        ["patient", "THANKS", 4],
      ],
      Rania: [
        ["patient", "When is my appointment?", 50],
        [
          "james",
          "Your pre-op check is tomorrow at 9:00. Bring your diabetes medicines.",
          48,
        ],
      ],
      Zahra: [
        ["patient", "درد پایم کمتر شده", 20, "The pain in my leg is less"],
        ["youssef", "Good news. Keep walking short distances every day.", 18],
      ],
      Gul: [
        ["patient", "زما لاس ښه دی، مننه", 12, "My hand is good, thank you"],
      ],
      Yusuf: [
        [
          "patient",
          "Hi, I hurt my knee playing football. Can a doctor see me?",
          3,
        ],
      ],
      Mariam: [
        [
          "patient",
          "ابنتي عمرها ست سنوات وكوعها مكسور منذ شهرين",
          2,
          "My daughter is six and her elbow has been broken for two months",
        ],
      ],
      Daniel: [["patient", "Gracias por la ayuda", 26, "Thanks for the help"]],
    };
    for (const p of patients.filter((x) => x.telegramChatId)) {
      const msgs = threads[p.firstName ?? ""] ?? [];
      const unread =
        msgs.length && msgs[msgs.length - 1][0] === "patient" ? 1 : 0;
      const [thread] = await db
        .insert(t.telegramThreads)
        .values({
          chatId: p.telegramChatId!,
          patientId: p.id,
          participants: [],
          unreadCount: unread,
          status: p.status === "Post-Op / Discharged" ? "archived" : "active",
          createdAt: p.createdAt,
          updatedAt: msgs.length
            ? daysAgo(0, msgs[msgs.length - 1][2])
            : p.createdAt,
        })
        .returning();
      // The app writes both the telegram_messages table and the thread's JSON
      // copy (still what the web chart reads), so the seed does the same.
      const copies: NonNullable<
        typeof t.telegramThreads.$inferInsert.messages
      > = [];
      for (const [sender, text, hoursAgo, translated] of msgs) {
        const isPatient = sender === "patient";
        const message = {
          id: randomUUID(),
          text,
          sender: isPatient ? "patient" : name(sender),
          senderId: isPatient ? p.telegramChatId : staff[sender].id,
          timestamp: daysAgo(0, hoursAgo),
          type: "text" as const,
          translatedText: translated,
          isTranslated: Boolean(translated),
        };
        await db.insert(t.telegramMessages).values({
          ...message,
          threadId: thread.id,
          translatedText: translated ?? null,
          createdAt: message.timestamp,
        });
        copies.push(message);
      }
      if (copies.length) {
        await db
          .update(t.telegramThreads)
          .set({ messages: copies })
          .where(eq(t.telegramThreads.id, thread.id));
      }
    }

    // Intake form link for the Telegram patient who hasn't filled it in yet.
    const newcomer = patients.find((p) => !p.hasSubmittedInfo)!;
    await db.insert(t.telegramIntakeTokens).values({
      token: "demo-intake-token",
      patientId: newcomer.id,
      telegramChatId: newcomer.telegramChatId!,
      expiresAt: daysFromNow(7),
      isValid: true,
    });
    await db.insert(t.patientIntakes).values({
      mode: "default",
      intakeMessage:
        "Welcome to the Amman Orthopedic Mission. Please fill in the short form below so our team can review your case.",
      confirmationMessage:
        "Thank you. Our triage team will contact you here on Telegram.",
      updatedBy: staff.amira.id,
    });

    // ── Video calls ──────────────────────────────────────────────────────────
    // Each call gets its video visit, as video-call start and the webhook make them: Rania's
    // finished call (with its transcript tied to the visit), Zahra's missed one (cancelled).
    const callRows = await db.insert(t.videoCallSessions).values([
      {
        patientId: byName("Rania").id,
        roomName: "demo-room-rania",
        startedById: staff.james.id,
        inviteToken: "demo-call-token-1",
        expiresAt: daysAgo(2),
        startedAt: daysAgo(2, 1),
        patientJoinedAt: daysAgo(2, 1),
        endedAt: daysAgo(2, 0.8),
        durationSeconds: 640,
        status: "completed",
        endedReason: "staff_ended",
        photoConsentAt: daysAgo(2, 1),
        photoConsentById: staff.james.id,
      },
      {
        patientId: byName("Zahra").id,
        roomName: "demo-room-zahra",
        startedById: staff.youssef.id,
        inviteToken: "demo-call-token-2",
        expiresAt: daysAgo(1),
        startedAt: daysAgo(1, 2),
        status: "missed",
        endedReason: "patient_no_show",
      },
    ]).returning();
    for (const call of callRows) {
      await visits.createVisitForCall(db, { ...call, createdAt: call.startedAt ?? call.createdAt });
      await visits.syncVisitWithCall(db, call);
    }
    const raniaCall = callRows.find((c) => c.roomName === "demo-room-rania")!;
    const raniaVisitId = await visits.encounterIdForCall(db, raniaCall.patientId, raniaCall.id);
    const transcript = {
      videoCallSessionId: raniaCall.id,
      callStartedAt: raniaCall.startedAt!.toISOString(),
      durationSeconds: raniaCall.durationSeconds,
      mode: "post_call" as const,
      doctorLocale: "en-US",
      patientLocale: "en-US",
      languageSupported: true,
      engine: "demo-seed",
      droppedFrames: 0,
      segments: [
        { speaker: "doctor" as const, text: "Good morning Rania, how is the knee today?", startMs: 4000, endMs: 7000 },
        { speaker: "patient" as const, text: "Better. It still hurts on the stairs.", startMs: 8000, endMs: 11000 },
        { speaker: "doctor" as const, text: "Keep the exercises going. Bring your blood sugar readings tomorrow.", startMs: 12000, endMs: 17000 },
      ],
    };
    const [transcriptNote] = await db
      .insert(t.notes)
      .values({
        patientId: raniaCall.patientId,
        email: staff.james.email,
        noteType: "patient_call",
        date: raniaCall.endedAt ?? daysAgo(2),
        authorId: staff.james.id,
        authorName: name("james"),
        attendingPhysicianId: staff.james.id,
        attendingPhysicianName: name("james"),
        content: transcript,
        // A machine transcript stays a draft until a clinician reads it.
        draft: true,
        encounterId: raniaVisitId,
        createdAt: raniaCall.endedAt ?? daysAgo(2),
        updatedAt: raniaCall.endedAt ?? daysAgo(2),
      })
      .returning();
    await db.insert(t.noteEdits).values({
      noteId: transcriptNote.id,
      editorId: staff.james.id,
      editorName: name("james"),
      editorAccountType: staff.james.accountType,
      editorCareTeamRole: "surgeon",
      editType: "created",
      contentSnapshot: transcript,
      createdAt: raniaCall.endedAt ?? daysAgo(2),
    });

    // ── Notifications ────────────────────────────────────────────────────────
    const notify = async (
      message: string,
      type: typeof t.notifications.$inferInsert.type,
      userKeys: string[],
      patient?: (typeof patients)[number],
      hoursAgo = 1,
    ) => {
      const [n] = await db
        .insert(t.notifications)
        .values({
          message,
          type,
          patientId: patient?.id,
          redirectTo: patient ? `/patient/${patient.id}` : undefined,
          createdAt: daysAgo(0, hoursAgo),
        })
        .returning();
      await db
        .insert(t.userNotifications)
        .values(
          userKeys.map((k, i) => ({
            userId: staff[k].id,
            notificationId: n.id,
            read: i % 2 === 1,
          })),
        );
    };
    await notify(
      "New patient registration: Yusuf Saad via Telegram",
      "patient_update",
      ["huda", "karim", "amira"],
      byName("Yusuf"),
      3,
    );
    await notify(
      "New patient registration: Mariam Haddad via Telegram",
      "patient_update",
      ["huda", "karim", "amira"],
      byName("Mariam"),
      2,
    );
    await notify(
      `New ${S.ONCOLOGY} patient: Fatima Noori. No doctors with this specialty yet.`,
      "specialty_no_doctors",
      ["amira", "omar"],
      byName("Fatima"),
      20,
    );
    await notify(
      `New ${S.TRAUMA} patient assigned: Mahmoud Qasem`,
      "patient_update",
      ["omar"],
      byName("Mahmoud"),
      26,
    );
    await notify(
      "New sign-up waiting for approval: Nadia Fares (Doctor)",
      "new_user_signup",
      ["amira", "omar"],
      undefined,
      6,
    );

    await db.insert(t.adminNotifications).values({
      senderId: staff.amira.id,
      message: "Surgery lists for day 3 are final",
      type: "announcement",
      description:
        "Please check your patients' pre-op status on the dashboard before 18:00.",
      createdAt: daysAgo(0, 8),
    });

    // ── Admin queues ─────────────────────────────────────────────────────────
    await db.insert(t.userProfileUpdateRequests).values({
      userId: staff.sara.id,
      fieldName: "doctorSpecialty",
      currentValue: staff.sara.doctorSpecialty,
      requestedValue: [S.FOOT_AND_ANKLE, S.SPORTS_ARTHROSCOPY],
      status: "pending",
      userEmail: staff.sara.email,
      userName: name("sara"),
    });
    await db.insert(t.userFeedback).values([
      {
        userId: staff.huda.id,
        category: "feature_request",
        title: "Filter dashboard by hospital",
        description:
          "During the mission we split patients between two hospitals. A hospital filter would help triage.",
        platform: "mobile",
        mobilePlatform: "ios",
        status: "open",
        appVersion: "1.0.130",
      },
      {
        userId: staff.omar.id,
        category: "offline_access",
        title: "Notes saved offline showed up after reconnecting",
        description:
          "Worked as expected in the theatre with no signal. Thanks!",
        platform: "mobile",
        mobilePlatform: "ios",
        status: "resolved",
        reviewedBy: staff.amira.id,
        reviewedAt: daysAgo(1),
      },
    ]);

    // ── Staff Telegram bot ───────────────────────────────────────────────────
    // A made-up bot, a few connected staff and recent deliveries, so the admin
    // section and profile card have something to show. No bot actually runs:
    // with no notifications server, the section shows "Not running" after
    // two minutes and nothing is sent.
    const DEMO_BOT_ID = 7000000001;
    await db.insert(t.staffBotSettings).values({
      id: 1,
      enabled: true,
      mode: "bot_only",
      detailLevel: "minimal",
      quietHoursBehavior: "drop",
      orgDisplayName: "Demo Clinic",
      botId: DEMO_BOT_ID,
      botUsername: "demo_staff_bot",
      botTokenHint: "70…Qk",
      botHeartbeatAt: new Date(),
      updatedBy: staff.amira.id,
    });
    const tgLinks: Array<[string, number, string, string, "active" | "paused" | "blocked"]> = [
      ["amira", 9100001, "amira_h", "Amira", "active"],
      ["omar", 9100002, "omar.k", "Omar", "active"],
      ["sara", 9100003, "sara_n", "Sara", "paused"],
      ["huda", 9100004, "huda_t", "Huda", "blocked"],
    ];
    await db.insert(t.staffBotLinks).values(
      tgLinks.map(([key, tgId, username, first, status]) => ({
        userId: staff[key].id,
        telegramUserId: tgId,
        chatId: tgId,
        telegramUsername: username,
        telegramFirstName: first,
        botId: DEMO_BOT_ID,
        status,
        confirmedAt: daysAgo(14),
        lastDeliveryAt: status === "blocked" ? daysAgo(3) : daysAgo(0, 2),
        lastError: status === "blocked" ? "Forbidden: bot was blocked by the user" : null,
        lastErrorAt: status === "blocked" ? daysAgo(2) : null,
      })),
    );
    const delivery = (
      key: string,
      kind: string,
      hoursAgo: number,
      status: "sent" | "dropped" | "failed",
      extra: { dropReason?: string; lastError?: string; attempts?: number } = {},
    ) => ({
      userId: staff[key].id,
      kind,
      status,
      attempts: extra.attempts ?? (status === "dropped" ? 0 : 1),
      dropReason: extra.dropReason ?? null,
      lastError: extra.lastError ?? null,
      chatId: tgLinks.find(([k]) => k === key)?.[1] ?? null,
      createdAt: daysAgo(0, hoursAgo),
      sentAt: status === "sent" ? daysAgo(0, hoursAgo) : null,
      expiresAt: daysAgo(0, hoursAgo - 24),
      priority: kind === "admin_notification" ? 2 : 1,
    });
    await db.insert(t.notificationDeliveries).values([
      delivery("amira", "admin_notification", 8, "sent"),
      delivery("omar", "admin_notification", 8, "sent"),
      delivery("sara", "admin_notification", 8, "dropped", { dropReason: "paused" }),
      delivery("omar", "patient_update", 5, "sent"),
      delivery("amira", "patient_message", 3, "sent", { attempts: 2 }),
      delivery("omar", "patient_message", 3, "dropped", { dropReason: "quiet_hours" }),
      delivery("huda", "internal_message", 50, "failed", {
        lastError: "Forbidden: bot was blocked by the user",
      }),
      delivery("amira", "internal_message", 2, "sent"),
    ]);

    console.log("✔ Demo data seeded.");
    console.log(
      `  ${staffSeed.length} staff accounts (password: ${process.env.DEMO_PASSWORD ? "$DEMO_PASSWORD" : DEMO_PASSWORD}):`,
    );
    for (const s of staffSeed) {
      const role = `${s.accountType}${s.admin ? " + admin" : ""}`;
      const state =
        s.authorized === null
          ? " (pending approval)"
          : s.authorized === false
            ? " (denied)"
            : "";
      console.log(`    ${s.key}@${DEMO_DOMAIN}  ${role}${state}`);
    }
    console.log(`  ${patients.length} patients, mission "${mission.name}"`);
    console.log("  Intake form: /telegram-patient/demo-intake-token");
  });
  process.exit(0);
}

main().catch((error) => {
  console.error("✖ Seeding failed:", error);
  process.exit(1);
});
