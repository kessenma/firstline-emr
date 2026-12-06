import { describe, expect, test } from "bun:test";
import { calleeDelivery, callNoticeTargets } from "./callRouting";

const callees = [
  { id: "voip", notificationsAllowed: true, hasVoipDevice: true },
  { id: "tg", notificationsAllowed: true, hasVoipDevice: false },
  { id: "off", notificationsAllowed: false, hasVoipDevice: false },
  { id: "none", notificationsAllowed: true, hasVoipDevice: false },
];
const linked = new Set(["voip", "tg", "off"]);

describe("call notices", () => {
  test("push_first: only those the app can't ring", () => {
    expect(callNoticeTargets({ mode: "push_first", callees, linked })).toEqual(["tg"]);
  });
  test("bot_only and both: everyone linked who allows calls", () => {
    expect(callNoticeTargets({ mode: "bot_only", callees, linked })).toEqual(["voip", "tg"]);
    expect(callNoticeTargets({ mode: "both", callees, linked })).toEqual(["voip", "tg"]);
  });
  test("call notifications off means no Telegram either", () => {
    expect(callNoticeTargets({ mode: "both", callees, linked })).not.toContain("off");
  });
  test("per-callee delivery for the caller's screen", () => {
    const tg = new Set(["tg"]);
    expect(callees.map((c) => calleeDelivery(c, tg))).toEqual([
      "ringing",
      "notified",
      "unreachable",
      "unreachable",
    ]);
  });
});
