// app/api/cli/notices/route.ts
// POST NoticesSendRequest → NoticesSendResponse (`firstline notices send`): test notices, one of
// each kind or one kind, to a test account or a set of them, through the real send path. A
// command-line token of an admin's key with the `notices:send` scope; a session doesn't count.
//
// Off unless test accounts are switched on here (lib/testAccounts/switch.ts). Until then every
// method answers what an address without a route answers, which is why all of them are declared.
export const dynamic = "force-dynamic";

import { otherNoticesMethod, sendNoticesRoute } from "@/lib/notices/http";

export function POST(request: Request) {
  return sendNoticesRoute(request);
}

export function GET(request: Request) {
  return otherNoticesMethod(request);
}

export function HEAD(request: Request) {
  return otherNoticesMethod(request);
}

export function OPTIONS(request: Request) {
  return otherNoticesMethod(request);
}

export function PUT(request: Request) {
  return otherNoticesMethod(request);
}

export function PATCH(request: Request) {
  return otherNoticesMethod(request);
}

export function DELETE(request: Request) {
  return otherNoticesMethod(request);
}
