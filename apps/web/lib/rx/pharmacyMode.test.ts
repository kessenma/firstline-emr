// apps/web/lib/rx/pharmacyMode.test.ts
// The pharmacist switch point (org-modules plan, D15): one mode today, and the two pharmacy page
// routes ask it before anything else.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { PHARMACY_MODES, pharmacyLinkOpen, pharmacyMode } from "./pharmacyMode";

const WEB = join(import.meta.dir, "..", "..");

describe("pharmacyMode", () => {
  test("is `link` (no pharmacist accounts), with no setting to read", () => {
    expect(pharmacyMode()).toBe("link");
    expect(PHARMACY_MODES).toEqual(["link"]);
  });

  test("the link-and-code page answers in the link mode", () => {
    expect(pharmacyLinkOpen()).toBe(true);
    expect(pharmacyLinkOpen("link")).toBe(true);
  });

  test("both pharmacy page routes ask it", () => {
    for (const file of ["app/rx-order/pharmacy/[uuid]/page.tsx", "app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts"]) {
      const code = readFileSync(join(WEB, file), "utf8");
      expect({ file, asks: /from "@\/lib\/rx\/pharmacyMode"/.test(code) && /pharmacyLinkOpen\(\)/.test(code) }).toEqual({ file, asks: true });
    }
    const route = readFileSync(join(WEB, "app/api/rx-order-qr-code/pharmacy/[uuid]/route.ts"), "utf8");
    // GET and PATCH each.
    expect(route.match(/if \(!pharmacyLinkOpen\(\)\) return LINK_CLOSED\(\);/g)?.length).toBe(2);
  });
});
