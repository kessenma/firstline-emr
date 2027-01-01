// apps/web/components/adminDashboard/sections/notifications/adminNotificationSend.ts
// What the send form says when POST /api/notifications/admin refuses: the route's own
// reason (`error`, e.g. "No users found for the selected roles."), or a plain sentence
// when the answer carries none.
const FALLBACK = "Failed to send notification.";

export async function sendFailureText(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body?.error === "string" && body.error.trim() ? body.error : FALLBACK;
  } catch {
    return FALLBACK;
  }
}
