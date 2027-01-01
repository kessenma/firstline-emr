// Each web admin confirmation (admin parity W1): the words are the phone admin's, the action
// doesn't run until confirmed, and Cancel does nothing.
import { describe, expect, mock, test } from "bun:test";
import { confirmControls, type ConfirmRequest } from "./confirmAction";
import {
  addAdminRequest,
  approveSignupsRequest,
  clearExpiredLinksRequest,
  clearTranslationCacheRequest,
  deleteProfileRequestRequest,
  personName,
  reinstateRequest,
  removeAdminRequest,
} from "./confirmRequests";

/** Asks, cancels, asks again and confirms; returns how often the action ran at each point. */
function answer(build: (run: () => void) => ConfirmRequest) {
  const holder: { current: ConfirmRequest | null } = { current: null };
  const controls = confirmControls(holder, () => {});
  const run = mock(() => {});
  const req = build(run);
  controls.ask(req);
  const afterAsk = run.mock.calls.length;
  controls.cancel();
  const afterCancel = run.mock.calls.length;
  controls.ask(req);
  controls.confirm();
  const afterConfirm = run.mock.calls.length;
  return { req, afterAsk, afterCancel, afterConfirm };
}

const cases: {
  name: string;
  build: (run: () => void) => ConfirmRequest;
  title: string;
  description: string;
  actionLabel: string;
}[] = [
  {
    name: "approve new signups (one)",
    build: (run) => approveSignupsRequest(1, run),
    title: "Confirm Approval",
    description: "Are you sure you want to approve 1 user?",
    actionLabel: "Approve (1)",
  },
  {
    name: "approve new signups (several)",
    build: (run) => approveSignupsRequest(3, run),
    title: "Confirm Approval",
    description: "Are you sure you want to approve 3 users?",
    actionLabel: "Approve (3)",
  },
  {
    name: "reinstate one denied user",
    build: (run) => reinstateRequest({ name: "Sara Ali" }, run),
    title: "Confirm Reinstatement",
    description: "Reinstate Sara Ali? They will be able to access the system again.",
    actionLabel: "Reinstate",
  },
  {
    name: "reinstate the selected denied users",
    build: (run) => reinstateRequest({ count: 2 }, run),
    title: "Confirm Reinstatement",
    description:
      "Are you sure you want to reinstate 2 users? They will be able to access the system again.",
    actionLabel: "Reinstate",
  },
  {
    name: "add an admin",
    build: (run) => addAdminRequest("Sara Ali", run),
    title: "Confirm Add Admin",
    description: "Are you sure you want to make Sara Ali an admin?",
    actionLabel: "Add Admin",
  },
  {
    name: "remove an admin",
    build: (run) => removeAdminRequest("Sara Ali", run),
    title: "Confirm Remove Admin",
    description: "Are you sure you want to remove Sara Ali from admin role?",
    actionLabel: "Remove",
  },
  {
    name: "delete a profile request",
    build: (run) => deleteProfileRequestRequest(run),
    title: "Delete Request",
    description: "Are you sure you want to delete this request? This action cannot be undone.",
    actionLabel: "Delete",
  },
  {
    name: "clear the translation cache",
    build: (run) => clearTranslationCacheRequest(run),
    title: "Clear Cache",
    description: "Are you sure you want to clear the translation cache?",
    actionLabel: "Clear",
  },
  {
    name: "clear expired reset links",
    build: (run) => clearExpiredLinksRequest(run),
    title: "Clear Expired Links",
    description: "Clear all expired password reset links from the system?",
    actionLabel: "Clear",
  },
];

describe("web admin confirmations", () => {
  for (const c of cases) {
    test(`${c.name}: asks with the phone's words, runs only when confirmed`, () => {
      const { req, afterAsk, afterCancel, afterConfirm } = answer(c.build);
      expect(req.title).toBe(c.title);
      expect(req.description).toBe(c.description);
      expect(req.actionLabel).toBe(c.actionLabel);
      expect(afterAsk).toBe(0);
      expect(afterCancel).toBe(0);
      expect(afterConfirm).toBe(1);
    });
  }
});

describe("personName", () => {
  test("first and last name, else the fallback", () => {
    expect(personName({ firstName: "Sara", lastName: "Ali" })).toBe("Sara Ali");
    expect(personName({ firstName: "Sara", lastName: null })).toBe("Sara");
    expect(personName({ firstName: " ", lastName: "" }, "sara@example.test")).toBe("sara@example.test");
    expect(personName({})).toBe("this person");
  });
});
