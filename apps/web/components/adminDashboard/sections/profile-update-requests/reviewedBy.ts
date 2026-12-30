// apps/web/components/adminDashboard/sections/profile-update-requests/reviewedBy.ts
//
// Who decided a profile request and their notes, for the list (the phone shows the same in its
// request details: "Reviewed By" and "Review Notes"). GET /api/admin/profile-update-requests
// sends reviewedByName, reviewedByEmail, reviewedAt and reviewNotes with every row.

export interface ReviewedByLine {
  /** The reviewer's name, else their email, else "Unknown". */
  by: string;
  /** When it was decided (ISO), as sent. */
  at: string;
  /** The notes, else "No notes". */
  notes: string;
  hasNotes: boolean;
}

interface Reviewable {
  status: string;
  reviewedAt?: string | null;
  reviewedByName?: string | null;
  reviewedByEmail?: string | null;
  reviewNotes?: string | null;
}

/** Null while the request waits (nobody has decided it yet). */
export function reviewedByLine(request: Reviewable): ReviewedByLine | null {
  if (request.status === "pending" || !request.reviewedAt) return null;
  const notes = request.reviewNotes?.trim() ?? "";
  return {
    by: request.reviewedByName?.trim() || request.reviewedByEmail?.trim() || "Unknown",
    at: request.reviewedAt,
    notes: notes || "No notes",
    hasNotes: notes !== "",
  };
}
