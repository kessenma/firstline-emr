// apps/web/app/layout.tsx
import type React from "react";
import type { Metadata } from "next";
import { inter } from "./fonts";
import "@/styles/globals.css";
import ClientLayout from "./ClientLayout";
import { cookies } from "next/headers";
import { getOrgProfile, toPublicProfile, logoUrls } from "@/lib/org/profile";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { bootThemeMode, hasSessionCookie, initialHtmlTheme } from "@/lib/theme/bootTheme";
import { demoProfileField } from "@/lib/demo/info";
import { enabledBetaFeatures } from "@/lib/betaFeatures";
import { requestI18n } from "@/lib/i18n/server";
import { patientDraftProfileField } from "@/lib/patientDraftLanguages";

// metadataBase is required for the Open Graph image to resolve to an absolute
// URL. Next picks up app/icon.png, app/apple-icon.png and app/opengraph-image.png
// automatically by file convention, so they are deliberately not listed here.
//
// With an organization logo, the icons point at it instead (lib/org).
export async function generateMetadata(): Promise<Metadata> {
  const org = await getOrgProfile();
  const urls = logoUrls(org);
  const { t } = await requestI18n();
  return {
    metadataBase: new URL(getServerBaseUrl()),
    title: org.displayName,
    description: t("Offline-first electronic medical records for field clinical work"),
    ...(urls
      ? { icons: { icon: [{ url: urls["64"], sizes: "64x64", type: "image/png" }], apple: urls["180"] } }
      : {}),
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cs = await cookies();
  // Signed-out pages follow the system theme, not the last user's saved choice (lib/theme).
  const bootMode = bootThemeMode(
    hasSessionCookie((name) => cs.has(name)),
    cs.get("themeMode")?.value,
  );
  const { className: initialHtmlClass, dataTheme: initialDataTheme } = initialHtmlTheme(bootMode);
  // `demo` is present only on a demo server; it drives the banner and the
  // "Enter the demo" card. `betaFeatures` is present only when an admin has switched one on
  // (the anesthesia record adds its section to the chart); with all off the profile is as before.
  const betaFeatures = await enabledBetaFeatures();
  const org = {
    ...toPublicProfile(await getOrgProfile()),
    ...(betaFeatures.length > 0 ? { betaFeatures } : {}),
    ...(await demoProfileField()),
    // Present only when PATIENT_DRAFT_LANGUAGES switches a draft patient language on.
    ...patientDraftProfileField(),
  };
  // Languages (docs/features/languages): `boot` exists only when UI_LANGUAGES offers more than
  // English. Without it nothing is passed on and the page is the one it always was.
  // The signed-in person's display formats (README D21): present only when not all defaults.
  const { boot, formats } = await requestI18n();

  return (
    <ClientLayout
      initialHtmlClass={initialHtmlClass}
      initialDataTheme={initialDataTheme}
      bootThemeMode={bootMode}
      org={org}
      {...(boot ? { i18n: boot } : {})}
      {...(formats ? { formats } : {})}
    >
      {children}
    </ClientLayout>
  );
}
