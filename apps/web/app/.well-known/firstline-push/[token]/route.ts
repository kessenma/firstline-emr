// apps/web/app/.well-known/firstline-push/[token]/route.ts
// Step 2 of registering with the push gateway (docs/features/push-gateway/contract.md,
// "Registration"): while a challenge is open, GET /.well-known/firstline-push/<token> answers
// the token as plain text, which proves to the gateway that this install controls its address.
// Public on purpose (proxy.ts lets exactly this folder through without a session); 404 for any
// other token, and when no challenge is open or it has expired (10 minutes at most).
import { openChallengeToken } from "@/lib/push/settings";
import { answerChallenge } from "@/lib/push/wellKnown";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return answerChallenge(token, () => openChallengeToken());
}
