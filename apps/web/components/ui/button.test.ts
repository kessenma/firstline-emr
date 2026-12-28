// Phase 5a of the design-system plan (docs/features/design-system/README.md): the new Button
// intents exist, and every OLD variant and size name still draws exactly what it drew before.
//
// __fixtures__/button-legacy.base.json was made by rendering origin/typography/audit's
// button.tsx (557114d7) for every old variant x size (with and without a className, disabled,
// asChild). This file renders the current button.tsx the same way and compares byte for byte.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button, IconButton, buttonVariants } from "./button";

type Props = Record<string, unknown>;
const fixture: {
  classes: { props: Props; className: string }[];
  markup: { props: Props; html: string }[];
} = JSON.parse(readFileSync(join(import.meta.dir, "__fixtures__/button-legacy.base.json"), "utf8"));

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe("old variant and size names draw what they drew before Phase 5a", () => {
  test("the fixture covers every old variant x size", () => {
    const variants = new Set(fixture.classes.map((c) => String(c.props.variant)));
    const sizes = new Set(fixture.classes.map((c) => String(c.props.size)));
    expect(variants.size).toBe(18); // 17 names + none (the default)
    expect(sizes.size).toBe(5); // 4 names + none
    expect(fixture.classes.length).toBe(180);
  });

  test.each(fixture.classes.map((c) => [JSON.stringify(c.props), c] as const))(
    "buttonVariants(%s) is unchanged",
    (_name, c) => {
      expect(buttonVariants(c.props as Parameters<typeof buttonVariants>[0])).toBe(c.className);
    },
  );

  test.each(fixture.markup.map((m) => [JSON.stringify(m.props), m] as const))(
    "<Button %s> renders the same markup",
    (_name, m) => {
      const { child, ...props } = m.props as Props & { child?: string };
      const children = child ? React.createElement("a", { href: "/x" }, "Link") : "Label";
      let out: string;
      try {
        out = html(React.createElement(Button, props, children));
      } catch (e) {
        out = `THROWS: ${String((e as Error).message).split(".")[0]}`;
      }
      // A case that threw still throws; the words are the library's (React.Children.only
      // before @radix-ui/react-slot 1.2.5, "Slot failed to slot onto its children" from it on).
      if (m.html.startsWith("THROWS:")) expect(out.startsWith("THROWS:")).toBe(true);
      else expect(out).toBe(m.html);
    },
  );
});

const intents = ["primary", "secondary", "outline", "ghost", "destructive", "destructive-quiet", "link"] as const;
const sizes = ["sm", "md", "lg", "icon-sm", "icon", "icon-lg"] as const;

