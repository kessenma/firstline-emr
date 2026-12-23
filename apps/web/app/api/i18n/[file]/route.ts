// apps/web/app/api/i18n/[file]/route.ts
//
// The catalog script of one language: `/api/i18n/<lang>.<hash>.js`
// (docs/features/languages, contract.md → Web specifics). The root layout names it in the
// page; the browser loads it once, before the app starts, and keeps it.
//
// Public on purpose: it holds the interface texts of the app and their translations, the
// same for every reader, and the sign-in page needs it before anyone has a session. It reads
// no cookie and no database.
import { NextResponse } from "next/server";
import { loadCatalog } from "@/lib/i18n/catalogs";
import { parseCatalogScriptName } from "@/lib/i18n/languages";
import { offeredUiLanguages } from "@/lib/i18n/server";

const notFound = () =>
  new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  const wanted = parseCatalogScriptName(file);
  // Nothing is served while the feature is off, or for a language this server does not offer.
  if (!wanted || !offeredUiLanguages().includes(wanted.lang)) return notFound();
  const loaded = await loadCatalog(wanted.lang);
  if (!loaded) return notFound();

  return new NextResponse(loaded.script, {
    status: 200,
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      // The name carries the hash of the content, so a matching name never changes. A page
      // from before a deploy may still ask for the old name: it gets today's catalog, uncached.
      "Cache-Control": loaded.hash === wanted.hash ? "public, max-age=31536000, immutable" : "no-store",
    },
  });
}
