// apps/web/components/adminDashboard/sections/notifications/PushGatewayCardViewModel.ts
// The Push card's data and actions (app/api/admin/push-gateway). Same pattern as the staff
// bot section: react-query, the session's bearer token, one notice line.
"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import type {
  PushAdminAction,
  PushAdminActionResult,
  PushAdminOverview,
} from "@/lib/push/adminTypes";

const QUERY_KEY = ["pushGatewayAdmin"];

function useAuthHeaders() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const errorText = (e: unknown) =>
  (axios.isAxiosError(e) && (e.response?.data as { error?: string })?.error) ||
  "Something went wrong. Try again.";

export function usePushGatewayCard() {
  const headers = useAuthHeaders();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const overview = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => (await axios.get<PushAdminOverview>("/api/admin/push-gateway", { headers })).data,
    enabled: "Authorization" in headers,
    refetchInterval: 60_000,
  });

  const done = (r: PushAdminActionResult) => {
    queryClient.setQueryData(QUERY_KEY, r.overview);
    setNotice({ ok: r.ok, text: r.message });
  };

  const toggle = useMutation({
    mutationFn: async (enabled: boolean) =>
      (await axios.patch<PushAdminActionResult>("/api/admin/push-gateway", { enabled }, { headers })).data,
    onSuccess: done,
    onError: (e) => setNotice({ ok: false, text: errorText(e) }),
  });

  const act = useMutation({
    mutationFn: async (action: PushAdminAction) =>
      (await axios.post<PushAdminActionResult>("/api/admin/push-gateway/actions", { action }, { headers })).data,
    onSuccess: done,
    onError: (e) => setNotice({ ok: false, text: errorText(e) }),
  });

  return {
    overview: overview.data ?? null,
    isLoading: overview.isLoading,
    loadError: overview.error ? errorText(overview.error) : null,
    notice,
    clearNotice: () => setNotice(null),
    busy: toggle.isPending || act.isPending,
    busyAction: act.isPending ? act.variables : toggle.isPending ? ("toggle" as const) : null,
    setEnabled: (enabled: boolean) => toggle.mutate(enabled),
    register: () => act.mutate("register"),
    check: () => act.mutate("check"),
    rotate: () => act.mutate("rotate"),
  };
}
