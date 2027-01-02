// apps/web/components/whatsNew/MarkSeen.tsx
//
// Stores the What's new lines this person was just shown as read (whats-new-in-the-apps.md W6,
// W11), through the settings route. Draws nothing. The page keeps its "New" tags until the next
// visit: nothing is refreshed here. A failed save only means the dot and the tags stay.
"use client";

import { useEffect, useRef } from "react";

export function MarkSeen({ userId, seen }: { userId: string; seen: string[] }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void fetch(`/api/user-settings/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ settings: { whatsNewSeen: seen } }),
    }).catch(() => undefined);
  }, [userId, seen]);
  return null;
}
