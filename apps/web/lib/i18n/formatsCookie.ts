// apps/web/lib/i18n/formatsCookie.ts
//
// The person's display formats on the web (docs/features/languages README D21). They are
// stored with the account (`user_settings.number_format`, `date_format`, `time_format`); the
// browser keeps a copy in the cookie `fl_formats` so the server draws the first HTML of a
// page with them. Like the theme cookie it counts only while someone is signed in: a sign-in
// page or a patient's page never takes the last person's formats.
//
// No Next import, so tests load it. The server side is `requestFormats()` in ./server.ts.
import { formatsOr, type DateFormat, type NumberFormat, type TimeFormat } from "@firstline/shared/i18n";

export const FORMATS_COOKIE = "fl_formats";
export const FORMATS_COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;

/** The person's part of the display formats (the Arabic month set belongs to the organization). */
export interface PersonFormats {
  number: NumberFormat;
  date: DateFormat;
  time: TimeFormat;
}

const pick = (f: { number: NumberFormat; date: DateFormat; time: TimeFormat }): PersonFormats => ({
  number: f.number,
  date: f.date,
  time: f.time,
});

/** "point.month.24h" */
export function formatsCookieValue(f: PersonFormats): string {
  return `${f.number}.${f.date}.${f.time}`;
}

/** The formats in the cookie when signed in; the defaults otherwise, and for any unknown part. */
export function formatsFromCookie(value: string | undefined | null, signedIn: boolean): PersonFormats {
  if (!signedIn || typeof value !== "string" || value.length > 40) return pick(formatsOr(null));
  const [number, date, time] = value.split(".");
  return pick(formatsOr({ number, date, time }));
}

/** The formats of a `user_settings` row as the settings route answers it. */
export function formatsFromSettings(
  settings: { numberFormat?: unknown; dateFormat?: unknown; timeFormat?: unknown } | null | undefined,
): PersonFormats {
  return pick(formatsOr({ number: settings?.numberFormat, date: settings?.dateFormat, time: settings?.timeFormat }));
}
