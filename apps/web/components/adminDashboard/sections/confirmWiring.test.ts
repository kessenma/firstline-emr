// Each confirmed action is wired through the section's confirm dialog: the button asks with the
// request (confirmRequests.ts) and the view draws <ConfirmActionDialog />. A button that calls
// the action straight away again fails here. (The dialog's own behaviour: confirmAction.test.ts.)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const read = (rel: string) => readFileSync(join(import.meta.dir, rel), "utf8");

const views: { file: string; asks: string[]; neverDirect: RegExp[] }[] = [
  {
    file: "new-signups/NewSignupsView.tsx",
    asks: ["approveSignupsRequest("],
    neverDirect: [/onClick=\{\s*\(\)\s*=>\s*handleBulkAction\(\s*"approve-users"/],
  },
  {
    file: "denied-users/DeniedDoctorsTriageEvacView.tsx",
    asks: ["reinstateRequest({ name:", "reinstateRequest({ count:"],
    neverDirect: [/onClick=\{\s*\(\)\s*=>\s*handleReApproveUsers\(/],
  },
  {
    file: "admin-management/AdminManagementView.tsx",
    asks: ["addAdminRequest(", "removeAdminRequest("],
    neverDirect: [
      /onClick=\{\s*\(\)\s*=>\s*handleRemoveAdmin\(/,
      /onClick=\{\s*\(\)\s*=>\s*\{\s*handleAddAdmin\(/,
    ],
  },
  {
    file: "profile-update-requests/ProfileUpdateRequestsView.tsx",
    asks: ["deleteProfileRequestRequest("],
    neverDirect: [/onClick=\{\s*\(\)\s*=>\s*handleDelete\(/],
  },
  {
    file: "translation-service/TranslationServiceView.tsx",
    asks: ["clearTranslationCacheRequest("],
    neverDirect: [/onClick=\{\s*handleClearCache\s*\}/, /onClick=\{\s*\(\)\s*=>\s*(handleClearCache|clearCache)\(/],
  },
  {
    file: "forgot-password/ForgotPasswordView.tsx",
    asks: ["clearExpiredLinksRequest("],
    neverDirect: [/onClick=\{\s*\(\)\s*=>\s*clearExpiredLinks\(/, /onClick=\{\s*clearExpiredLinks\s*\}/],
  },
];

describe("confirmed actions go through the confirm dialog", () => {
  for (const v of views) {
    test(v.file, () => {
      const src = read(v.file);
      expect(src).toContain("useConfirmAction()");
      expect(src).toContain("<ConfirmActionDialog confirm={confirm} />");
      expect(src).toContain("confirm.ask(");
      for (const ask of v.asks) expect(src).toContain(ask);
      for (const direct of v.neverDirect) expect(src).not.toMatch(direct);
    });
  }

  test("new signups has the Select All button", () => {
    const src = read("new-signups/NewSignupsView.tsx");
    expect(src).toContain("onClick={handleSelectAll}");
    expect(src).toContain("selectAllLabel(isAllSelected, newSignups.length)");
  });
});
