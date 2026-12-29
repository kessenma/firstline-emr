// The Time display setting is rendered on the server, then hydrated in the browser. Its line
// "This device is <zone>. A case at 09:30 in Amman shows as <time>" used the server's zone
// (UTC in production) on the server and the browser's on the client: React error #418 and a
// redrawn page on /my-profile whenever the two differed.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SessionProvider } from "next-auth/react";
import { deviceZone } from "@/components/my-cases/dayTimes";
import { useDeviceZone } from "@/components/my-cases/useDeviceZone";
import TimeDisplaySetting, { timeDisplayNote } from "./TimeDisplaySetting";

const h = React.createElement;

describe("time display words on the server and in the browser", () => {
  test("useDeviceZone gives nothing on the server, so both renders agree", () => {
    function Zone() {
      return h("span", null, useDeviceZone() ?? "none yet");
    }
    expect(renderToString(h(Zone))).toBe("<span>none yet</span>");
  });

  test("the setting's server render names no zone and no example time", () => {
    const zone = deviceZone();
    const html = renderToString(
      h(SessionProvider, { session: null, refetchOnWindowFocus: false, children: h(QueryClientProvider, { client: new QueryClient() }, h(TimeDisplaySetting)) }),
    );
    expect(html).toContain("Time display");
    expect(html).toContain(timeDisplayNote(null, null).replace(/'/g, "&#x27;"));
    expect(html).not.toContain(`This device is ${zone}.`);
    expect(html).not.toContain("shows as");
  });

  test("in the browser the line names the zone and the example", () => {
    expect(timeDisplayNote("Asia/Tokyo", "15:30")).toBe(
      "Mission time is the mission's own zone; This device is Asia/Tokyo. A case at 09:30 in Amman shows as 15:30.",
    );
    expect(timeDisplayNote("Asia/Tokyo", null)).toBe(timeDisplayNote(null, null));
  });

  test("the setting reads the zone through the hook, not deviceZone() in render", () => {
    const source = readFileSync(join(import.meta.dir, "TimeDisplaySetting.tsx"), "utf8");
    expect(source).toContain("const device = useDeviceZone();");
    expect(source).not.toMatch(/const device = deviceZone\(\)/);
  });
});
