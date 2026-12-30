// apps/web/lib/notifications/catalog.web.test.ts
// The notice catalog (@firstline/shared/notifications) against this app: its row types are the
// database's, and every link it builds is a page the web app has (an app/ folder with a page
// file). The old link forms resolve too (redirect pages), and land on a page that exists.
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  LEGACY_NOTICE_LINKS,
  NOTICE_KIND_IDS,
  NOTICE_ROW_TYPES,
  legacyNoticeRedirect,
  noticeKind,
  noticeLinks,
} from "@firstline/shared/notifications";
import { notificationTypeEnum } from "@/db/schema/notifications";

const appDir = join(import.meta.dir, "..", "..", "app");
const PAGE_FILES = ["page.tsx", "page.ts", "page.jsx", "page.js"];

/** True when some folder under app/ serves this path with a page. */
function servesPage(pathname: string, dir: string = appDir): boolean {
  const segments = pathname.split("/").filter(Boolean);
  const walk = (d: string, rest: string[]): boolean => {
    const entries = readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory());
    if (rest.length === 0) {
      if (PAGE_FILES.some((f) => existsSync(join(d, f)))) return true;
      return entries.some((e) => /^\(.+\)$/.test(e.name) && walk(join(d, e.name), rest));
    }
    const [seg, ...tail] = rest;
    return entries.some((e) => {
      const p = join(d, e.name);
      if (e.name === seg) return walk(p, tail);
      if (/^\(.+\)$/.test(e.name)) return walk(p, rest);
      if (/^\[\[?\.\.\.[^\]]+\]\]?$/.test(e.name)) return PAGE_FILES.some((f) => existsSync(join(p, f)));
      if (/^\[[^.\]]+\]$/.test(e.name)) return walk(p, tail);
      return false;
    });
  };
  return walk(dir, segments);
}

const pathOf = (link: string) => new URL(link, "http://localhost").pathname;

describe("notice catalog on the web", () => {
  test("row types are the database's notification types", () => {
    expect([...NOTICE_ROW_TYPES].sort()).toEqual([...notificationTypeEnum.enumValues].sort());
  });

  test("the route finder itself tells pages from non-pages", () => {
    expect(servesPage("/my-cases")).toBe(true);
    expect(servesPage("/patient/abc")).toBe(true);
    expect(servesPage("/no-such-page")).toBe(false);
    expect(servesPage("/patient")).toBe(false);
  });

  test("every sample link of every kind is a page the web app has", () => {
    const missing: string[] = [];
    for (const id of NOTICE_KIND_IDS) {
      const k = noticeKind(id);
      const link = k.link?.(k.sample.params);
      if (link && !servesPage(pathOf(link))) missing.push(`${id}: ${link}`);
    }
    expect(missing).toEqual([]);
  });

  test("every link builder gives a page the web app has", () => {
    const links = [
      noticeLinks.patient("p1"),
      noticeLinks.patientSection("p1", "medications"),
      noticeLinks.patientDashboard(),
      noticeLinks.myCases(),
      noticeLinks.messages(),
      noticeLinks.messagesThread("t1"),
      noticeLinks.adminNotifications(),
      noticeLinks.myProfile(),
      noticeLinks.myProfileTwoFactorAgain(),
      noticeLinks.admin(),
      noticeLinks.adminSection("new-signups"),
      noticeLinks.anesthesiaSettings("m1"),
      noticeLinks.anesthesiaSettings(null),
      noticeLinks.notifications(),
    ];
    expect(links.filter((l) => !servesPage(pathOf(l)))).toEqual([]);
    // Each builder is in the list above.
    expect(Object.keys(noticeLinks).length).toBe(13);
  });

  test("old link forms open a page that sends them on to a page that exists", () => {
    const samples = [
      "/admin/new-signups",
      "/admin/user-feedback",
      "/admin-dashboard?section=profileUpdateRequests&requestId=r1",
      "/missions/m1",
    ];
    expect(samples.length).toBe(LEGACY_NOTICE_LINKS.length);
    for (const s of samples) {
      const url = new URL(s, "http://localhost");
      expect([s, servesPage(url.pathname)]).toEqual([s, true]);
      const to = legacyNoticeRedirect(url.pathname, url.search);
      expect(to).not.toBeNull();
      expect([s, servesPage(pathOf(to!))]).toEqual([s, true]);
    }
  });
});
