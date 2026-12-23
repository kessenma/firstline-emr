// app/api/cli/test-accounts/route.ts
// GET → TestAccountsListResponse (`firstline test-accounts list`). POST → TestAccountsCreateResponse
// (`firstline test-accounts create`): one set of temporary test accounts, passwords in this one
// answer only. A command-line token of an admin's key; a session doesn't count.
//
// Off unless the server's operator set ALLOW_TEST_ACCOUNTS_ON to this server's own address
// (lib/testAccounts/switch.ts). Until then every method here answers what an address without a
// route answers (lib/testAccounts/noRoute.ts), which is why all of them are declared.
export const dynamic = "force-dynamic";

import { createRoute, listRoute, otherMethod } from "@/lib/testAccounts/http";

const ALLOW = "GET, POST";

export function GET(request: Request) {
  return listRoute(request);
}

export function POST(request: Request) {
  return createRoute(request);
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
