// Docs: https://docs.firstline.care/admin/staff-bot/
// apps/web/components/adminDashboard/sections/staff-bot/StaffBotAdminViewModel.ts
"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import type {
  DeliveryLogRow,
  StaffBotAdminAction,
  StaffBotAdminOverview,
  StaffBotSettingsUpdate,
} from "@firstline/shared/staff-bot";

function useAuthHeaders() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const errorText = (e: unknown) =>
  (axios.isAxiosError(e) && (e.response?.data as { error?: string })?.error) ||
  "Something went wrong. Try again.";

export function useStaffBotAdmin() {
  const headers = useAuthHeaders();
  const queryClient = useQueryClient();
  const [logStatus, setLogStatus] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);

  const overview = useQuery({
    queryKey: ["staffBotAdmin"],
    queryFn: async () =>
      (await axios.get<StaffBotAdminOverview>("/api/admin/staff-bot", { headers })).data,
    enabled: "Authorization" in headers,
    refetchInterval: 30_000,
  });

  const log = useQuery({
    queryKey: ["staffBotDeliveries", logStatus],
    queryFn: async () =>
      (
        await axios.get<{ deliveries: DeliveryLogRow[] }>("/api/admin/staff-bot/deliveries", {
          headers,
          params: { status: logStatus || undefined, limit: 200 },
        })
      ).data.deliveries,
    enabled: "Authorization" in headers,
    refetchInterval: 30_000,
  });

  const save = useMutation({
    mutationFn: async (update: StaffBotSettingsUpdate) =>
      (await axios.patch<StaffBotAdminOverview>("/api/admin/staff-bot", update, { headers })).data,
    onSuccess: (data) => {
      queryClient.setQueryData(["staffBotAdmin"], data);
      setNotice("Saved.");
    },
    onError: (e) => setNotice(errorText(e)),
  });

  const act = useMutation({
    mutationFn: async (action: StaffBotAdminAction) =>
      (
        await axios.post<{ count: number }>(
          "/api/admin/staff-bot/actions",
          { action, userIds: Array.from(selected) },
          { headers },
        )
      ).data.count,
    onSuccess: (count, action) => {
      const done = {
        test: `Test sent to ${count} connected ${count === 1 ? "person" : "people"}.`,
        disconnect: `Disconnected ${count} ${count === 1 ? "person" : "people"}.`,
        remind: `Reminder sent to ${count} ${count === 1 ? "person" : "people"} who haven't connected.`,
      }[action];
      setNotice(done);
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["staffBotAdmin"] });
      queryClient.invalidateQueries({ queryKey: ["staffBotDeliveries"] });
    },
    onError: (e) => setNotice(errorText(e)),
  });

  const toggle = (userId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });

  return {
    overview: overview.data,
    isLoading: overview.isLoading,
    loadError: overview.error ? errorText(overview.error) : null,
    log: log.data ?? [],
    logLoading: log.isLoading,
    logStatus,
    setLogStatus,
    save: save.mutate,
    saving: save.isPending,
    act: act.mutate,
    acting: act.isPending,
    selected,
    toggle,
    setSelected,
    notice,
    clearNotice: () => setNotice(null),
  };
}
