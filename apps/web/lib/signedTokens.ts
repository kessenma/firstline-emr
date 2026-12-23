// apps/web/lib/signedTokens.ts
//
// Reading a token this server signed with its own secret. The check names the
// one algorithm such tokens are signed with, HS256, and accepts no other: not a
// different HMAC size, not a public-key algorithm, not "none". Expiry and the
// signature are checked as jsonwebtoken does.
//
// Callers still check what the token is for (a purpose or type claim, the ids
// it names): a valid signature only says the server made it.

import jwt from "jsonwebtoken";

/** The algorithm of every token the server signs with its shared secret. */
export const SERVER_TOKEN_ALGORITHM = "HS256" as const;

/**
 * The claims of a token signed by this server with `secret`. Throws, as
 * `jwt.verify` does, for a wrong signature, an expired token or any other
 * algorithm.
 */
export function verifyServerToken(token: string, secret: string): jwt.JwtPayload | string {
  return jwt.verify(token, secret, { algorithms: [SERVER_TOKEN_ALGORITHM] });
}
