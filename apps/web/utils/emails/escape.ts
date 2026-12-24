// utils/emails/escape.ts
/** Escape text for HTML email bodies (names an admin typed, for example). */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** A piece of email HTML made by `emailHtml`: its values are already escaped. */
export class EmailHtml {
  constructor(private readonly html: string) {}

  toString(): string {
    return this.html;
  }
}

/**
 * Builds the HTML of an email. Write the markup in the template and put every
 * value in with `${...}`: each value is escaped here, as text and as an
 * attribute value alike, so a name, an address or a code can only ever show as
 * the characters it holds.
 *
 *   emailHtml`<p>Hello ${firstName},</p>`
 *
 * A value that is itself a piece made with `emailHtml` (an optional paragraph)
 * goes in as it is. `null`, `undefined` and `false` add nothing, so
 * `${condition && emailHtml`...`}` works.
 */
export function emailHtml(strings: TemplateStringsArray, ...values: unknown[]): EmailHtml {
  let html = strings[0];
  values.forEach((value, i) => {
    html += emailValue(value) + strings[i + 1];
  });
  return new EmailHtml(html);
}

function emailValue(value: unknown): string {
  if (value instanceof EmailHtml) return value.toString();
  if (value === null || value === undefined || value === false) return "";
  return escapeHtml(String(value));
}
