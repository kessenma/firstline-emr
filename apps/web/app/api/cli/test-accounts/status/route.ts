// app/api/cli/test-accounts/status/route.ts
// GET → TestAccountsStatusResponse (`firstline test-accounts status`): that test accounts are
// on, the address the server compares, counts of sets, kept and stale ones, and warnings. No
// account is named and no password exists here. A command-line token of an admin's key.
//
// Off unless switched on (lib/testAccounts/switch.ts); see ../route.ts for why every method is
// declared.
export const dynamic = "force-dynamic";

import { otherMethod, statusRoute } from "@/lib/testAccounts/http";

const ALLOW = "GET";

export function GET(request: Request) {
  return statusRoute(request);
}

export function HEAD(request: Request) {
  return otherMethod(request, ALLOW);
}

export function POST(request: Request) {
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
