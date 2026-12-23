// apps/web/components/patient-dashboard/viewModel/usePatientQueries.ts
"use client";

import { useState, useCallback } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchPatients,
  fetchArchivedPatients,
  fetchUnassignedSpecialtyPatients,
  fetchBatchUnreadMessages,
} from "@/lib/api";
import type { PatientListPatient, PatientWithMessages } from "./types";
import type { ServerPatient } from "@/lib/server/patients";

export function usePatientQueries(
  isAuthenticated: boolean,
  userId: string | undefined,
  showArchived: boolean,
  showUnassignedSpecialty: boolean,
  initialPatients?: ServerPatient[] | PatientWithMessages[],
  /** "All Patients" view — one cursor over active AND discharged. */
  includeDischarged: boolean = false,
) {
  const [archivedFetched, setArchivedFetched] = useState(false);
  const [unassignedSpecialtyFetched, setUnassignedSpecialtyFetched] =
    useState(false);
  const queryClient = useQueryClient();

  // Unread counts by patient id: the list carries no Telegram chat ids.
  const addUnreadMessages = useCallback(async (data: PatientListPatient[]) => {
    if (!data?.length) return [];
    const withChat = data.filter((patient) => patient.hasTelegram).map((patient) => patient.id);
    const unread = withChat.length > 0 ? await fetchBatchUnreadMessages(withChat) : {};
    return data.map((patient) => ({
      ...patient,
      unreadMessages: unread[patient.id] || 0,
    })) as PatientWithMessages[];
  }, []);

  // Determine which fetch function to use based on view
  const fetchFunction = showUnassignedSpecialty
    ? fetchUnassignedSpecialtyPatients
    : showArchived
      ? fetchArchivedPatients
      : fetchPatients;

  // Infinite query for patients (active, archived, or unassigned specialty)
  const {
    data,
    isLoading,
    error,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: [
      "patients",
      showUnassignedSpecialty
        ? "unassigned"
        : showArchived
          ? "archived"
          : includeDischarged
            ? "all"
            : "active",
    ],
    queryFn: async ({ pageParam }) => {
      const response = showUnassignedSpecialty
        ? await fetchUnassignedSpecialtyPatients(pageParam, 20)
        : showArchived
          ? await fetchArchivedPatients(pageParam, 20)
          : await fetchPatients(pageParam, 20, includeDischarged);

      // Add unread messages to the patients
      const patientsWithMessages = await addUnreadMessages(response.data);

      return {
        data: patientsWithMessages,
        nextCursor: response.pagination.nextCursor,
        hasMore: response.pagination.hasMore,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    initialPageParam: undefined as string | undefined,
    enabled: isAuthenticated && !!userId,
    staleTime: 1000 * 60 * 15, // 15 minutes - increased to prevent refetch on tab switch
    gcTime: 1000 * 60 * 30, // 30 minutes - cache time (formerly cacheTime)
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });

  // Flatten all pages into a single array
  const allPatients = data?.pages.flatMap((page) => page.data) ?? [];

  return {
    patients: allPatients as PatientWithMessages[],
    isLoading,
    error,
    fetchNextPage,
    hasNextPage: hasNextPage ?? false,
    isFetchingNextPage,
    refetch,
    archivedFetched,
    unassignedSpecialtyFetched,
  };
}
