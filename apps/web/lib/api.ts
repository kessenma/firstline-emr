// apps/web/lib/api.ts
import { clearanceRefusalOf } from "@firstline/shared/anesthesia";

export const fetchPatients = async (
  cursor?: string,
  limit: number = 20,
  /** "All Patients" view — returns active AND discharged from one cursor. */
  includeDischarged: boolean = false,
) => {
  const params = new URLSearchParams();
  if (cursor) params.append("cursor", cursor);
  params.append("limit", limit.toString());
  if (includeDischarged) params.append("scope", "all");

  const response = await fetch(`/api/patient?${params.toString()}`, {
    credentials: "include",
  });
  if (!response.ok) {
    throw new Error("Failed to fetch patients");
  }
  return response.json();
};

export const fetchArchivedPatients = async (
  cursor?: string,
  limit: number = 20,
) => {
  const params = new URLSearchParams();
  if (cursor) params.append("cursor", cursor);
  params.append("limit", limit.toString());

  const response = await fetch(`/api/patient/archived?${params.toString()}`, {
    credentials: "include",
  });
  if (!response.ok) {
    throw new Error("Failed to fetch archived patients");
  }
  return response.json();
};

export const fetchUnassignedSpecialtyPatients = async (
  cursor?: string,
  limit: number = 20,
) => {
  const params = new URLSearchParams();
  if (cursor) params.append("cursor", cursor);
  params.append("limit", limit.toString());

  const response = await fetch(
    `/api/patient/unassigned-specialty?${params.toString()}`,
    {
      credentials: "include",
    },
  );
  if (!response.ok) {
    throw new Error("Failed to fetch unassigned specialty patients");
  }
  return response.json();
};

export const fetchUnreadMessages = async (chatId: string) => {
  try {
    const response = await fetch(
      `/api/telegram-thread/${encodeURIComponent(chatId)}/get-unread-count`,
      {
        credentials: "include",
      },
    );
    if (!response.ok) {
      return 0;
    }
    const data = await response.json();
    return data.unreadCount || 0;
  } catch (error) {
    console.error("Error fetching unread messages:", error);
    return 0;
  }
};

/** The status was not set to cleared: the message says which clearance is missing. */
export class ClearanceMissingError extends Error {}

export const updatePatient = async (id: string, data: any) => {
  const response = await fetch(`/api/patient/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      // Asks to be told plainly when a clearance is missing (anesthesia plan D16). It changes
      // nothing unless the organization asks for more than the triage clearance.
      "x-clearance-check": "1",
    },
    credentials: "include",
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (response.status === 409) {
      const refusal = clearanceRefusalOf(body);
      if (refusal) throw new ClearanceMissingError(refusal.error);
    }
    // The server's own sentence (a specialty change it doesn't allow, a chart the caller
    // can't open) when it sent one.
    const message = typeof body?.error === "string" && body.error.trim() ? body.error : null;
    throw new Error(message ?? "Failed to update patient");
  }

  return response.json();
};

/**
 * Unread message counts for many patients in one request (the patient list
 * carries no Telegram chat ids).
 *
 * @param patientIds - Patient ids (only those with a Telegram chat matter)
 * @returns Map of patientId -> unread message count
 */
export const fetchBatchUnreadMessages = async (
  patientIds: string[],
): Promise<Record<string, number>> => {
  const unique = [...new Set(patientIds ?? [])];
  if (unique.length === 0) return {};
  try {
    const response = await fetch("/api/telegram/unread-messages/batch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ patientIds: unique }),
    });
    if (!response.ok) {
      console.error("[Batch API] Failed to fetch batch unread messages:", response.status);
      // Don't break the dashboard over the counts.
      return {};
    }
    return await response.json();
  } catch (error) {
    console.error("[Batch API] Error fetching batch unread messages:", error);
    return {};
  }
};
