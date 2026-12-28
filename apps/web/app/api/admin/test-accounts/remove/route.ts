// app/api/admin/test-accounts/remove/route.ts
// POST (a form: label, and for someone else's set others=yes with the label typed again) →
// 303 back to the admin dashboard's Testing section. A signed-in admin's session.
//
// Off unless switched on (lib/testAccounts/switch.ts): then every method answers like an
// address without a route, which is why all of them are declared.
export const dynamic = "force-dynamic";

import { dashboardOtherMethod, dashboardRemoveRoute } from "@/lib/testAccounts/dashboard";

export function POST(request: Request) {
  return dashboardRemoveRoute(request);
}

export function GET(request: Request) {
  return dashboardOtherMethod(request);
}

export function HEAD(request: Request) {
  return dashboardOtherMethod(request);
}

export function OPTIONS(request: Request) {
  return dashboardOtherMethod(request);
}

export function PUT(request: Request) {
  return dashboardOtherMethod(request);
}

export function PATCH(request: Request) {
  return dashboardOtherMethod(request);
}

export function DELETE(request: Request) {
  return dashboardOtherMethod(request);
}