describe("new intents and sizes (D8)", () => {
  const legacyBase = buttonVariants({}).split(" ").slice(0, 16).join(" ");

  test.each(intents.flatMap((i) => sizes.map((s) => [i, s] as const)))("%s / %s", (intent, size) => {
    const cls = buttonVariants({ intent, size });
    expect(cls).not.toContain(legacyBase);
    // 2 px ring with a 2 px offset in the page colour (B11)
    expect(cls).toContain("focus-visible:ring-(length:--button-ring-width)");
    expect(cls).toContain("focus-visible:ring-offset-(length:--button-ring-offset)");
    expect(cls).toContain("focus-visible:ring-offset-background");
    // one line, never wrapped (B10); disabled by colour, not opacity (B15)
    expect(cls).toContain("whitespace-nowrap");
    expect(cls).not.toContain("opacity-50");
    // numbers come from the generated variables
    expect(cls).toContain(size.startsWith("icon") ? `size-(--button-height-${size})` : `h-(--button-height-${size})`);
    expect(cls).toContain("rounded-(--button-radius)");
  });

  test("md is the default size, and old size names map onto the new ones", () => {
    const md = buttonVariants({ intent: "primary", size: "md" });
    expect(buttonVariants({ intent: "primary" })).toBe(md);
    expect(buttonVariants({ intent: "primary", size: "default" })).toBe(md);
  });

  test("outline draws its edge in border-strong; destructive-quiet in the error text colour", () => {
    expect(buttonVariants({ intent: "outline" })).toContain("border-[hsl(var(--border-strong))]");
    expect(buttonVariants({ intent: "destructive-quiet" })).toContain("text-destructive");
    // no hover fill: red-600 on the grey accent drops to 4.4:1
    expect(buttonVariants({ intent: "destructive-quiet" })).not.toMatch(/hover:bg-/);
  });

  test("sm grows on touch screens (pointer: coarse)", () => {
    expect(buttonVariants({ intent: "ghost", size: "sm" })).toContain("pointer-coarse:h-(--button-height-sm-coarse)");
  });

  test("shape round only changes the corner", () => {
    const square = buttonVariants({ intent: "ghost", size: "icon" });
    const round = buttonVariants({ intent: "ghost", size: "icon", shape: "round" });
    expect(round.replace("rounded-full", "rounded-(--button-radius)")).toBe(square);
  });

  test("renders a plain button with the intent marked", () => {
    const out = html(React.createElement(Button, { intent: "secondary" }, "Save"));
    expect(out).toStartWith('<button class="');
    expect(out).toContain('data-intent="secondary"');
    expect(out).toEndWith(">Save</button>");
    expect(out).not.toContain('disabled=""');
    expect(out).not.toContain("aria-busy");
  });

  test("leftIcon and rightIcon sit around the label", () => {
    const out = html(
      React.createElement(
        Button,
        {
          intent: "outline",
          leftIcon: React.createElement("svg", { "data-left": "" }),
          rightIcon: React.createElement("svg", { "data-right": "" }),
        },
        "Send",
      ),
    );
    expect(out).toMatch(/<svg data-left=""><\/svg>Send<svg data-right=""><\/svg><\/button>$/);
  });

  test("loading: spinner in place of the leading icon, aria-busy, disabled", () => {
    const out = html(
      React.createElement(
        Button,
        { intent: "primary", loading: true, leftIcon: React.createElement("svg", { "data-left": "" }) },
        "Saving",
      ),
    );
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('disabled=""');
    expect(out).toContain("animate-spin");
    expect(out).not.toContain("data-left");
    expect(out).toContain("Saving</button>");
  });

  test("disabled without loading is not busy", () => {
    const out = html(React.createElement(Button, { intent: "primary", disabled: true }, "Add"));
    expect(out).toContain('disabled=""');
    expect(out).not.toContain("aria-busy");
  });

  test("asChild with a link keeps one element and the icon (the old Button threw here)", () => {
    const out = html(
      React.createElement(
        Button,
        { intent: "outline", size: "sm", asChild: true, leftIcon: React.createElement("svg", { "data-left": "" }) },
        React.createElement("a", { href: "/x" }, "Open"),
      ),
    );
    expect(out).toStartWith("<a ");
    expect(out).toContain('href="/x"');
    expect(out).toContain('<svg data-left=""></svg>Open</a>');
    expect(out).not.toContain("<button");
    expect(out).not.toContain('disabled="');
  });

  test("asChild + loading marks the link aria-disabled (a link has no disabled)", () => {
    const out = html(
      React.createElement(Button, { intent: "link", asChild: true, loading: true }, React.createElement("a", { href: "/x" }, "Go")),
    );
    expect(out).toContain('aria-disabled="true"');
    expect(out).toContain('aria-busy="true"');
  });
});

describe("IconButton", () => {
  test("label is the spoken name and the tooltip; ghost icon size by default", () => {
    const out = html(React.createElement(IconButton, { label: "Close", icon: React.createElement("svg") }));
    expect(out).toContain('aria-label="Close"');
    expect(out).toContain('title="Close"');
    expect(out).toContain('data-intent="ghost"');
    expect(out).toContain("size-(--button-height-icon)");
    expect(out).toContain("<svg></svg></button>");
  });

  test("sizes icon-sm and icon-lg, round shape, tooltip off", () => {
    const out = html(
      React.createElement(IconButton, {
        label: "Call",
        icon: React.createElement("svg"),
        size: "icon-lg",
        shape: "round",
        tooltip: false,
      }),
    );
    expect(out).toContain("size-(--button-height-icon-lg)");
    expect(out).toContain("rounded-full");
    expect(out).toContain('aria-label="Call"');
    expect(out).not.toContain("title=");
    expect(html(React.createElement(IconButton, { label: "x", icon: "x", size: "icon-sm" }))).toContain(
      "size-(--button-height-icon-sm)",
    );
  });

  test("loading swaps the icon for the spinner", () => {
    const out = html(
      React.createElement(IconButton, { label: "Refresh", icon: React.createElement("svg", { "data-icon": "" }), loading: true }),
    );
    expect(out).toContain("animate-spin");
    expect(out).not.toContain("data-icon");
    expect(out).toContain('aria-busy="true"');
  });
});
