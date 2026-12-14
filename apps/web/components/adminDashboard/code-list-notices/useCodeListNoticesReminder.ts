// components/adminDashboard/code-list-notices/useCodeListNoticesReminder.ts
//
// The one-time reminder to add the code list notices to the organization's own staff terms
// (Q107). The server says whether it applies and whether this admin closed it already
// (GET /api/admin/GET/code-list-notices); closing it is stored with the account
// (POST /api/admin/POST/code-list-notices), so it stays closed on every device (Q124).
"use client";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { reminderVisible, type CodeListNoticesReminder } from "@/lib/org/codeListNotices";

const QUERY_KEY = ["codeListNoticesReminder"];

/**
 * localStorage key under which this browser kept a dismissal before it moved to the account.
 * Read once: a dismissal found there is saved to the account and the key removed.
 */
export function dismissKey(userId: string): string {
  return `firstline:code-list-notices-reminder:dismissed:${userId}`;
}

function readLegacyDismissal(userId: string): boolean {
  try {
    return window.localStorage.getItem(dismissKey(userId)) !== null;
  } catch {
    return false;
  }
}

function forgetLegacyDismissal(userId: string): void {
  try {
    window.localStorage.removeItem(dismissKey(userId));
  } catch {
    // Storage blocked: nothing kept there anyway.
  }
}

export function useCodeListNoticesReminder() {
  const { data: session } = useSession();
  const user = session?.user as { id?: string; token?: string } | undefined;
  const userId = user?.id;
  const token = user?.token;
  const queryClient = useQueryClient();
  const [closedHere, setClosedHere] = useState(false);
  const [showText, setShowText] = useState(false);
  const [copied, setCopied] = useState(false);
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () =>
      (await axios.get<CodeListNoticesReminder>("/api/admin/GET/code-list-notices", { headers })).data,
    enabled: !!token,
    staleTime: 5 * 60_000,
  });

  const save = useCallback(async () => {
    await axios.post("/api/admin/POST/code-list-notices", {}, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    queryClient.setQueryData<CodeListNoticesReminder>(QUERY_KEY, (d) => (d ? { ...d, dismissed: true } : d));
  }, [token, queryClient]);

  // A dismissal this browser kept before (Q107) moves to the account once.
  useEffect(() => {
    if (!userId || !query.data || !readLegacyDismissal(userId)) return;
    if (query.data.dismissed) {
      forgetLegacyDismissal(userId);
      return;
    }
    setClosedHere(true);
    save().then(() => forgetLegacyDismissal(userId)).catch(() => {});
  }, [userId, query.data, save]);

  const dismiss = useCallback(() => {
    setClosedHere(true);
    // Hidden at once; if saving fails it shows again on the next visit.
    save().catch(() => {});
  }, [save]);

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
    visible: reminderVisible(query.data, closedHere),
    section,
    showText,
    toggleText: () => setShowText((v) => !v),
    copy,
    copied,
    dismiss,
  };
}
