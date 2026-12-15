// apps/web/lib/setup/uploadGate.ts
// Everything the Setup page's backup upload must pass before its body is read:
// an empty database, the setup code (sent as a header, so it is checked
// first), and a size cap, since the file is read into memory.

import { BodyTooLargeError, boundedBody } from "@/lib/backup/parts/body";
import { formatBytes } from "@/lib/backup/parts/limits";
import { checkSetupCode } from "./setupCode";

export const SETUP_CODE_HEADER = "x-setup-code";

/** Where the Setup page's decrypted backup waits for /api/setup/restore. */
export function setupTempKey(envPrefix: string, setupToken: string): string {
  return `${envPrefix}/setup-temp/${setupToken}.json`;
}

export type SetupUploadGate =
  | { ok: true; body: Response }
  | { ok: false; status: number; body: Record<string, unknown> };

export async function readSetupUpload(
  request: Request,
  opts: { userCount: () => Promise<number>; maxBytes: number },
): Promise<SetupUploadGate> {
  if ((await opts.userCount()) > 0) {
    return { ok: false, status: 403, body: { message: "Setup is only available on an empty database" } };
  }

  const codeCheck = checkSetupCode(request, request.headers.get(SETUP_CODE_HEADER));
  if (!codeCheck.ok) {
    return {
      ok: false,
      status: codeCheck.status,
      body: { message: codeCheck.message, setupCodeRequired: true },
    };
  }

  try {
    return { ok: true, body: await boundedBody(request, opts.maxBytes) };
  } catch (err) {
    if (err instanceof BodyTooLargeError) {
      return {
        ok: false,
        status: 413,
        body: {
          message:
            `This file is larger than ${formatBytes(opts.maxBytes)}, the most the Setup page accepts ` +
            "(BACKUP_SINGLE_UPLOAD_MAX_MB). Create the admin account instead and restore the backup " +
            "from the admin dashboard, which takes larger files.",
        },
      };
    }
    throw err;
  }
}
