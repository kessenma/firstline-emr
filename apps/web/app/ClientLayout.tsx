// apps/web/app/ClientLayout.tsx
"use client";

import type React from "react";

import { aleo, dmSerifText, figtree } from "./fonts";
import "@/styles/globals.css";
import "@/styles/fonts.css";
import LayoutWrapper from "@/components/nav/LayoutWrapper";
import { Providers } from "@/components/hooks/Providers";
import {
  ToastContext,
  useToastState,
  ToastComponent,
} from "@/components/hooks/useToast";
import { createApiWrapper } from "@/utils/apiWrapper";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { GlobalContextProvider } from "@/components/globalContext/GlobalContext";
import { LastPageRedirect } from "@/components/nav/last-page-redirect";
import { ThemeProvider } from "@/components/ui/ThemeProvider";
import { OrgProvider } from "@/components/org/OrgProvider";
import { StaffAgreementPrompt } from "@/components/org/StaffAgreementPrompt";
import { DemoBanner } from "@/components/demo/DemoBanner";
import { SetUpAgainBanner } from "@/components/auth/SetUpAgainBanner";
import { DemoMediaSession } from "@/components/demo/DemoMediaSession";
import { BANNER_CLOSED_BOOT } from "@/components/demo/bannerClose";
import type { PublicOrgProfile } from "@firstline/shared/org";
import type { ThemeMode } from "@/lib/theme/bootTheme";
import { I18nProvider } from "@/components/i18n/I18nProvider";
import { LanguagePicker } from "@/components/i18n/LanguagePicker";
import type { I18nBoot } from "@/lib/i18n/languages";

/**
 * Languages (docs/features/languages). Without `boot` (UI_LANGUAGES unset or English only) the
 * app is returned as it is. With it, the app gets its language, and the sign-in page a menu
 * to change it; the signed-in screens get theirs with the shell (plan Phase 2).
 */
function withLanguage(boot: I18nBoot | undefined, pathname: string | null, app: React.ReactNode) {
  if (!boot) return app;
  return (
    <I18nProvider boot={boot}>
      {app}
      {pathname === "/auth/login" ? (
        <div className="fixed bottom-4 left-4 z-50">
          <LanguagePicker />
        </div>
      ) : null}
    </I18nProvider>
  );
}

export default function ClientLayout({
  children,
  initialHtmlClass,
  initialDataTheme,
  bootThemeMode = "system",
  org,
  i18n,
}: {
  children: React.ReactNode;
  initialHtmlClass?: string;
  initialDataTheme?: string;
  /** Decided by the root layout: the saved choice when signed in, else "system". */
  bootThemeMode?: ThemeMode;
  org: PublicOrgProfile;
  /** Language, direction and the offered languages; absent unless UI_LANGUAGES offers more than English. */
  i18n?: I18nBoot;
}) {
  const toastState = useToastState();
  const api = createApiWrapper(toastState.setToast);
  const pathname = usePathname();

  // Only emit route change event on pathname change, don't set up unnecessary listeners
  useEffect(() => {
    // Emit custom event to notify components to cleanup on route change only
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("route-change", { detail: { pathname } }),
      );
    }
  }, [pathname]);

  return (
    <html
      suppressHydrationWarning
      lang={i18n ? i18n.lang : "en"}
      dir={i18n ? i18n.dir : undefined}
      data-theme={initialDataTheme || undefined}
      className={`h-full w-full ${dmSerifText.variable} ${aleo.variable} ${figtree.variable} ${initialHtmlClass || ""}`}
    >
      <head>
        {/* The document title comes from the metadata export in app/layout.tsx.
            A hardcoded <title> here would silently override it. */}
        <Script id="theme-boot" strategy="beforeInteractive">
          {`(function(){
  try {
    var mode = ${JSON.stringify(bootThemeMode)};
    var root = document.documentElement;
    var apply = function(m){
      if (m === 'dark') {
        root.classList.add('dark');
        root.setAttribute('data-theme','dark');
      } else if (m === 'light') {
        root.classList.remove('dark');
        root.setAttribute('data-theme','light');
      } else {
        var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        if (prefersDark) { root.classList.add('dark'); root.setAttribute('data-theme','dark'); } else { root.classList.remove('dark'); root.setAttribute('data-theme','light'); }
      }
    };
    apply(mode);
  } catch(e) {}
  ${BANNER_CLOSED_BOOT}
})();`}
        </Script>
        {/* The catalog of the page's language, loaded before the app starts. English has none. */}
        {i18n?.catalogSrc ? (
          <Script id="i18n-catalog" src={i18n.catalogSrc} strategy="beforeInteractive" />
        ) : null}
      </head>
      <body className="flex flex-col w-full h-full">
        {withLanguage(
          i18n,
          pathname,
          <Providers>
            <OrgProvider profile={org}>
            <ThemeProvider>
              <GlobalContextProvider>
                <ToastContext.Provider value={{ ...toastState, api }}>
                  {/* Only on a demo server; nothing is rendered anywhere else. */}
                  <DemoBanner />
                  {/* After a sign-in with a backup code: set up the authenticator again. */}
                  <SetUpAgainBanner />
                  <DemoMediaSession />
                  <div className="relative w-full">
                    <div className="absolute inset-0 gradient" />
                  </div>
                  <LayoutWrapper>{children}</LayoutWrapper>
                  <ToastComponent />
                  {/* Add the LastPageRedirect component here */}
                  <LastPageRedirect />
                  <StaffAgreementPrompt />
                </ToastContext.Provider>
              </GlobalContextProvider>
            </ThemeProvider>
            </OrgProvider>
          </Providers>,
        )}
      </body>
    </html>
  );
}
