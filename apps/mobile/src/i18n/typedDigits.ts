// apps/mobile/src/i18n/typedDigits.ts
//
// A number pad on a phone set to Arabic or Persian types its own digits (٣٧٫٥, ۳۷٫۵). The
// number fields keep Latin digits and a point only (docs/features/languages, contract.md →
// Values that never change with the language), so without this every such digit was dropped
// as it was typed and the field stayed empty (seen on an iOS simulator, Arabic keyboard).
//
// This only turns what was typed into Latin characters. Which numbers are allowed stays
// with each field's own rule.

const ARABIC_INDIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;

/** Arabic-Indic and Persian digits as 0-9, the Arabic decimal mark as a point. Other text is left alone. */
export function latinTyping(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - ARABIC_INDIC_ZERO))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - PERSIAN_ZERO))
    .replace(/\u066b/g, '.');
}
