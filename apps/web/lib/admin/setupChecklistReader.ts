// apps/web/lib/admin/setupChecklistReader.ts
//
// Who the setup checklist's sentences are written for (docs/features/languages).
//
// The checklist is made on the server and drawn as it comes by the web and by the phone. The
// web names its reader with the language cookie. A request without that cookie (the phone
// today) is answered in English, as it always was: the phone is not changed by this.
// For the phone to read the checklist in its language it sends the same cookie
// (`fl_lang=<language>`) with these two requests; nothing else changes on either side.
import "server-only";
import { cookies } from "next/headers";
import type { I18n } from "@firstline/shared/i18n";
import { LANGUAGE_COOKIE } from "@/lib/i18n/languages";
import { requestI18n } from "@/lib/i18n/server";

export async function checklistReader(): Promise<I18n | undefined> {
  if (!(await cookies()).get(LANGUAGE_COOKIE)?.value) return undefined;
  return (await requestI18n()).i18n;
}
