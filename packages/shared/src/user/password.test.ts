import { describe, expect, test } from "bun:test";
import { changePasswordFormProblem, newPasswordProblem } from "./password";

describe("new password rule (same as the forgot-password reset)", () => {
  test("8 characters with a number is fine", () => {
    expect(newPasswordProblem("harbor-lamp-7")).toBeNull();
    expect(newPasswordProblem("abcdefg1")).toBeNull();
  });

  test("too short or without a number is refused", () => {
    expect(newPasswordProblem("abc1")).toContain("at least 8");
    expect(newPasswordProblem("harbor-lamp")).toContain("number");
  });
});

describe("change password form", () => {
  const ok = { currentPassword: "old-garden-4", newPassword: "harbor-lamp-7", confirmPassword: "harbor-lamp-7" };

  test("a complete form can be sent", () => {
    expect(changePasswordFormProblem(ok)).toBeNull();
  });

  test("current password is required", () => {
    expect(changePasswordFormProblem({ ...ok, currentPassword: "" })).toContain("current password");
  });

  test("the two new passwords must match", () => {
    expect(changePasswordFormProblem({ ...ok, confirmPassword: "harbor-lamp-8" })).toContain("do not match");
  });

  test("the new password must differ from the current one", () => {
    const same = { currentPassword: "harbor-lamp-7", newPassword: "harbor-lamp-7", confirmPassword: "harbor-lamp-7" };
    expect(changePasswordFormProblem(same)).toContain("different");
  });

  test("the new password follows the rule", () => {
    expect(changePasswordFormProblem({ ...ok, newPassword: "short1", confirmPassword: "short1" })).toContain("at least 8");
  });
});
