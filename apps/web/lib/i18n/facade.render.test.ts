// apps/web/lib/i18n/facade.render.test.ts
//
// The i18n facade drawn by React on the server: each render takes its language from its own
// request, never from a shared place (docs/features/languages, finding F9), and English comes
// out as it was written.
import { describe, expect, spyOn, test } from "bun:test";
import React, { Suspense, use } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { createI18n, getLanguage, plural, stripIsolates, t, type I18n } from "@firstline/shared/i18n";
import { I18nContext, __t, __tx } from "@firstline/shared/i18n/auto";
import { Clinical, T } from "@firstline/shared/i18n/react";

const h = React.createElement;

const AR = createI18n("ar", {
  Save: "حفظ",
  "Hello {name}, welcome": "مرحبًا {name}، أهلًا بك",
  "Search patients": "ابحث عن المرضى",
  "{count, plural, one {# patient} other {# patients}}":
    "{count, plural, zero {لا مرضى} one {مريض واحد} two {مريضان} few {# مرضى} many {# مريضًا} other {# مريض}}",
  "Read the <0>terms</0> first": "اقرأ <0>الشروط</0> أولًا",
});
const DE = createI18n("de", {
  Save: "Speichern",
  "Hello {name}, welcome": "Hallo {name}, willkommen",
  "Search patients": "Patienten suchen",
  "{count, plural, one {# patient} other {# patients}}": "{count, plural, one {# Patient} other {# Patienten}}",
  "Read the <0>terms</0> first": "Lesen Sie zuerst die <0>Bedingungen</0>",
});

/** A screen as the build-time marker leaves it, plus the hand marks. */
function Screen({ name }: { name: string }) {
  return h(
    "main",
    null,
    h("h1", null, __tx("Hello {name}, welcome", { name })),
    h("input", { placeholder: __t("Search patients") }),
    h("button", null, t("Save")),
    h("p", null, plural(3, { one: "# patient", other: "# patients" })),
    h("p", null, h(T, { message: "Read the <0>terms</0> first", components: [h("a", { href: "/terms" })] }, "Read the ", h("a", { href: "/terms" }, "terms"), " first")),
    h("p", null, h(Clinical, null, "1.5 mg/kg")),
    h("i", null, getLanguage()),
  );
}

const draw = (i18n: I18n | null, name = "Amira") =>
  stripIsolates(renderToStaticMarkup(h(I18nContext.Provider, { value: i18n }, h(Screen, { name }))));

describe("the facade in a server render", () => {
  test("no provider: English, as written", () => {
    expect(draw(null)).toBe(
      '<main><h1>Hello Amira, welcome</h1><input placeholder="Search patients"/><button>Save</button><p>3 patients</p>' +
        '<p>Read the <a href="/terms">terms</a> first</p><p><bdi translate="no" dir="ltr">1.5 mg/kg</bdi></p><i>en</i></main>',
    );
  });

  test("the language comes from the render's own provider", () => {
    expect(draw(DE)).toBe(
      '<main><h1>Hallo Amira, willkommen</h1><input placeholder="Patienten suchen"/><button>Speichern</button><p>3 Patienten</p>' +
        '<p>Lesen Sie zuerst die <a href="/terms">Bedingungen</a></p><p><bdi translate="no" dir="ltr">1.5 mg/kg</bdi></p><i>de</i></main>',
    );
    expect(draw(AR)).toBe(
      '<main><h1>مرحبًا Amira، أهلًا بك</h1><input placeholder="ابحث عن المرضى"/><button>حفظ</button><p>3 مرضى</p>' +
        '<p>اقرأ <a href="/terms">الشروط</a> أولًا</p><p><bdi translate="no" dir="ltr">1.5 mg/kg</bdi></p><i>ar</i></main>',
    );
    // Nothing stayed behind for the next render or for code outside a render.
    expect(draw(null)).toContain("<button>Save</button>");
    expect(t("Save")).toBe("Save");
  });

  test("60 renders in three languages at once, each waiting in the middle: none answered in another language", async () => {
    const languages: (I18n | null)[] = [null, AR, DE];
    const want = ["Save", "حفظ", "Speichern"];
    function Slow({ gate }: { gate: Promise<void> }) {
      use(gate);
      return h("button", null, __t("Save"), "|", t("Save"), "|", getLanguage());
    }
    const gates: (() => void)[] = [];
    const renders = Array.from({ length: 60 }, async (_, i) => {
      const gate = new Promise<void>((open) => gates.push(open));
      const stream = await renderToReadableStream(
        h(I18nContext.Provider, { value: languages[i % 3] }, h(Suspense, { fallback: "…" }, h(Slow, { gate }))),
      );
      await stream.allReady;
      return { i, html: stripIsolates(await new Response(stream).text()) };
    });
    // Open the gates in a scrambled order so the renders finish interleaved.
    await new Promise((r) => setTimeout(r, 20));
    expect(gates.length).toBe(60);
    for (const k of [...gates.keys()].sort((a, b) => ((a * 37) % 60) - ((b * 37) % 60))) gates[k]();
    const done = await Promise.all(renders);
    const wrong = done.filter(({ i, html }) => {
      const word = want[i % 3];
      const code = ["en", "ar", "de"][i % 3];
      return !html.includes(`${word}<!-- -->|<!-- -->${word}<!-- -->|<!-- -->${code}`);
    });
    expect(wrong.map((w) => w.i)).toEqual([]);
  });

  test("outside a render nothing is logged and the answer is English", () => {
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect([t("Save"), __t("Save"), plural(1, { one: "# patient", other: "# patients" })]).toEqual(["Save", "Save", "1 patient"]);
      expect(errors).toHaveBeenCalledTimes(0);
    } finally {
      errors.mockRestore();
    }
  });

  test("English text is the same with the marks as without them", () => {
    const cases: [React.ReactNode, React.ReactNode][] = [
      [h("p", null, "Hello ", "Amira", ", welcome"), h("p", null, __tx("Hello {name}, welcome", { name: "Amira" }))],
      [h("p", null, "Age: ", undefined), h("p", null, __tx("Age: {age}", { age: undefined }))],
      [h("p", null, "Count: ", 0, " ", false, null), h("p", null, __tx("Count: {n} {a}{b}", { n: 0, a: false, b: null }))],
      [h("p", null, h("b", null, "!"), " Saved"), h("p", null, __tx("{icon} Saved", { icon: h("b", null, "!") }))],
      [h("p", { title: `Delete ${"x"}` }), h("p", { title: __t("Delete {name}", { name: "x" }) })],
    ];
    for (const [plain, marked] of cases) {
      const text = (node: React.ReactNode) => renderToStaticMarkup(node).replace(/<!-- -->/g, "");
      expect(text(marked)).toBe(text(plain));
    }
  });
});
