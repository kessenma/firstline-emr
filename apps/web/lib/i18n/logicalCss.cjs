// apps/web/lib/i18n/logicalCss.cjs
//
// A PostCSS step for right-to-left screens (docs/features/languages, decision D9). It runs
// after Tailwind and turns physical declarations into logical ones:
//
//   margin-left -> margin-inline-start      left -> inset-inline-start
//   padding-right -> padding-inline-end     text-align: left -> start
//   border-left-* -> border-inline-start-*  corner radii -> start/end radii
//
// A left-to-right page draws the same as before. Under dir="rtl" the same rules mirror, and
// a dir="ltr" island inside an Arabic page keeps today's layout.
//
// Kept physical on purpose:
//   - `left: 50%` / `right: 50%` centring (it goes with a transform, which does not mirror)
//   - anything inside @keyframes
//   - rules whose selector holds `.physical` or `[data-physical]` (the opt-out for one element)
//
// apps/web/postcss.config.js adds this step only when `UI_LANGUAGES` offers a language
// besides English. No imports: it is a plain PostCSS plugin object.
"use strict";

const LOGICAL = {
  "margin-left": "margin-inline-start",
  "margin-right": "margin-inline-end",
  "padding-left": "padding-inline-start",
  "padding-right": "padding-inline-end",
  left: "inset-inline-start",
  right: "inset-inline-end",
  "border-left": "border-inline-start",
  "border-right": "border-inline-end",
  "border-left-width": "border-inline-start-width",
  "border-right-width": "border-inline-end-width",
  "border-left-color": "border-inline-start-color",
  "border-right-color": "border-inline-end-color",
  "border-left-style": "border-inline-start-style",
  "border-right-style": "border-inline-end-style",
  "border-top-left-radius": "border-start-start-radius",
  "border-top-right-radius": "border-start-end-radius",
  "border-bottom-left-radius": "border-end-start-radius",
  "border-bottom-right-radius": "border-end-end-radius",
  "scroll-margin-left": "scroll-margin-inline-start",
  "scroll-margin-right": "scroll-margin-inline-end",
  "scroll-padding-left": "scroll-padding-inline-start",
  "scroll-padding-right": "scroll-padding-inline-end",
};

function logicalCss() {
  return {
    postcssPlugin: "firstline-logical-css",
    Declaration(decl) {
      const prop = decl.prop.toLowerCase();
      const wordValue = prop === "text-align" && /^(left|right)$/i.test(decl.value.trim());
      if (!LOGICAL[prop] && !wordValue) return;
      for (let node = decl.parent; node; node = node.parent) {
        if (node.type === "atrule" && /keyframes$/i.test(node.name)) return;
        if (node.type === "rule" && /\.physical\b|\[data-physical\]/.test(node.selector)) return;
      }
      if (wordValue) {
        decl.value = decl.value.trim().toLowerCase() === "left" ? "start" : "end";
        return;
      }
      if ((prop === "left" || prop === "right") && /50%|1\s*\/\s*2/.test(decl.value)) return;
      decl.prop = LOGICAL[prop];
    },
  };
}
logicalCss.postcss = true;

module.exports = logicalCss;
module.exports.LOGICAL = LOGICAL;
