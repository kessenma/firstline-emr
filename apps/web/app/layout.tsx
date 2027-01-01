// apps/web/app/layout.tsx
import type React from "react";
import type { Metadata } from "next";
import "@/styles/globals.css";
import ClientLayout from "./ClientLayout";
import { cookies } from "next/headers";
import { getOrgProfile, toPublicProfile, logoUrls } from "@/lib/org/profile";
import { missionWordFor } from "@/lib/org";
import { getServerBaseUrl } from "@/lib/org/serverUrl";
import { bootThemeMode, hasSessionCookie, initialHtmlTheme } from "@/lib/theme/bootTheme";
import { demoProfileField } from "@/lib/demo/info";
import { requestI18n } from "@/lib/i18n/server";
import { patientDraftProfileField } from "@/lib/patientDraftLanguages";
import { isDemo } from "@/lib/demo/config";
import { verifySession } from "@/lib/dal";
import { profileSwitches } from "@/lib/modules";
import { specialtyFieldsProfileField } from "@/lib/specialties/offered";
import { staffOrgThemeCss } from "@/components/org/OrgBrandStyle";
import { testAccountsNotice } from "@/lib/testAccounts/dashboardSection";
import { testAccountsOn } from "@/lib/testAccounts/switch";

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
  // (the anesthesia record adds its section to the chart); `modules` is always present. Both come
  // from the same helper GET /api/org/profile uses (lib/modules.ts, profileSwitches), so the web
  // and the API agree on what is on; screens ask useModule() (components/modules).
  // `specialtyFields` (the specialty fields in use and their specialties) comes from the same
  // helper too (lib/specialties/offered.ts); every picker reads it, sign-up included.
  // On a demo only, a visitor's answer to "Surgical missions or telehealth?" narrows the modules,
  // specialty fields and word for "mission" their pages read (org-modules D14,
  // lib/demo/visitorSetup.ts); nothing is read for it anywhere else.
  const viewer = (await isDemo()) ? await verifySession({ noRedirect: true }).catch(() => null) : null;
  const [switches, specialtyFields] = await Promise.all([profileSwitches(viewer), specialtyFieldsProfileField(viewer)]);
  const orgProfile = await getOrgProfile();
  const org = {
    ...toPublicProfile(orgProfile),
    ...(switches.betaFeatures.length > 0 ? { betaFeatures: switches.betaFeatures } : {}),
    modules: switches.modules,
    ...specialtyFields,
    missionWord: await missionWordFor(orgProfile.work.missionWord, viewer),
    ...(await demoProfileField(viewer)),
    // Present only when PATIENT_DRAFT_LANGUAGES switches a draft patient language on.
    ...patientDraftProfileField(),
  };
  // Languages (docs/features/languages): `boot` exists only when UI_LANGUAGES offers more than
  // English. Without it nothing is passed on and the page is the one it always was.
  // The signed-in person's display formats (README D21): present only when not all defaults.
  const { boot, formats } = await requestI18n();

  // Only where test accounts are switched on, and only for a signed-in admin: a line that
  // says so on every page (lib/testAccounts/dashboardSection.tsx). Off, nothing is asked.
  const notice = testAccountsOn() ? await testAccountsNotice() : null;
  return (
    <ClientLayout
      initialHtmlClass={initialHtmlClass}
      initialDataTheme={initialDataTheme}
      bootThemeMode={bootMode}
      org={org}
      {...(boot ? { i18n: boot } : {})}
      {...(formats ? { formats } : {})}
      orgThemeCss={await staffOrgThemeCss()}
      {...(notice ? { notice } : {})}
    >
      {children}
    </ClientLayout>
  );
}
