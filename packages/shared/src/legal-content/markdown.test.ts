import { describe, expect, test } from "bun:test";
import { legalDocumentToMarkdown, parseLegalMarkdown, stripInlineMarkup } from "./markdown";
import { privacyPolicy } from "./privacy-policy";
import { termsOfService } from "./terms-of-service";

const opts = { fallbackTitle: "Fallback", lastUpdated: "1 Jan 2027", contactEmail: "a@b.org" };

describe("parseLegalMarkdown", () => {
  test("title, intro, sections and every block type", () => {
    const doc = parseLegalMarkdown(
      [
        "# My Terms",
        "",
        "Intro line one.",
        "",
        "## 1. First",
        "",
        "A paragraph",
        "with a line break.",
        "",
        "- one",
        "- two",
        "",
        "## 2. Second",
        "",
        "- **Access:** see your data.",
        "- **Deletion:** remove it.",
      ].join("\n"),
      opts,
    );
    expect(doc.title).toBe("My Terms");
    expect(doc.intro).toBe("Intro line one.");
    expect(doc.lastUpdated).toBe("1 Jan 2027");
    expect(doc.contactEmail).toBe("a@b.org");
    expect(doc.sections.map((s) => s.title)).toEqual(["1. First", "2. Second"]);
    expect(doc.sections[0].content).toEqual([
      { type: "paragraph", text: "A paragraph\nwith a line break." },
      { type: "list", items: ["one", "two"] },
    ]);
    expect(doc.sections[1].content).toEqual([
      {
        type: "labeledList",
        items: [
          { bold: "Access:", text: "see your data." },
          { bold: "Deletion:", text: "remove it." },
        ],
      },
    ]);
  });

  test("no title uses the fallback, no intro is omitted", () => {
    const doc = parseLegalMarkdown("## Only\n\nText", opts);
    expect(doc.title).toBe("Fallback");
    expect("intro" in doc).toBe(false);
  });

  test("a list with some unlabeled items is a plain list with markup stripped", () => {
    const doc = parseLegalMarkdown("## S\n\n- **A:** x\n- plain", opts);
    expect(doc.sections[0].content).toEqual([{ type: "list", items: ["A: x", "plain"] }]);
  });

  test("unsupported syntax is kept as plain text", () => {
    const doc = parseLegalMarkdown("## S\n\n| a | b |\n[link](http://x)\n### Small", opts);
    expect(doc.sections[0].content).toEqual([
      { type: "paragraph", text: "| a | b |\n[link](http://x)\n### Small" },
    ]);
  });

  test("CRLF input and indented continuation lines", () => {
    const doc = parseLegalMarkdown("## S\r\n\r\n- first\r\n  continued\r\n- second", opts);
    expect(doc.sections[0].content).toEqual([{ type: "list", items: ["first continued", "second"] }]);
  });

  test("a second # line is not a title", () => {
    const doc = parseLegalMarkdown("# One\n\n## S\n\n# Two", opts);
    expect(doc.title).toBe("One");
    expect(doc.sections[0].content).toEqual([{ type: "paragraph", text: "# Two" }]);
  });
});

describe("stripInlineMarkup", () => {
  test("bold, underscore bold and italics", () => {
    expect(stripInlineMarkup("a **b** __c__ *d* e*f")).toBe("a b c d e*f");
  });
});

describe("round trip of the built-in documents", () => {
  for (const doc of [privacyPolicy, termsOfService]) {
    test(doc.title, () => {
      const back = parseLegalMarkdown(legalDocumentToMarkdown(doc), {
        fallbackTitle: "x",
        lastUpdated: doc.lastUpdated,
        contactEmail: doc.contactEmail,
      });
      expect(back).toEqual(doc);
    });
  }
});
