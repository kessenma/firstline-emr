// components/adminDashboard/coolify/useCoolifyLinks.ts
"use client";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import type { CoolifyLinks } from "@firstline/shared/server-config";

export function useCoolifyLinks() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  const query = useQuery({
    queryKey: ["serverLinks"],
    queryFn: async () =>
      (
        await axios.get<{ coolify: CoolifyLinks | null }>("/api/admin/GET/server-links", {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        })
      ).data.coolify,
    enabled: !!token,
    staleTime: 5 * 60 * 1000,
  });
  return { coolify: query.data ?? null, isLoading: query.isLoading };
}
