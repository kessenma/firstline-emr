// Docs: https://docs.firstline.care/admin/system/
// apps/web/components/adminDashboard/sections/phone-builds/PhoneBuildsViewModel.ts
//
// Admin, Phone Builds: which app build each phone runs, read from GET /api/admin/GET/phone-builds
// (lib/sessions/phoneBuilds.ts). Read-only: the minimum is a server setting.
"use client";

import { useMemo } from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import type { PhoneBuildRow, PhoneBuildsReport } from "@firstline/shared/version";

/** One person and their phones, in the order the route answers. */
export interface PhoneBuildPerson {
  userId: string;
  name: string;
  email: string | null;
  phones: PhoneBuildRow[];
}

/** Rows grouped by person (the route sorts by person, newest phone first). */
export function groupByPerson(rows: readonly PhoneBuildRow[]): PhoneBuildPerson[] {
  const people: PhoneBuildPerson[] = [];
  for (const row of rows) {
    const last = people[people.length - 1];
    if (last && last.userId === row.userId) last.phones.push(row);
    else people.push({ userId: row.userId, name: row.name, email: row.email, phones: [row] });
  }
  return people;
}

export function usePhoneBuildsViewModel() {
  const { data: session } = useSession();
  const token = session?.user?.token;

  const query = useQuery<PhoneBuildsReport>({
    queryKey: ["admin-phone-builds"],
    queryFn: async () => {
      const res = await fetch("/api/admin/GET/phone-builds", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(res.status === 401 ? "Your session has ended." : "Could not load phone builds.");
      return res.json();
    },
    enabled: !!token,
  });

  const people = useMemo(() => groupByPerson(query.data?.rows ?? []), [query.data]);

  return {
    report: query.data ?? null,
    people,
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refresh: () => query.refetch(),
    isRefreshing: query.isFetching,
  };
}
