// Docs: https://docs.firstline.care/admin/modules/
// apps/web/lib/moduleSwitches.ts
//
// Admin → Modules on the server (docs/features/org-modules/README.md, Phase 1, D2, D3, D18):
// the list an admin sees, switching one module, and applying a preset. The reads every screen
// and route make ("is surgery on?") stay in lib/modules.ts; this file only serves the admin
// section and writes `org_modules`.
//
// A switch is recorded with who made it and when (the name is a snapshot), like the Beta
// switches. A preset fills in module switches, specialty fields in use (only fields this server
// has), the work style and the suggested word for "mission", and remembers which preset it was
// (`organization_profile.module_preset`). It never deletes anything, never touches what people
// and patients hold, and leaves the anesthesia record's Beta switch to Beta features.

import { and, eq, inArray, ne } from "drizzle-orm";
import {
  MODULES,
  isModulePresetKey,
  modulesFromSwitches,
  presetPlan,
  type ModuleKey,
  type ModulePresetKey,
  type ModuleSwitchState,
  type ModulesAdminResponse,
  type ModulesSpecialtyField,
  type OrgModule,
} from "@firstline/shared/modules";
import { missionWordOr, workStyleOr } from "@firstline/shared/org";
import { db } from "@/db";
import { orgModules, organizationProfile, specialtyFields, users } from "@/db/schema";
import { listBetaFeatures } from "@/lib/betaFeatures";
import { orgModuleRowId } from "@/lib/orgModuleRowId";
import { PROFILE_ID, invalidateOrgProfile } from "@/lib/org/profile";
import { writeOrgProfile } from "@/lib/org/profileWrite";
import { UNSORTED_FIELD_KEY } from "@/lib/specialties/builtin";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Reader = typeof db | Tx;

/** "Amira Haddad", or the e-mail when the account has no name; null for an unknown account. */
async function nameOf(reader: Reader, userId: string): Promise<string | null> {
  const [user] = await reader
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : null;
}

/** The specialty fields this server has, in their order, without `unsorted`. */
async function readSpecialtyFields(reader: Reader): Promise<ModulesSpecialtyField[]> {
  const rows = await reader
    .select({ key: specialtyFields.key, name: specialtyFields.name, inUse: specialtyFields.inUse, sort: specialtyFields.sort })
    .from(specialtyFields)
    .where(ne(specialtyFields.key, UNSORTED_FIELD_KEY))
    .orderBy(specialtyFields.sort, specialtyFields.key);
  return rows.map(({ key, name, inUse }) => ({ key, name, inUse }));
}

/** The module switches, the preset and the settings a preset fills in, for the admin section. */
export async function listModules(reader: Reader = db): Promise<ModulesAdminResponse> {
  const [rows, beta, profileRows, fields] = await Promise.all([
    reader.select().from(orgModules),
    listBetaFeatures(),
    reader
      .select({
        modulePreset: organizationProfile.modulePreset,
        workStyle: organizationProfile.workStyle,
        missionWord: organizationProfile.missionWord,
      })
      .from(organizationProfile)
      .where(eq(organizationProfile.id, PROFILE_ID))
      .limit(1),
    readSpecialtyFields(reader),
  ]);
  const betaOn = beta.filter((f) => f.enabled).map((f) => f.key as string);
  const on = modulesFromSwitches(rows, betaOn);
  const modules: ModuleSwitchState[] = (MODULES as readonly OrgModule[]).map((m) => {
    // A Beta module shows its Beta switch, with who moved that one.
    const row = m.beta ? null : rows.find((r) => r.key === m.key);
    const flag = m.beta ? beta.find((f) => f.key === m.key) : undefined;
    return {
      key: m.key as ModuleKey,
      title: m.title,
      description: m.description,
      beta: m.beta,
      requires: m.requires,
      defaultOn: m.defaultOn,
      enabled: m.beta ? flag?.enabled === true : row ? row.enabled : m.defaultOn,
      on: on.includes(m.key as ModuleKey),
      changedAt: m.beta ? (flag?.changedAt ?? null) : row ? row.changedAt.toISOString() : null,
      changedById: m.beta ? (flag?.changedById ?? null) : (row?.changedById ?? null),
      changedByName: m.beta ? (flag?.changedByName ?? null) : (row?.changedByName ?? null),
    };
  });
  const profile = profileRows[0];
  return {
    modules,
    preset: isModulePresetKey(profile?.modulePreset) ? profile!.modulePreset : null,
    workStyle: workStyleOr(profile?.workStyle),
    missionWord: missionWordOr(profile?.missionWord),
    specialtyFields: fields,
  };
}

