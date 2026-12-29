// apps/mobile/src/utils/missionMembership.ts
//
// Who belongs to which mission, from the synced `team_members` rows (round 2 of My cases;
// docs/features/programs/README.md PRG9). The phone no longer reads the old `users.missions`
// copy: the server still writes it for installed builds that read it, and drops it later.
// Pure, so it is tested without a database (utils/__tests__/missionMembership.test.ts).

/** One synced `team_members` row, as SQLite hands it back. */
export type TeamMemberRaw = Record<string, unknown>;

/** The query every reader uses: current mission memberships only. */
export const MISSION_MEMBERS_SQL =
  "SELECT mission_id, user_id, kind, left_at FROM team_members WHERE left_at IS NULL AND (kind IS NULL OR kind = 'mission')";

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

/**
 * The missions each account is a current member of: one entry per account, mission ids in the
 * order the rows came, each once. Rows that left, of another kind, or without ids are skipped.
 */
export function membershipByUser(rows: readonly TeamMemberRaw[] | null | undefined): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of rows ?? []) {
    const userId = text(r.user_id);
    const missionId = text(r.mission_id);
    if (!userId || !missionId || text(r.left_at)) continue;
    const kind = text(r.kind);
    if (kind && kind !== 'mission') continue;
    const list = out.get(userId) ?? [];
    if (!list.includes(missionId)) list.push(missionId);
    out.set(userId, list);
  }
  return out;
}

/** How many current members each mission has. */
export function memberCounts(byUser: ReadonlyMap<string, readonly string[]>): Map<string, number> {
  const out = new Map<string, number>();
  for (const missions of byUser.values()) {
    for (const m of missions) out.set(m, (out.get(m) ?? 0) + 1);
  }
  return out;
}
