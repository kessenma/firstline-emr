// apps/web/lib/notificationsServer.ts
// Calling the Go notifications server (apps/notifications-server).

/**
 * Headers for every /api/push/* request. Those routes require the shared
 * service key (requireServiceKey in apps/notifications-server/main.go).
 */
export function notificationsServerHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.FIRSTLINE_SERVICE_KEY ?? ""}`,
  };
}
