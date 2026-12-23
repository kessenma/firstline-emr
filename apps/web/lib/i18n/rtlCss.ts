// apps/web/lib/i18n/rtlCss.ts
//
// The few style rules a right-to-left page needs on top of the build's logical CSS step
// (docs/features/languages, contract.md → Web specifics). `I18nProvider` puts them into the
// page only while languages are offered, so a server with UI_LANGUAGES unset serves the
// stylesheet and the pages it always did.
//
// Every rule starts at an element that says `dir="rtl"`, so a left-to-right page is not
// touched by any of them, and a part marked `dir="ltr"` inside a right-to-left page (a
// clinical value, a phone number, a row of dose fields) is left alone.
//
// 1. Paragraph direction. A block takes the direction of its first letter. English shown for
//    lack of a translation, a note typed in English, a drug name with its dose: each such
//    block then reads exactly as on the English screen, full stop at the end. A block that
//    starts with an Arabic letter, or holds no letter at all, stays right to left. Inline
//    elements are not touched, so the words of one line keep their order.
// 2. Icons that point are flipped. Icons that are things, turn clockwise or belong to a media
//    player are not on the list.
// 3. Things that slide or are moved by a fixed distance go the other way.
//
// The class names in the selectors are the ones the components write (`rtlCss.test.ts` fails
// when one of them is no longer in the source).

/** Elements that are blocks by their tag. */
const BLOCK_TAGS = [
  "div", "p", "li", "dd", "dt", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article",
  "header", "footer", "main", "aside", "nav", "form", "fieldset", "legend", "caption", "figcaption",
  "blockquote", "button", "summary", "pre", "textarea", "input",
];

/** Lucide icons that point along the line of text. Written as lucide writes its class names. */
export const FLIPPED_ICONS = [
  "arrow-left",
  "arrow-right",
  "chevron-left",
  "chevron-right",
  "send",
  "send-horizontal",
  "external-link",
  "log-in",
  "log-out",
  "undo-2",
  "undo-dot",
] as const;

/**
 * Class names of the components that these rules lean on, each with the file that writes it.
 * The test reads the files.
 */
export const RTL_CLASS_TOKENS: ReadonlyArray<{ token: string; file: string }> = [
  { token: "data-[state=open]:slide-in-from-right", file: "components/ui/sheet.tsx" },
  { token: "data-[state=closed]:slide-out-to-right", file: "components/ui/sheet.tsx" },
  { token: "data-[state=open]:slide-in-from-left", file: "components/ui/sheet.tsx" },
  { token: "data-[state=closed]:slide-out-to-left", file: "components/ui/sheet.tsx" },
  { token: "data-[state=closed]:slide-out-to-right-full", file: "components/ui/toast.tsx" },
  { token: "data-[state=checked]:translate-x-5", file: "components/ui/switch.tsx" },
  { token: "group-hover:translate-x-1", file: "components/home/Home.tsx" },
];

const NOT_HELD = ':where(:not([dir], bdi, bdo))';
const FLEX_OR_GRID = ':where(.flex, .inline-flex, .grid, .inline-grid, [class*=":flex"], [class*=":grid"])';
const OWN_BLOCK = ":where(.block, .inline-block, .flex, .inline-flex, .grid, .inline-grid)";
const token = (name: string) => `[class~="${name}"]`;

export const RTL_CSS = [
  // 1. paragraph direction and alignment
  `html[dir="rtl"] body{text-align:right}`,
  `html[dir="rtl"] :where([dir="ltr"]){text-align:left}`,
  `html[dir="rtl"] :where([dir="rtl"]){text-align:right}`,
  `[dir="rtl"] :where(${BLOCK_TAGS.join(",")})${NOT_HELD},` +
    `[dir="rtl"] ${FLEX_OR_GRID}>${NOT_HELD},` +
    `[dir="rtl"] ${OWN_BLOCK}${NOT_HELD}{unicode-bidi:plaintext}`,
  // 2. icons that point
  `[dir="rtl"] :where(${FLIPPED_ICONS.map((n) => `svg.lucide-${n}`).join(",")})` +
    `:not([dir="ltr"] *):not([data-no-flip]):not([class*="rotate"]){scale:-1 1}`,
  // 3. slide-in panels, toasts, the switch, the arrow that moves on a card
  `[dir="rtl"] ${token("data-[state=open]:slide-in-from-right")}{--tw-enter-translate-x:-100%!important}`,
  `[dir="rtl"] ${token("data-[state=closed]:slide-out-to-right")}{--tw-exit-translate-x:-100%!important}`,
  `[dir="rtl"] ${token("data-[state=open]:slide-in-from-left")}{--tw-enter-translate-x:100%!important}`,
  `[dir="rtl"] ${token("data-[state=closed]:slide-out-to-left")}{--tw-exit-translate-x:100%!important}`,
  `[dir="rtl"] ${token("data-[state=closed]:slide-out-to-right-full")}{--tw-exit-translate-x:-100%!important}`,
  `[dir="rtl"] ${token("data-[state=checked]:translate-x-5")}[data-state="checked"]{translate:calc(var(--spacing)*-5) 0!important}`,
  `[dir="rtl"] .group:hover ${token("group-hover:translate-x-1")}{translate:calc(var(--spacing)*-1) 0!important}`,
].join("\n");
