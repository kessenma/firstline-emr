// apps/web/lib/testing/sessionTokens.ts
//
// For tests that sign session tokens: every session token must name an open
// staff session (lib/sessions/, sessions plan Phase 1). testSessionId() puts an
// open row in an in-memory store (installed on first use) and answers its id,
// to pass as `sessionId` to signSessionToken. Synchronous, so tokens signed at
// a file's top level or in plain helpers can use it.
//
// A file that uses it calls stopTestSessions() in its afterAll, so later files
// read rows where they did before.
import {
  _useStaffSessionStore,
  memoryStaffSessionStore,
  staffSessionExpiry,
  startStaffSession,
  type StaffSessionKind,
} from "@/lib/sessions";

let store: ReturnType<typeof memoryStaffSessionStore> | null = null;

/** The in-memory store the test's sessions live in (installed when missing). */
export function testSessionStore(): ReturnType<typeof memoryStaffSessionStore> {
  if (!store) {
    store = memoryStaffSessionStore();
    _useStaffSessionStore(store);
  }
  return store;
}

/** An open session of `userId` in the test store; answers its id. */
export function testSessionId(userId: string, kind: StaffSessionKind = "phone"): string {
  const rows = testSessionStore().rows;
  const id = crypto.randomUUID();
  const now = new Date();
  rows.set(id, {
    id,
    userId,
    kind,
    createdAt: now,
    lastActiveAt: now,
    expiresAt: staffSessionExpiry(now),
    idleMinutes: null,
    endedAt: null,
    endReason: null,
    deviceLabel: null,
    lastIp: null,
    appVersion: null,
    dataShape: null,
  });
  return id;
}

/** Back to the store sessions are read from outside tests. */
export function stopTestSessions(): void {
  store = null;
  _useStaffSessionStore(null);
}

/**
 * For database tests: start a real session row (in whichever store sessions
 * are read from, Postgres there) and answer its id.
 */
export async function startedSessionId(userId: string, kind: StaffSessionKind = "phone"): Promise<string> {
  const id = await startStaffSession({ userId, kind });
  if (!id) throw new Error("Could not start a session for the test");
  return id;
}
