// app/api/admin/test-accounts/overview/route.ts
// GET → TestAccountsOverviewResponse: what the admin dashboard's Testing section shows (the sets,
// who made them, when they end and were last used, the counts and warnings), as JSON for the
// phone's admin. A signed-in admin's session. No password is in it: none is kept.
//
// Off unless switched on (lib/testAccounts/switch.ts): then every method answers like an
// address without a route, which is why all of them are declared.
export const dynamic = "force-dynamic";

import { requireAdmin } from "@/lib/org/http";
import { dashboardOtherMethod, dashboardOverviewRoute } from "@/lib/testAccounts/dashboard";

const ALLOW = "GET";

export function GET(request: Request) {
  // The switch is asked first; the admin rule only when test accounts are on.
  return dashboardOverviewRoute(request, { admin: () => requireAdmin(request) });
}

export function HEAD(request: Request) {
  return dashboardOtherMethod(request, {}, ALLOW);
}

export function OPTIONS(request: Request) {
  return dashboardOtherMethod(request, {}, ALLOW);
}

export function POST(request: Request) {
  return dashboardOtherMethod(request, {}, ALLOW);
}

export function PUT(request: Request) {
  return dashboardOtherMethod(request, {}, ALLOW);
}

export function PATCH(request: Request) {
  return dashboardOtherMethod(request, {}, ALLOW);
}

export function DELETE(request: Request) {
  return dashboardOtherMethod(request, {}, ALLOW);
}
