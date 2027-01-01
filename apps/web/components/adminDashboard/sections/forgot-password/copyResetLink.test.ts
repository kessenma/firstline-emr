// Password & 2FA Reset: a person's reset link has a Copy button beside it (the phone has one).
// What lands on the clipboard is checked in the browser pass (CopyButton writes textToCopy).
import { describe, expect, mock, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const LINK = "http://localhost:3205/auth/reset-password?token=made-up-for-the-test";

let state: Record<string, unknown> = {};
mock.module("./ForgotPasswordViewModel", () => ({
  useForgotPasswordViewModel: () => state,
}));

const person = {
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  firstName: "Pat",
  lastName: "Person",
  email: "pat@example.test",
  accountType: "Triage",
  passwordResetCount: 1,
};

function setState(user: Record<string, unknown> | null) {
  state = {
    token: undefined,
    searchQuery: "",
    setSearchQuery: () => {},
    selectedUser: user,
    handleSearch: async () => {},
    generateResetLink: async () => {},
    clearExpiredLinks: async () => {},
    loading: false,
    handleLogout: () => {},
    sendResetEmail: async () => {},
  };
}

async function render() {
  const { default: View } = await import("./ForgotPasswordView");
  return renderToStaticMarkup(React.createElement(View));
}

describe("copy the reset link", () => {
  test("a Copy button sits beside the link", async () => {
    setState({ ...person, resetLink: LINK, resetLinkExpiration: "2099-01-01T00:00:00.000Z" });
    const html = await render();
    expect(html).toContain('aria-label="Copy Reset link"');
    // Next to the link it copies.
    const link = html.indexOf(`href="${LINK}"`);
    const copy = html.indexOf('aria-label="Copy Reset link"');
    expect(link).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(link);
    expect(html.indexOf("Expires on:")).toBeGreaterThan(copy);
  });

  test("no link yet: no Copy button, the Generate button instead", async () => {
    setState({ ...person });
    const html = await render();
    expect(html).not.toContain("Copy Reset link");
    expect(html).toContain("Generate Reset Link");
  });
});
