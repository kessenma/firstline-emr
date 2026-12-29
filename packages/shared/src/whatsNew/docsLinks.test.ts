// The apps' links into the docs' What's new page land on a page and anchor that exist (W8).

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { releaseAnchor, WHATS_NEW_DOCS_URL, whatsNewDocsUrl } from "./docsLinks";

const docs = join(import.meta.dir, "../../../../apps/docs");

describe("whatsNewDocsUrl", () => {
  test("the page exists", () => {
    const path = new URL(WHATS_NEW_DOCS_URL).pathname.replace(/^\/|\/$/g, "");
    expect(existsSync(join(docs, "content/docs", `${path}.mdx`))).toBe(true);
  });

  test("the page gives each release the anchor the apps link to", () => {
    const component = readFileSync(join(docs, "components/whats-new.tsx"), "utf8");
    expect(component).toContain('"not-released-yet"');
    expect(component).toContain("`v${r.version}`");
  });

  test("addresses", () => {
    expect(releaseAnchor({ unreleased: true, version: null })).toBe("not-released-yet");
    expect(whatsNewDocsUrl({ unreleased: false, version: "1.2.0" })).toBe(
      "https://docs.firstline.care/about/whats-new/#v1.2.0",
    );
    expect(whatsNewDocsUrl()).toBe("https://docs.firstline.care/about/whats-new/");
  });
});
