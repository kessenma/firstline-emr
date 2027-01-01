// lib/anesthesia-settings/team.ts
// The team block of a mission's Anesthesia settings page (round 2, plan D4): the mission's
// current members with their specialties, their markers on this mission and one line for their
// level, and the names on the mission's list of local staff.
//
// Who may read it: whoever may see the mission's Anesthesia settings (its current members and
// admins: seenMission in lib/anesthesia/leadStanding.ts). Anyone else gets null, which the route
// answers like a mission that does not exist.
//
// The level is a label and never a right. This file reads the kind of care provider and the
// stage an account states (provider_kinds.name, users.provider_kind_other,
// users.training_stage) and turns them into words with providerKindWords. It answers the words
// only: no key, no stage, nothing a rule could read. It decides nothing about anyone, and it is
// listed as a display-only reader in lib/providerKinds/label.guard.test.ts. It lives outside
// lib/anesthesia on purpose: the files there decide who may add to a record and never name a
// kind.
//
// Membership comes from the membership module, specialties from the specialties module. On a
// demo a visitor sees the seeded clinic and their own account, never another visitor's.
import { and, eq } from "drizzle-orm";
import { orderTeam, type MissionTeamMember, type MissionTeamResponse } from "@firstline/shared/anesthesia";
import { providerKindWords } from "@firstline/shared/user";
import { db } from "@/db";
import { providerKinds, users } from "@/db/schema";
import { seenMission, type Caller } from "@/lib/anesthesia/leadStanding";
import { demoVisitorFilter } from "@/lib/demo/visitorTargets";
import { memberOfMissionSql } from "@/lib/missions/membership";
import { profileImageUrl } from "@/lib/profile/imageUrl";
import { personSpecialtyNames } from "@/lib/specialties/read";

/** The team of a mission the caller may see, or null. An organization without missions has no team. */
export async function readMissionTeam(missionId: string | null, session: Caller): Promise<MissionTeamResponse | null> {
  const seen = await seenMission(db, missionId, session);
  if (!seen) return null;
  const { scope } = seen;
  const localStaff = scope.localStaff
    .filter((s) => s.active)
    .map((s) => ({ name: s.name, role: s.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (scope.missionId === null) return { team: [], localStaff };

  const rows = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      image: users.image,
      specialties: personSpecialtyNames(),
      kindName: providerKinds.name,
      kindOther: users.providerKindOther,
      stage: users.trainingStage,
    })
    .from(users)
    .leftJoin(providerKinds, eq(providerKinds.id, users.providerKindId))
    .where(and(memberOfMissionSql(users.id, scope.missionId), eq(users.authorized, true), await demoVisitorFilter(session.userId)));

  const team: MissionTeamMember[] = await Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      name: [r.firstName, r.lastName].filter(Boolean).join(" ").trim() || "Someone",
      image: await profileImageUrl(r.image),
      specialties: r.specialties ?? [],
      level: providerKindWords(r.kindName, r.stage, r.kindOther),
      markers: scope.roles.filter((m) => m.userId === r.id).map((m) => String(m.role)),
    })),
  );
  return { team: orderTeam(team), localStaff };
}
