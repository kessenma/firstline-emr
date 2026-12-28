// lib/my-cases/chat.ts
// The day list in the mission's group chat (D12; contract: POST /chat-post, Publish sendToChat):
// the same text as the day list, one message per day, sent as the caller. Never on a demo
// visitor's copy (the mission chat is shared).
import { decide } from "@firstline/shared/my-cases";
import type { UserSession } from "@/lib/dal";
import { addMessageToInternalThread } from "@/lib/internal-messages-helpers";
import { db } from "@/db";
import { MyCasesError, sessionName } from "./http";
import { dayList } from "./list";
import { actorOf, loadScope, loadWritableScope, type MissionScope } from "./scope";

const NO_CHAT = "This mission has no group chat.";

/** Posts each day's list; answers how many messages went (0 when there is no chat). */
export async function postDayLists(scope: MissionScope, days: readonly string[], session: UserSession): Promise<number> {
  const threadId = scope.mission?.groupChatThreadId;
  if (!threadId || session.demoSpace) return 0;
  let posted = 0;
  for (const day of days) {
    const list = await dayList(db, scope, day, session);
    await addMessageToInternalThread(threadId, { text: list.text, sender: sessionName(session), senderId: session.userId });
    posted += 1;
  }
  return posted;
}

export async function chatPost(missionId: string | null, day: string, session: UserSession) {
  const scope = await loadWritableScope(db, missionId, session);
  const d = decide("chat_post", actorOf(session, scope), { settings: scope.settings, hasPlanner: scope.hasPlanner });
  if (!d.allowed) throw new MyCasesError(d.code, d.reason);
  const threadId = scope.mission?.groupChatThreadId;
  if (!threadId || session.demoSpace) throw new MyCasesError("no_chat", NO_CHAT);
  const list = await dayList(db, scope, day, session);
  const message = await addMessageToInternalThread(threadId, {
    text: list.text,
    sender: sessionName(session),
    senderId: session.userId,
  });
  return { posted: true as const, messageId: message.id };
}
