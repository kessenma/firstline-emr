// apps/web/lib/signedTokens.ts
//
// How a token this server signed with its own secret is checked: the check
// names the one algorithm such tokens are signed with, HS256, and accepts no
// other: not a different HMAC size, not a public-key algorithm, not "none".
//
// Pass SERVER_TOKEN_CHECK as the options of the check, and sign with
// SERVER_TOKEN_ALGORITHM. Callers still check what the token is for (a purpose
// or type claim, the ids it names): a valid signature only says the server
// made it.

/** The algorithm of every token the server signs with its shared secret. */
export const SERVER_TOKEN_ALGORITHM = "HS256" as const;

/** The options a check of such a token is made with: this algorithm and no other. */
export const SERVER_TOKEN_CHECK: { algorithms: (typeof SERVER_TOKEN_ALGORITHM)[] } = {
  algorithms: [SERVER_TOKEN_ALGORITHM],
};
