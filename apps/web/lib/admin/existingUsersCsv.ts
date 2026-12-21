// apps/web/lib/admin/existingUsersCsv.ts
//
// Admin → Existing users → Export CSV. The rows come from GET /api/admin/GET/existing-users
// (`{ users: [...] }`), the list the section itself shows. Pure; tested next to it.

export interface ExistingUserCsvRow {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  accountType?: string | null;
  approvalDate?: string | Date | null;
  doctorSpecialty?: string[] | string | null;
  countries?: string[] | null;
}

const HEADERS = ["Name", "Email", "User Type", "Approval Date", "Doctor Specialty", "Country"];

function cell(value: unknown): string {
  const text =
    value === null || value === undefined || value === ""
      ? "N/A"
      : Array.isArray(value)
        ? value.length > 0
          ? value.join(", ")
          : "N/A"
        : value instanceof Date
          ? value.toISOString()
          : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export function existingUsersCsv(users: readonly ExistingUserCsvRow[]): string {
  const rows = users.map((user) =>
    [
      [user.firstName, user.lastName].filter(Boolean).join(" "),
      user.email,
      user.accountType,
      user.approvalDate,
      user.doctorSpecialty,
      user.countries,
    ]
      .map(cell)
      .join(","),
  );
  return [HEADERS.join(","), ...rows].join("\n");
}

/** The users array of the existing-users answer; throws on anything else. */
export function usersFromExistingUsersAnswer(body: unknown): ExistingUserCsvRow[] {
  const users = (body as { users?: unknown } | null)?.users;
  if (!Array.isArray(users)) throw new Error("Invalid data format received from the server.");
  return users as ExistingUserCsvRow[];
}
