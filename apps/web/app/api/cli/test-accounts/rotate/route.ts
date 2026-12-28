// app/api/cli/test-accounts/rotate/route.ts
// POST { label, emails?, others? } → TestAccountsRotateResponse (`firstline test-accounts rotate`):
// new generated passwords for a set's accounts; the old ones and the sessions opened with them
// stop (lib/testAccounts/rotate.ts). A command-line token of an admin's key.
//
// Off unless switched on (lib/testAccounts/switch.ts); see ../route.ts for why every method is
// declared.
export const dynamic = "force-dynamic";

import { otherMethod, rotateRoute } from "@/lib/testAccounts/http";

const ALLOW = "POST";

export function POST(request: Request) {
  return rotateRoute(request);
}

export function GET(request: Request) {
  return otherMethod(request, ALLOW);
}

export function HEAD(request: Request) {
  return otherMethod(request, ALLOW);
}

export function OPTIONS(request: Request) {
  return otherMethod(request, ALLOW);
}

export function PUT(request: Request) {
  return otherMethod(request, ALLOW);
}

export function PATCH(request: Request) {
  return otherMethod(request, ALLOW);
}

export function DELETE(request: Request) {
  return otherMethod(request, ALLOW);
}
