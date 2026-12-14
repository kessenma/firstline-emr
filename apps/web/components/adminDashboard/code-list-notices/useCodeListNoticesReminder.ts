// components/adminDashboard/code-list-notices/useCodeListNoticesReminder.ts
//
// The one-time reminder to add the code list notices to the organization's own staff terms
// (Q107). The server says whether it applies (GET /api/admin/GET/code-list-notices); dismissing
// it is remembered in this browser's localStorage, per admin (no table change: user_settings
// syncs to phones). Another browser shows it once more.
"use client";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import type { CodeListNoticesReminder } from "@/lib/org/codeListNotices";

/** localStorage key under which an admin's dismissal is kept. */
export function dismissKey(userId: string): string {
  return `firstline:code-list-notices-reminder:dismissed:${userId}`;
}

function readDismissed(userId: string): boolean {
  try {
    return window.localStorage.getItem(dismissKey(userId)) !== null;
  } catch {
    return false;
  }
}

export function useCodeListNoticesReminder() {
  const { data: session } = useSession();
  const user = session?.user as { id?: string; token?: string } | undefined;
  const userId = user?.id;
  const token = user?.token;
  // null until this browser's choice is read (after mount), so nothing flashes.
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [showText, setShowText] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (userId) setDismissed(readDismissed(userId));
  }, [userId]);

  const query = useQuery({
    queryKey: ["codeListNoticesReminder"],
    queryFn: async () =>
      (
        await axios.get<CodeListNoticesReminder>("/api/admin/GET/code-list-notices", {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        })
      ).data,
    enabled: !!token && dismissed === false,
    staleTime: 5 * 60_000,
  });

  const dismiss = useCallback(() => {
    if (!userId) return;
    try {
      window.localStorage.setItem(dismissKey(userId), new Date().toISOString());
    } catch {
      // Storage blocked: hidden for this visit only.
    }
    setDismissed(true);
  }, [userId]);

  const section = query.data?.section ?? null;
  const copy = useCallback(async () => {
    if (!section) return;
    try {
      await navigator.clipboard.writeText(section);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (insecure origin): the text is shown for copying by hand.
      setShowText(true);
    }
  }, [section]);

  return {
    visible: dismissed === false && !!query.data?.show && !!section,
    section,
    showText,
    toggleText: () => setShowText((v) => !v),
    copy,
    copied,
    dismiss,
  };
}
