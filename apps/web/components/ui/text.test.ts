// Phase 3 of the design-system plan (docs/features/design-system/README.md): text roles on web.
// Text/Heading draw the generated text-<role> utilities; the shared title components default
// to roles; cn() treats the roles as font sizes so a caller's size replaces the role.
// (.test.ts with createElement: tsconfig excludes only *.test.ts.)
import { describe, expect, test } from "bun:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { webTextRoleClass, webTextRoles } from "@firstline/shared/theme";
import { cn } from "@/lib/utils";
import { Heading, Text, headingRoleForLevel, textClass, textRoleClass } from "./text";
import { PageHeader, SectionHeader } from "./page-header";
import { Value } from "./value";
import { Code, RecordId, shortId } from "./code";
import { CardDescription, CardTitle } from "./card";
import { Dialog, DialogTitle } from "./dialog";
import { Sheet, SheetTitle } from "./sheet";
import { Label } from "./label";
import { Badge } from "./badge";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const h = (type: any, props: Record<string, unknown> | null, ...children: React.ReactNode[]) =>
  React.createElement(type, props, ...children);
const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const classOf = (markup: string) => /class="([^"]*)"/.exec(markup)?.[1] ?? "";

describe("role classes", () => {
  test("textRoleClass names exactly the generated utilities", () => {
    expect(Object.values(textRoleClass).sort()).toEqual(webTextRoles.map(webTextRoleClass).sort());
  });

  test("cn() reads roles as font sizes: a later size replaces the role, colours stay", () => {
    expect(cn("text-card-title font-semibold", "text-sm")).toBe("font-semibold text-sm");
    expect(cn("text-body", "text-muted-foreground")).toBe("text-body text-muted-foreground");
    expect(cn("text-sm", "text-caption")).toBe("text-caption");
    expect(cn("text-page-title", "text-display")).toBe("text-display");
    expect(cn("text-label", "leading-tight")).toBe("text-label leading-tight");
  });

  test("textClass adds tone and tabular figures", () => {
    expect(textClass("caption", { tone: "muted" })).toBe("text-caption text-muted-foreground");
    expect(textClass("body", { tabular: true, className: "mt-1" })).toBe("text-body tabular-nums mt-1");
    expect(textClass("value", { tone: "warning" })).toBe("text-value text-warning-text");
  });
});

describe("Text and Heading", () => {
  test("Text defaults to body in a <p>, other roles in a <span>", () => {
    expect(html(h(Text, null, "Hi"))).toBe('<p class="text-body">Hi</p>');
    expect(html(h(Text, { role: "caption", tone: "muted" }, "5 min ago"))).toBe(
      '<span class="text-caption text-muted-foreground">5 min ago</span>',
    );
    expect(html(h(Text, { role: "reading", as: "div" }, "Long"))).toBe('<div class="text-reading">Long</div>');
  });

  test("role is the type role; the ARIA role is ariaRole", () => {
    expect(html(h(Text, { role: "label", ariaRole: "status" }, "Saved"))).toBe(
      '<span role="status" class="text-label">Saved</span>',
    );
  });

  test("Heading level and look are separate (W9)", () => {
    expect(headingRoleForLevel[1]).toBe("pageTitle");
    expect(html(h(Heading, { level: 1 }, "Patients"))).toBe(
      '<h1 class="text-page-title text-foreground">Patients</h1>',
    );
    expect(html(h(Heading, { level: 2 }, "Notes"))).toBe('<h2 class="text-section-title text-foreground">Notes</h2>');
    expect(html(h(Heading, { level: 1, role: "display" }, "Welcome"))).toBe(
      '<h1 class="text-display text-foreground">Welcome</h1>',
    );
  });
});

