"use client";
// apps/web/hooks/useMedGemma.ts
//
// What this server says about MedGemma (`medgemma` of /api/server-info, docs/features/medgemma
// D3): connected or not, Hide MedGemma buttons, the requests switched on, Suggest now. Read once
// a minute; every MedGemma button and line asks this hook (components/medgemma).
import { useQuery } from "@tanstack/react-query";
import { MEDGEMMA_OFF, type MedGemmaServerInfo } from "@firstline/shared/medgemma";

export const MEDGEMMA_INFO_KEY = ["serverInfo", "medgemma"] as const;

export function useMedGemma(): { info: MedGemmaServerInfo; loaded: boolean } {
  const q = useQuery({
    queryKey: MEDGEMMA_INFO_KEY,
    queryFn: async (): Promise<MedGemmaServerInfo> => {
      const res = await fetch("/api/server-info", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return MEDGEMMA_OFF;
      const body = (await res.json().catch(() => null)) as { medgemma?: MedGemmaServerInfo } | null;
      return body?.medgemma ?? MEDGEMMA_OFF;
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  return { info: q.data ?? MEDGEMMA_OFF, loaded: q.isSuccess };
}
