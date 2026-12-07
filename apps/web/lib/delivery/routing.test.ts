// apps/web/lib/delivery/routing.test.ts
import { describe, expect, test } from "bun:test";
import { routeChannels, type RoutingInput } from "./routing";

const base: RoutingInput = {
  botEnabled: true,
  mode: "bot_only",
  sendIds: ["linked", "device", "both", "neither"],
  quietIds: [],
  linked: new Set(["linked", "both"]),
  hasPushDevice: new Set(["device", "both"]),
  quietHoursBehavior: "drop",
};

describe("routeChannels", () => {
  test("bot switched off: Apple push for everyone, as before", () => {
    expect(routeChannels({ ...base, botEnabled: false })).toEqual({
      push: ["linked", "device", "both", "neither"],
      bot: [],
      botSilent: [],
    });
  });

  test("bot_only: Telegram for linked people, no Apple push", () => {
    expect(routeChannels(base)).toEqual({ push: [], bot: ["linked", "both"], botSilent: [] });
  });

  test("both: Apple push for everyone, plus Telegram for linked people", () => {
    expect(routeChannels({ ...base, mode: "both" })).toEqual({
      push: ["linked", "device", "both", "neither"],
      bot: ["linked", "both"],
      botSilent: [],
    });
  });

  test("push_first: Telegram only for linked people without a push device", () => {
    expect(routeChannels({ ...base, mode: "push_first" })).toEqual({
      push: ["device", "both", "neither"],
      bot: ["linked"],
      botSilent: [],
    });
  });

  test("quiet hours, drop: nothing for quiet people", () => {
    const r = routeChannels({ ...base, sendIds: [], quietIds: ["linked", "neither"] });
    expect(r).toEqual({ push: [], bot: [], botSilent: [] });
  });

  test("quiet hours, silent: a soundless Telegram message for linked quiet people only", () => {
    const r = routeChannels({
      ...base,
      sendIds: [],
      quietIds: ["linked", "neither"],
      quietHoursBehavior: "silent",
    });
    expect(r).toEqual({ push: [], bot: [], botSilent: ["linked"] });
  });
});
