// Docs: https://docs.firstline.care/self-hosting/running-your-server/
// apps/web/components/adminDashboard/sections/server-setup/ServerSetupViewModel.ts
"use client";
import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import type { FeatureStatus } from "@firstline/shared/server-config";
import type { ServerCheck } from "@/lib/server-config/checks";
import type { VersionInfo } from "@/lib/server-config/version";

export interface ServerSetupData {
  features: FeatureStatus[];
  checks: ServerCheck[];
  version: VersionInfo;
}

export type ServerSetupFilter = "all" | "missing" | "you";

export function useServerSetup() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
  const [filter, setFilter] = useState<ServerSetupFilter>("all");

  const query = useQuery({
    queryKey: ["serverSetup"],
    queryFn: async () =>
      (await axios.get<ServerSetupData>("/api/admin/GET/server-setup", { headers })).data,
    enabled: !!token,
  });

  const summary = useMemo(() => {
    const features = query.data?.features ?? [];
    const count = (level: FeatureStatus["level"]) => {
      const list = features.filter((f) => f.level === level);
      return { ready: list.filter((f) => f.state === "ready").length, total: list.length };
    };
    return { required: count("required"), recommended: count("recommended"), optional: count("optional") };
  }, [query.data]);

  const visibleFeatures = useMemo(() => {
    const features = query.data?.features ?? [];
    if (filter === "missing") return features.filter((f) => f.state !== "ready" && f.level !== "optional");
    if (filter === "you") return features.filter((f) => f.vars.some((v) => v.source === "you"));
    return features;
  }, [query.data, filter]);

  return {
    data: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    isFetching: query.isFetching,
    summary,
    filter,
    setFilter,
    visibleFeatures,
  };
}
