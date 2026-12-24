// A production server hands out encrypted sync and call addresses only; development mode passes
// plain ones (lib/org/serviceAddress.ts), and the profile, the call routes, Server Setup and the
// start-up log follow it.
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  _resetServiceAddressWarnings,
  callAddressProblem,
  isPlainAddress,
  logRefusedServiceAddresses,
  plainAddressMessage,
  plainServiceSettings,
  servedAddress,
} from "./serviceAddress";

const PROD = { NODE_ENV: "production" };
const DEV = { NODE_ENV: "development" };
const webRoot = join(import.meta.dir, "..", "..");

let errors: string[] = [];
let spy: ReturnType<typeof spyOn>;
beforeEach(() => {
  _resetServiceAddressWarnings();
  errors = [];
  spy = spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    errors.push(args.map(String).join(" "));
  });
});
afterEach(() => spy.mockRestore());

describe("which addresses are plain", () => {
  test.each([
    ["http://sync.example.org", true],
    ["ws://calls.example.org", true],
    ["  HTTP://sync.example.org", true],
    ["https://sync.example.org", false],
    ["wss://calls.example.org", false],
    ["", false],
    [null, false],
  ])("%p plain: %p", (url, plain) => {
    expect(isPlainAddress(url)).toBe(plain);
  });
});

describe("a production server", () => {
  test("refuses a plain sync or call address and logs it once, naming the setting only", () => {
    expect(servedAddress("PUBLIC_POWERSYNC_URL", "http://sync.example.org", PROD)).toBeNull();
    expect(servedAddress("PUBLIC_POWERSYNC_URL", "http://sync.example.org", PROD)).toBeNull();
    expect(servedAddress("NEXT_PUBLIC_LIVEKIT_URL", "ws://calls.example.org", PROD)).toBeNull();
    expect(errors).toEqual([
      `[settings] ${plainAddressMessage("PUBLIC_POWERSYNC_URL")}`,
      `[settings] ${plainAddressMessage("NEXT_PUBLIC_LIVEKIT_URL")}`,
    ]);
    expect(errors.join(" ")).not.toContain("example.org");
  });

  test("keeps encrypted addresses and says nothing", () => {
    expect(servedAddress("PUBLIC_POWERSYNC_URL", "https://sync.example.org", PROD)).toBe("https://sync.example.org");
    expect(servedAddress("NEXT_PUBLIC_LIVEKIT_URL", "wss://calls.example.org", PROD)).toBe("wss://calls.example.org");
    expect(servedAddress("PUBLIC_POWERSYNC_URL", "", PROD)).toBeNull();
    expect(errors).toEqual([]);
  });

  test("won't start a call over a plain address, from either call setting", () => {
    expect(callAddressProblem({ ...PROD, NEXT_PUBLIC_LIVEKIT_URL: "ws://calls.example.org" })).toBe(
      plainAddressMessage("NEXT_PUBLIC_LIVEKIT_URL"),
    );
    expect(callAddressProblem({ ...PROD, LIVEKIT_URL: "ws://calls.example.org" })).toBe(plainAddressMessage("LIVEKIT_URL"));
    // The browser-facing setting wins when both are set, as in lib/calls.ts.
    expect(callAddressProblem({ ...PROD, NEXT_PUBLIC_LIVEKIT_URL: "wss://calls.example.org", LIVEKIT_URL: "http://livekit:7880" })).toBeNull();
    expect(callAddressProblem(PROD)).toBeNull(); // not set: the routes say so themselves
  });

  test("logs each refused setting at start", () => {
    logRefusedServiceAddresses({ ...PROD, PUBLIC_POWERSYNC_URL: "http://s.example.org", LIVEKIT_URL: "ws://c.example.org" });
    expect(errors).toEqual([
      `[settings] ${plainAddressMessage("PUBLIC_POWERSYNC_URL")}`,
      `[settings] ${plainAddressMessage("LIVEKIT_URL")}`,
    ]);
  });
});

describe("development mode", () => {
  test("passes plain addresses on and logs nothing", () => {
    expect(servedAddress("PUBLIC_POWERSYNC_URL", "http://localhost:6061", DEV)).toBe("http://localhost:6061");
    expect(servedAddress("NEXT_PUBLIC_LIVEKIT_URL", "ws://localhost:7880", DEV)).toBe("ws://localhost:7880");
    expect(callAddressProblem({ ...DEV, LIVEKIT_URL: "ws://localhost:7880" })).toBeNull();
    logRefusedServiceAddresses({ ...DEV, PUBLIC_POWERSYNC_URL: "http://localhost:6061" });
    expect(errors).toEqual([]);
    expect(plainServiceSettings({ ...DEV, PUBLIC_POWERSYNC_URL: "http://localhost:6061" })).toEqual([
      { name: "PUBLIC_POWERSYNC_URL", refused: false },
    ]);
  });
});

describe("where the rule is applied", () => {
  const source = (rel: string) => readFileSync(join(webRoot, rel), "utf8");

  test("the profile hands out sync and call addresses only through it", () => {
    const s = source("lib/org/profile.ts");
    expect(s).toContain('powersync: servedAddress("PUBLIC_POWERSYNC_URL", envUrl("PUBLIC_POWERSYNC_URL"))');
    expect(s).toContain('livekit: servedAddress("NEXT_PUBLIC_LIVEKIT_URL", envUrl("NEXT_PUBLIC_LIVEKIT_URL"))');
  });

  test.each([
    ["app/api/calls/route.ts", "sendVoipCallPush"],
    ["app/api/calls/[id]/token/route.ts", "mintStaffCallToken({"],
    ["app/api/calls/[id]/accept/route.ts", "db."],
    ["app/api/video-call/start/route.ts", "denyUnlessChartAccess("],
    ["app/api/video-call/join/route.ts", "getLiveKitConfig()"],
  ])("%s refuses before it works on the call", (rel, firstWork) => {
    const s = source(rel);
    const check = s.indexOf("const callAddressRefused = callAddressProblem();");
    expect(check).toBeGreaterThan(-1);
    const handler = s.indexOf("export async function POST");
    const work = s.indexOf(firstWork, handler);
    expect(check).toBeGreaterThan(handler);
    expect(check).toBeLessThan(work);
    expect(s).toContain("return NextResponse.json({ error: callAddressRefused }, { status: 503 });");
  });

  test("the server logs refused settings at start", () => {
    expect(source("instrumentation.ts")).toContain("logRefusedServiceAddresses()");
  });
});
