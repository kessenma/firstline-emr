import { describe, expect, test } from "bun:test";
import {
  RESTORE_WINDOW_MINUTES,
  RESTORE_WINDOW_MS,
  observationRestoreDeadline,
  restoreDeadline,
} from "@firstline/shared/visits";
import { restoreRefusal, type RemovedVisitFacts } from "./restore";

const removedAt = new Date("2026-12-14T10:00:00Z");
const removed: RemovedVisitFacts = {
  status: "entered_in_error",
  removedAt,
  removedById: "u-remover",
  removedFromStatus: "finished",
};
const remover = { id: "u-remover", isAdmin: false };
const other = { id: "u-other", isAdmin: false };
const admin = { id: "u-admin", isAdmin: true };
const after = (min: number, extraMs = 0) => new Date(removedAt.getTime() + min * 60_000 + extraMs);

describe("restore guard (Q95)", () => {
  test("the window is 20 minutes", () => {
    expect(RESTORE_WINDOW_MINUTES).toBe(20);
    expect(RESTORE_WINDOW_MS).toBe(20 * 60_000);
  });

  test("the person who removed it may restore within the window, up to and including 20 minutes", () => {
    expect(restoreRefusal(removed, remover, after(0))).toBeNull();
    expect(restoreRefusal(removed, remover, after(19, 59_999))).toBeNull();
    expect(restoreRefusal(removed, remover, after(20))).toBeNull();
  });

  test("after the window it is refused, for the remover and for an admin", () => {
    expect(restoreRefusal(removed, remover, after(20, 1))).toBe("restore_expired");
    expect(restoreRefusal(removed, admin, after(60))).toBe("restore_expired");
  });

  test("someone else is refused; an admin may restore anyone's removal", () => {
    expect(restoreRefusal(removed, other, after(1))).toBe("restore_not_allowed");
    expect(restoreRefusal(removed, admin, after(1))).toBeNull();
    // A removal whose account is gone (removed_by_id set null) is for admins only.
    expect(restoreRefusal({ ...removed, removedById: null }, remover, after(1))).toBe("restore_not_allowed");
    expect(restoreRefusal({ ...removed, removedById: null }, admin, after(1))).toBeNull();
  });

  test("someone else gets 'not allowed' even after the window (no timing hints)", () => {
    expect(restoreRefusal(removed, other, after(90))).toBe("restore_not_allowed");
  });

  test("a visit removed before removals were recorded can't be restored by anyone", () => {
    const old = { ...removed, removedAt: null, removedById: null, removedFromStatus: null };
    expect(restoreRefusal(old, admin, after(1))).toBe("restore_unavailable");
    expect(restoreRefusal({ ...removed, removedFromStatus: null }, remover, after(1))).toBe("restore_unavailable");
  });

  test("a visit that isn't removed needs no restore", () => {
    expect(restoreRefusal({ ...removed, status: "finished" }, other, after(90))).toBeNull();
  });

  test("restoreDeadline: removal time + 20 minutes, only for a removed visit", () => {
    expect(restoreDeadline({ status: "entered_in_error", removedAt: removedAt.toISOString() })).toBe("2026-12-14T10:20:00.000Z");
    expect(restoreDeadline({ status: "entered_in_error", removedAt: null })).toBeNull();
    expect(restoreDeadline({ status: "entered_in_error" })).toBeNull();
    expect(restoreDeadline({ status: "finished", removedAt: removedAt.toISOString() })).toBeNull();
  });

  test("observationRestoreDeadline: the same 20 minutes for a single removed reading (Q108)", () => {
    expect(observationRestoreDeadline({ status: "entered_in_error", removedAt: removedAt.toISOString() })).toBe(
      "2026-12-14T10:20:00.000Z",
    );
    expect(observationRestoreDeadline({ status: "entered_in_error", removedAt: null })).toBeNull();
    expect(observationRestoreDeadline({ status: "entered_in_error" })).toBeNull();
    expect(observationRestoreDeadline({ status: "final", removedAt: removedAt.toISOString() })).toBeNull();
  });
});