describe("PageHeader and SectionHeader", () => {
  test("PageHeader renders the h1 on the page title role, description muted, actions apart", () => {
    const out = html(h(PageHeader, { title: "Admin", description: "Settings", actions: h("button", null, "Go") }));
    expect(out).toContain('<h1 class="text-page-title text-foreground">Admin</h1>');
    expect(out).toContain('<p class="text-body text-muted-foreground max-w-prose">Settings</p>');
    expect(out).toContain("<button>Go</button>");
    expect(out.match(/<h1/g)?.length).toBe(1);
  });

  test("SectionHeader renders an h2 on sectionTitle with an optional count", () => {
    const out = html(h(SectionHeader, { title: "Allergies", count: 2 }));
    expect(out).toContain('<h2 class="text-section-title text-foreground">Allergies<span');
    expect(out).toContain("(2)</span>");
    expect(html(h(SectionHeader, { title: "Group", level: 3, role: "cardTitle" }))).toContain(
      '<h3 class="text-card-title text-foreground">Group</h3>',
    );
  });
});

describe("Value, Code, RecordId", () => {
  test("Value: caption label, tabular value role, unit muted, one LTR run", () => {
    const out = html(h("dl", null, h(Value, { label: "Pulse", unit: "/min" }, "78")));
    expect(out).toContain('<dt class="text-caption text-muted-foreground">Pulse</dt>');
    expect(out).toContain(
      '<dd class="text-value text-foreground tabular-nums flex items-center gap-1"><bdi dir="ltr">78',
    );
    expect(out).toContain('<span class="text-caption text-muted-foreground ml-1">/min</span></bdi></dd>');
  });

  test("Value outside a list and with a warning tone", () => {
    const out = html(h(Value, { label: "Temp", inList: false, tone: "warning", role: "body" }, "39.2 °C"));
    expect(out).toContain('<span class="text-caption text-muted-foreground">Temp</span>');
    expect(out).toContain('class="text-body text-warning-text tabular-nums');
  });

  test("Code and RecordId use the code role", () => {
    expect(html(h(Code, null, "T84.52XA"))).toBe('<code class="text-code">T84.52XA</code>');
    expect(html(h(RecordId, { value: "000017" }))).toBe(
      '<span class="inline-flex items-baseline gap-1.5"><span class="text-caption">Record no.</span><code class="text-code">000017</code></span>',
    );
  });

  test("shortId never shows a middle piece: the start plus an ellipsis (W6)", () => {
    expect(shortId("2744b5b2-60ed-5660-851f-f85aa1d9f355")).toBe("2744b5b2…");
    expect(shortId("abc")).toBe("abc");
    expect(shortId("123456789")).toBe("123456789");
  });
});

describe("shared components default to roles", () => {
  test("CardTitle: cardTitle (was text-2xl leading-none tracking-tight); a size override replaces it", () => {
    expect(classOf(html(h(CardTitle, null, "T")))).toBe("text-card-title font-semibold");
    expect(classOf(html(h(CardTitle, { className: "text-sm font-medium" }, "T")))).toBe("text-sm font-medium");
    expect(classOf(html(h(CardDescription, null, "D")))).toBe("text-body text-muted-foreground");
  });

  test("DialogTitle and SheetTitle: sectionTitle (were 18 px)", () => {
    expect(classOf(html(h(Dialog, null, h(DialogTitle, null, "T"))))).toBe("text-section-title font-semibold");
    expect(classOf(html(h(Dialog, null, h(DialogTitle, { className: "text-xl" }, "T"))))).toBe(
      "font-semibold text-xl",
    );
    expect(classOf(html(h(Sheet, null, h(SheetTitle, null, "T"))))).toBe(
      "text-section-title font-semibold text-foreground",
    );
  });

  test("Label: label role; a caller's size and weight win", () => {
    expect(classOf(html(h(Label, null, "Name")))).toBe(
      "text-label font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
    );
    expect(classOf(html(h(Label, { className: "text-sm font-normal" }, "Name")))).toBe(
      "peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-sm font-normal",
    );
  });

  test("Badge: caption with semibold, the same 12/16/600 as before", () => {
    expect(classOf(html(h(Badge, null, "New")))).toContain("text-caption font-semibold");
    expect(classOf(html(h(Badge, null, "New")))).not.toContain("text-xs");
  });
});