/**
 * Writes one module's switch with who and when, unless it already reads that way: a row in the
 * same state, or no row and the default is that state, changes nothing (the record of who
 * switched it last stays).
 */
async function writeSwitch(
  tx: Tx,
  key: ModuleKey,
  enabled: boolean,
  who: { id: string; name: string | null },
  now: Date,
  options: { recordDefault: boolean },
): Promise<void> {
  const [current] = await tx
    .select({ enabled: orgModules.enabled })
    .from(orgModules)
    .where(eq(orgModules.key, key))
    .for("update")
    .limit(1);
  if (current && current.enabled === enabled) return;
  const m = MODULES.find((x) => x.key === key)!;
  if (!current && m.defaultOn === enabled && !options.recordDefault) return;
  await tx
    .insert(orgModules)
    .values({ key, id: orgModuleRowId(key), enabled, changedById: who.id, changedByName: who.name, changedAt: now })
    .onConflictDoUpdate({
      target: orgModules.key,
      set: { enabled, changedById: who.id, changedByName: who.name, changedAt: now },
    });
}

/** Switches one module (with its own switch) on or off for everyone. */
export async function setModule(key: ModuleKey, enabled: boolean, userId: string): Promise<ModulesAdminResponse> {
  await db.transaction(async (tx) => {
    const who = { id: userId, name: await nameOf(tx, userId) };
    await writeSwitch(tx, key, enabled, who, new Date(), { recordDefault: false });
  });
  return listModules();
}

/**
 * Applies a preset (D3, D18). Every module switch the preset names is written when it differs,
 * or when nobody had switched it yet (so the list says who chose it); specialty fields the
 * preset names are marked in use or not in use when this server has them; the work style, the
 * suggested word and the preset itself are saved on the profile. One transaction.
 */
export async function applyPreset(preset: ModulePresetKey, userId: string): Promise<ModulesAdminResponse> {
  await db.transaction(async (tx) => {
    const who = { id: userId, name: await nameOf(tx, userId) };
    const now = new Date();
    const [fields, profileRows] = await Promise.all([
      readSpecialtyFields(tx),
      tx
        .select({ missionWord: organizationProfile.missionWord })
        .from(organizationProfile)
        .where(eq(organizationProfile.id, PROFILE_ID))
        .limit(1),
    ]);
    const plan = presetPlan(preset, { specialtyFields: fields, missionWord: missionWordOr(profileRows[0]?.missionWord) });
    for (const s of plan.switches) {
      await writeSwitch(tx, s.key, s.enabled, who, now, { recordDefault: true });
    }
    if (plan.fieldsInUse.length > 0) {
      await tx
        .update(specialtyFields)
        .set({ inUse: true })
        .where(and(inArray(specialtyFields.key, plan.fieldsInUse), eq(specialtyFields.inUse, false)));
    }
    if (plan.fieldsNotInUse.length > 0) {
      await tx
        .update(specialtyFields)
        .set({ inUse: false })
        .where(and(inArray(specialtyFields.key, plan.fieldsNotInUse), eq(specialtyFields.inUse, true)));
    }
    await writeOrgProfile(
      tx,
      { modulePreset: preset, workStyle: plan.workStyle, missionWord: plan.missionWord },
      userId,
    );
  });
  // The cached profile carries the work style and the word.
  invalidateOrgProfile();
  return listModules();
}
