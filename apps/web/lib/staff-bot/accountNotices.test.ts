// Telegram notices to a person whose sign-in an administrator changed
// (lib/staff-bot/accountNotices.ts): only when linked to the running bot, and
// a failure never reaches the reset.
import { describe, expect, test } from "bun:test";
import { accountNoticeText, sendAccountNotice, type AccountNoticeDeps } from "./accountNotices";
import type { OutboxMessage } from "./outbox";

const USER = "11111111-1111-4111-8111-111111111111";

function deps(
  options: { isLinked?: boolean; enabled?: boolean; over?: Partial<AccountNoticeDeps> } = {},
) {
  const { isLinked = true, enabled = true, over = {} } = options;
  const sent: OutboxMessage[] = [];
  const d: AccountNoticeDeps = {
    getSettings: async () =>
      ({ enabled, botId: 42 }) as Awaited<ReturnType<AccountNoticeDeps["getSettings"]>>,
    linked: async (ids: string[]) => new Set(isLinked ? ids : []),
    orgName: async () => "Hope Clinic",
    enqueue: async (messages) => {
      sent.push(...messages);
      return messages.map(() => "id");
    },
    ...over,
  };
  return { d, sent };
}

describe("account notices in the staff bot", () => {
  test("each says what happened and what to do if it wasn't asked for", () => {
    expect(accountNoticeText("two_factor_reset", "Hope Clinic")).toBe(
      "An administrator at Hope Clinic reset your two-factor sign-in.\n\n" +
        "If you didn't ask for this, tell an administrator straight away.",
    );
    expect(accountNoticeText("password_reset_email", null)).toContain(
      "An administrator sent a password reset code to your email.",
    );
    expect(accountNoticeText("password_reset_link", null)).toContain(
      "An administrator made a password reset link for your account.",
    );
    for (const kind of ["two_factor_reset", "password_reset_email", "password_reset_link"] as const) {
      expect(accountNoticeText(kind, null)).toContain("tell an administrator straight away");
    }
  });

  test("linked: one message to that person", async () => {
    const { d, sent } = deps();
    expect(await sendAccountNotice(USER, "two_factor_reset", d)).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ userId: USER, kind: "account_notice" });
    expect(sent[0].text).toContain("Hope Clinic");
    expect(sent[0].buttonUrl ?? null).toBeNull();
  });

  test("not linked, or the bot switched off: nothing", async () => {
    for (const options of [{ isLinked: false }, { enabled: false }]) {
      const { d, sent } = deps(options);
      expect(await sendAccountNotice(USER, "password_reset_link", d)).toBe(false);
      expect(sent).toHaveLength(0);
    }
    const none = deps({ over: { getSettings: async () => null } });
    expect(await sendAccountNotice(USER, "password_reset_link", none.d)).toBe(false);
  });

  test("a failure is swallowed", async () => {
    const { d } = deps({
      over: {
        enqueue: async () => {
          throw new Error("database down");
        },
      },
    });
    expect(await sendAccountNotice(USER, "password_reset_email", d)).toBe(false);
    const broken = deps({
      over: {
        getSettings: async () => {
          throw new Error("no table");
        },
      },
    });
    expect(await sendAccountNotice(USER, "two_factor_reset", broken.d)).toBe(false);
  });
});
