// Docs: https://docs.firstline.care/developers/audit-and-logging/
// Admin, patient, password-reset and messaging routes write no names, email
// addresses, request bodies or reset codes to the server log; ids only.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const webRoot = join(import.meta.dir, "..");
const files = [
  "app/api/admin/GET/existing-admins/route.ts",
  "app/api/admin/GET/new-users/route.ts",
  "app/api/admin/get-medical-license/route.ts",
  "app/api/admin/POST/send-password-reset-email/route.ts",
  "app/api/admin/POST/forgot-password-link/route.ts",
  "app/api/admin/POST/sign-out-phones/route.ts",
  "app/api/user/change-password/route.ts",
  "app/api/patient/route.ts",
  "app/api/patient/[id]/export/route.ts",
  "app/api/patient/[id]/medications/med-order/route.ts",
  "app/api/auth/forgot-password/admin-pw-reset/route.ts",
  "app/api/auth/forgot-password/validate-code/route.ts",
  "app/api/auth/forgot-password/send-verification-code/route.ts",
  "app/api/auth/forgot-password/get-security-questions/route.ts",
  "app/api/auth/signup/route.ts",
  "app/api/messages/route.ts",
  "app/api/internal-messages/route.ts",
  "app/api/telegram-thread/get-follow-ups/route.ts",
  "app/api/telegram-thread/[telegramChatId]/upload-audio/route.ts",
  "app/api/feedback/route.ts",
  "app/api/feedback/[id]/route.ts",
  "app/api/feedback/[id]/create-thread/route.ts",
  "app/api/powersync/processed-queue/route.ts",
  "app/api/powersync/clear-completed-queue/route.ts",
  "app/api/powersync/retry-all-failed/route.ts",
  "lib/auth.ts",
  "lib/notification-helpers.ts",
  "lib/pushDevicesService.ts",
  "utils/emails/new-user-admin-email.ts",
  "utils/emails/user-signup.ts",
  "utils/emails/forgot-password.ts",
];

const consoleCalls = (source: string) => source.match(/console\.\w+\([\s\S]*?\);/g) ?? [];
// Field names and values that identify a person or open an account.
const PERSONAL =
  /firstName|lastName|\.email\b|\$\{email\}|userName|userEmail|JSON\.stringify\((payload|updateData|patientData)|requestData\)|adminsList\)|verificationCode\)|resetLink\)|"Received code|error\.detail/;

describe("server logs name no one", () => {
  test.each(files)("%s logs ids only", (rel) => {
    const source = readFileSync(join(webRoot, rel), "utf8");
    const offending = consoleCalls(source).filter((call) => PERSONAL.test(call));
    expect(offending).toEqual([]);
  });
});
