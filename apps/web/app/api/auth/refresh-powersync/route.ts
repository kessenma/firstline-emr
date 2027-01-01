// app/api/auth/refresh-powersync/route.ts

import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { JWT_CONFIG } from "@/lib/jwt-config";
import { checkSessionToken } from "@/lib/sessionTokenAccount";
import { syncTokenLifetime } from "@/lib/testAccounts/gate";
import { sessionEndCode } from "@firstline/shared/user";
import { UPDATE_REQUIRED_STATUS, parsePhoneAppHeader } from "@firstline/shared/version";
import { PHONE_APP_HEADER, notePhoneApp, updateRequiredFor } from "@/lib/sessions/phoneBuilds";

// JWT_SECRET is not base64-encoded
const JWT_SECRET = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

export async function POST(request: NextRequest) {
  try {
    // Get auth token from Authorization header
    const authHeader = request.headers.get("Authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      console.log(
        "❌ [PowerSync Refresh] Missing or invalid Authorization header",
      );
      return NextResponse.json(
        { success: false, error: "Missing authorization token" },
        { status: 401 },
      );
    }

    const authToken = authHeader.replace("Bearer ", "");

    console.log("🔄 [PowerSync Refresh] Token refresh requested");

    // Verify the auth token (signature, purpose, token version, and its staff
    // session still open: lib/sessions/). Only approved accounts may sync
    // patient data: the auth token is long-lived and is also issued to pending
    // accounts (for the waiting room), and an account can be denied after
    // approval. A refused token's 401 names why, as GET /api/user/{id} does.
    const found = await checkSessionToken(authToken, { allowPending: true });
    if (!found.ok) {
      console.log("❌ [PowerSync Refresh] Invalid or expired auth token");
      return NextResponse.json(
        {
          success: false,
          error: "Invalid or expired authentication token",
          code: sessionEndCode(found.reason),
        },
        { status: 401 },
      );
    }
    if (!found.account.authorized) {
      console.log("❌ [PowerSync Refresh] Account not approved");
      return NextResponse.json(
        { success: false, error: "Account not approved" },
        { status: 403 },
      );
    }
    const decoded = found.claims;

    // The phone's build (X-Firstline-App) is kept on its session row, and a phone below its
    // platform's minimum build gets "update required" instead of a sync token
    // (lib/sessions/phoneBuilds.ts). A phone that states no build is never refused.
    const app = request.headers.get(PHONE_APP_HEADER);
    await notePhoneApp(decoded.sessionId, app);
    const updateRequired = updateRequiredFor(parsePhoneAppHeader(app));
    if (updateRequired) {
      console.log("⛔ [PowerSync Refresh] Phone build below the minimum: update required");
      return NextResponse.json(updateRequired, { status: UPDATE_REQUIRED_STATUS });
    }

    // Generate new PowerSync token (24 hours)
    // This token includes all required claims: sub, aud, iss, and custom kid header
    const powerSyncToken = jwt.sign(
      {
        sub: decoded.id, // User ID as subject
        aud: JWT_CONFIG.AUDIENCE, // PowerSync audience
        user_id: decoded.id,
        email: decoded.email,
      },
      JWT_SECRET,
      {
        // The usual 24 hours; a temporary test account's token ends with the account.
        expiresIn: syncTokenLifetime(found.account, JWT_CONFIG.POWERSYNC_TOKEN_EXPIRY),
        issuer: JWT_CONFIG.ISSUER, // PowerSync requires 'iss' claim
        header: {
          kid: JWT_CONFIG.KID,
          alg: JWT_CONFIG.ALG,
        },
      },
    );

    console.log("✅ [PowerSync Refresh] New PowerSync token issued");

    return NextResponse.json({
      success: true,
      powerSyncToken,
    });
  } catch (error) {
    console.error("❌ [PowerSync Refresh] Error during token refresh:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "An error occurred during token refresh",
      },
      { status: 500 },
    );
  }
}
