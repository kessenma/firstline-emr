// Docs: https://docs.firstline.care/self-hosting/running-your-server/
// components/adminDashboard/setup-checklist/SetupChecklistViewModel.ts
"use client";
import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import type { ChecklistAction, SetupChecklist } from "@/lib/admin/setupChecklist";

export const SETUP_CHECKLIST_KEY = ["setupChecklist"];

export function useSetupChecklist() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  const queryClient = useQueryClient();
  const [showDone, setShowDone] = useState(false);

  const query = useQuery({
    queryKey: SETUP_CHECKLIST_KEY,
    queryFn: async () =>
      (await axios.get<SetupChecklist>("/api/admin/GET/setup-checklist", { headers })).data,
    enabled: !!token,
    refetchOnWindowFocus: true,
  });

  const mutation = useMutation({
    mutationFn: async (action: ChecklistAction) =>
      (await axios.post<SetupChecklist>("/api/admin/POST/setup-checklist", action, { headers })).data,
    onSuccess: (data) => queryClient.setQueryData(SETUP_CHECKLIST_KEY, data),
  });

  const { todo, done } = useMemo(() => {
    const steps = query.data?.steps ?? [];
    return { todo: steps.filter((s) => !s.done), done: steps.filter((s) => s.done) };
  }, [query.data]);

  return {
    data: query.data,
    isLoading: query.isLoading,
    todo,
    done,
    showDone,
    setShowDone,
    act: mutation.mutate,
    isSaving: mutation.isPending,
    refetch: query.refetch,
    isFetching: query.isFetching,
  };
}
