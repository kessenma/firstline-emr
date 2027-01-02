// apps/web/components/adminDashboard/sections/medgemma/MedGemmaAdminViewModel.ts
"use client";
import { useState } from "react";
import { useSession } from "next-auth/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import type {
  MedGemmaAdminOverview,
  MedGemmaSettingsPatch,
  MedGemmaTestPromptAnswer,
} from "@firstline/shared/medgemma";
import { MEDGEMMA_INFO_KEY } from "@/hooks/useMedGemma";

const KEY = ["medgemmaAdmin"] as const;

function useAuthHeaders() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const errorText = (e: unknown) =>
  (axios.isAxiosError(e) && (e.response?.data as { error?: string })?.error) || "Something went wrong. Try again.";

export function useMedGemmaAdmin() {
  const headers = useAuthHeaders();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [test, setTest] = useState<MedGemmaTestPromptAnswer | null>(null);

  const overview = useQuery({
    queryKey: KEY,
    queryFn: async () => (await axios.get<MedGemmaAdminOverview>("/api/admin/medgemma", { headers })).data,
    enabled: "Authorization" in headers,
    // While a batch runs, follow it closely.
    refetchInterval: (q) => ((q.state.data as MedGemmaAdminOverview | undefined)?.batch.running ? 3_000 : 30_000),
  });

  const save = useMutation({
    mutationFn: async (patch: MedGemmaSettingsPatch) =>
      (await axios.patch<MedGemmaAdminOverview>("/api/admin/medgemma", patch, { headers })).data,
    onSuccess: (data) => {
      queryClient.setQueryData(KEY, data);
      void queryClient.invalidateQueries({ queryKey: MEDGEMMA_INFO_KEY });
      setNotice("Saved.");
    },
    onError: (e) => setNotice(errorText(e)),
  });

  const testPrompt = useMutation({
    mutationFn: async (prompt: string) => {
      try {
        return (await axios.post<MedGemmaTestPromptAnswer>("/api/admin/medgemma/test-prompt", { prompt }, { headers })).data;
      } catch (e) {
        if (axios.isAxiosError(e) && e.response?.data) return e.response.data as MedGemmaTestPromptAnswer;
        throw e;
      }
    },
    onSuccess: (a) => setTest(a),
    onError: (e) => setTest({ ok: false, text: "", model: null, ms: 0, error: errorText(e) }),
  });

  return {
    overview: overview.data,
    isLoading: overview.isLoading,
    loadError: overview.error ? errorText(overview.error) : null,
    save: (patch: MedGemmaSettingsPatch) => save.mutate(patch),
    saving: save.isPending,
    notice,
    clearNotice: () => setNotice(null),
    sendTest: (prompt: string) => testPrompt.mutate(prompt),
    testing: testPrompt.isPending,
    test,
    headers,
    refresh: () => queryClient.invalidateQueries({ queryKey: KEY }),
  };
}
