// app/api/cli/test-accounts/remove/route.ts
// POST { label } | { expired: true } | { all: true } → TestAccountsRemoveResponse
// (`firstline test-accounts remove`): the sets' accounts and what they made
// (lib/testAccounts/removalPlan.ts). A command-line token of an admin's key.
//
// Off unless switched on (lib/testAccounts/switch.ts); see ../route.ts for why every method is
// declared.
export const dynamic = "force-dynamic";

import { otherMethod, removeRoute } from "@/lib/testAccounts/http";

const ALLOW = "POST";

export function POST(request: Request) {
  return removeRoute(request);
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
