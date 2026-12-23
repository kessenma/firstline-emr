// apps/web/lib/portal/notices/noticeTexts.ts
//
// Reads and saves the notice text settings (docs/features/patient-portal/contract.md → Staff
// side, GET/PUT /api/admin/portal/notice-texts): the choice and "based on" live on the
// organization's `portal_settings` row or the mission's `portal_mission_settings` row (null:
// the mission follows the organization), the admin's own texts in `portal_notice_texts` per
// scope ('org' or the mission id) and language. The tick reads every scope once per tick.
//
// Pure parts (which text a patient gets, checking a save) are in texts.ts.

import { and, eq, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { missions } from "@/db/schema/missions";
import { portalMissionSettings, portalNoticeTexts, portalSettings } from "@/db/schema/patientPortal";
import {
  toNoticeBoilerplate,
  toNoticeTextChoice,
  type PortalNoticeTextsBody,
} from "@firstline/shared/patient-portal";
import { isPatientLanguage, type PatientLanguage } from "@firstline/shared/org";
import type { MissionNoticeTextSetting, NoticeTextSetting, NoticeTextsPatch } from "./texts";

/** GET answer: the contract's body, plus for a mission whether it follows the organization. */
export interface NoticeTextsAnswer extends PortalNoticeTextsBody {
  scope: "org" | string;
  /** A mission without its own choice uses the organization's (shown as `organization`). */
  followsOrganization: boolean;
  organization: Pick<PortalNoticeTextsBody, "choice" | "basedOn" | "texts">;
}

function textsByLanguage(rows: { language: string; text: string }[]): Partial<Record<PatientLanguage, string>> {
  const out: Partial<Record<PatientLanguage, string>> = {};
  for (const row of rows) if (isPatientLanguage(row.language)) out[row.language] = row.text;
  return out;
}

async function orgSetting(): Promise<{ choice: PortalNoticeTextsBody["choice"]; basedOn: PortalNoticeTextsBody["basedOn"] }> {
  const [row] = await db
    .select({ choice: portalSettings.noticeChoice, basedOn: portalSettings.noticeBasedOn })
    .from(portalSettings)
    .where(eq(portalSettings.id, "org"))
    .limit(1);
  return { choice: toNoticeTextChoice(row?.choice), basedOn: toNoticeBoilerplate(row?.basedOn) };
}

async function scopeTexts(scopeKey: string) {
  return textsByLanguage(
    await db
      .select({ language: portalNoticeTexts.language, text: portalNoticeTexts.text })
      .from(portalNoticeTexts)
      .where(eq(portalNoticeTexts.scopeKey, scopeKey)),
  );
}

async function missionExists(missionId: string): Promise<boolean> {
  const [m] = await db.select({ id: missions.id }).from(missions).where(eq(missions.id, missionId)).limit(1);
  return Boolean(m);
}

/** The editor's view of one scope; null when the mission doesn't exist. */
export async function readNoticeTexts(scope: "org" | string): Promise<NoticeTextsAnswer | null> {
  const setting = await orgSetting();
  const orgTexts = await scopeTexts("org");
  const organization = { ...setting, texts: orgTexts };
  if (scope === "org") {
    return { scope, ...setting, texts: orgTexts, followsOrganization: false, organization };
  }
  if (!(await missionExists(scope))) return null;
  const [row] = await db
    .select({ choice: portalMissionSettings.noticeChoice, basedOn: portalMissionSettings.noticeBasedOn })
    .from(portalMissionSettings)
    .where(eq(portalMissionSettings.missionId, scope))
    .limit(1);
  const own = row?.choice ? toNoticeTextChoice(row.choice) : null;
  return {
    scope,
    choice: own ?? setting.choice,
    basedOn: own ? toNoticeBoilerplate(row?.basedOn) : setting.basedOn,
    texts: await scopeTexts(scope),
    followsOrganization: own === null,
    organization,
  };
}

/** Saves one scope's choice and, when sent, its texts (replacing every language). Null: no such mission. */
export async function saveNoticeTexts(
  scope: "org" | string,
  patch: NoticeTextsPatch,
  userId: string | null,
): Promise<NoticeTextsAnswer | null> {
  const saved = await db.transaction(async (tx) => {
    const now = new Date();
    if (scope === "org") {
      const set = { noticeChoice: patch.choice ?? "plain", noticeBasedOn: patch.basedOn, updatedBy: userId, updatedAt: now };
      await tx.insert(portalSettings).values({ id: "org", ...set }).onConflictDoUpdate({ target: portalSettings.id, set });
    } else {
      const [m] = await tx.select({ id: missions.id }).from(missions).where(eq(missions.id, scope)).for("update");
      if (!m) return false;
      const set = { noticeChoice: patch.choice, noticeBasedOn: patch.choice === null ? null : patch.basedOn, updatedBy: userId, updatedAt: now };
      await tx
        .insert(portalMissionSettings)
        .values({ missionId: scope, ...set })
        .onConflictDoUpdate({ target: portalMissionSettings.missionId, set });
    }
    if (patch.texts !== undefined) {
      const languages = Object.keys(patch.texts) as PatientLanguage[];
      await tx
        .delete(portalNoticeTexts)
        .where(
          languages.length > 0
            ? and(eq(portalNoticeTexts.scopeKey, scope), notInArray(portalNoticeTexts.language, languages))
            : eq(portalNoticeTexts.scopeKey, scope),
        );
      for (const language of languages) {
        const text = patch.texts[language]!;
        await tx
          .insert(portalNoticeTexts)
          .values({ scopeKey: scope, language, text, updatedBy: userId, updatedAt: now })
          .onConflictDoUpdate({
            target: [portalNoticeTexts.scopeKey, portalNoticeTexts.language],
            set: { text, updatedBy: userId, updatedAt: now },
          });
      }
    }
    return true;
  });
  return saved ? readNoticeTexts(scope) : null;
}

/** Every scope's setting, read once per tick: the organization's and each mission's own. */
export interface NoticeTextSettings {
  org: NoticeTextSetting;
  missions: Map<string, MissionNoticeTextSetting>;
}

export async function loadNoticeTextSettings(): Promise<NoticeTextSettings> {
  const organization = await orgSetting();
  const rows = await db.select().from(portalNoticeTexts);
  const texts = new Map<string, { language: string; text: string }[]>();
  for (const r of rows) texts.set(r.scopeKey, [...(texts.get(r.scopeKey) ?? []), r]);
  const missionRows = await db
    .select({ missionId: portalMissionSettings.missionId, choice: portalMissionSettings.noticeChoice, basedOn: portalMissionSettings.noticeBasedOn })
    .from(portalMissionSettings);
  const missionsMap = new Map<string, MissionNoticeTextSetting>();
  for (const m of missionRows) {
    missionsMap.set(m.missionId, {
      choice: m.choice ? toNoticeTextChoice(m.choice) : null,
      basedOn: toNoticeBoilerplate(m.basedOn),
      texts: textsByLanguage(texts.get(m.missionId) ?? []),
    });
  }
  return {
    org: { choice: organization.choice, basedOn: organization.basedOn, texts: textsByLanguage(texts.get("org") ?? []) },
    missions: missionsMap,
  };
}
