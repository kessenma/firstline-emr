// apps/web/app/ClientLayout.tsx
"use client";

import type React from "react";

import { fontVariables } from "./fonts";
import "@/styles/globals.css";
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
import { FormatsProvider } from "@/components/i18n/FormatsProvider";
import { DEFAULT_FORMATS, type DisplayFormats } from "@firstline/shared/i18n";
import { FormatsCookieSync } from "@/hooks/useDisplayFormats";

export default function ClientLayout({
  children,
  initialHtmlClass,
  initialDataTheme,
  bootThemeMode = "system",
  org,
  formats,
  orgThemeCss,
  notice,
}: {
  children: React.ReactNode;
  initialHtmlClass?: string;
  initialDataTheme?: string;
  /** Decided by the root layout: the saved choice when signed in, else "system". */
  bootThemeMode?: ThemeMode;
  org: PublicOrgProfile;
  /** The signed-in person's display formats (README D21); absent when all are defaults. */
  formats?: DisplayFormats;
  /**
   * The organization's colours for every page (components/org/OrgBrandStyle.tsx), or "" when
   * none is set. Server-rendered into <head>, so there is no flash of Firstline's colours.
   */
  orgThemeCss?: string;
  /** A line the server rendered for the top of every page; most servers send none. */
  notice?: React.ReactNode;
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
      lang="en"
      data-theme={initialDataTheme || undefined}
      className={`h-full w-full ${fontVariables} ${initialHtmlClass || ""}`}
    >
      <head>
        {/* The document title comes from the metadata export in app/layout.tsx.
            A hardcoded <title> here would silently override it. */}
        {orgThemeCss ? <style data-org-theme="staff" dangerouslySetInnerHTML={{ __html: orgThemeCss }} /> : null}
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
      </head>
      <body className="flex flex-col w-full h-full">
        {/* The person's display formats (README D21). The provider is always there, so a
            change of formats redraws the app instead of building it anew. */}
        <FormatsProvider formats={formats ?? DEFAULT_FORMATS}>
          <Providers>
            <OrgProvider profile={org}>
            <ThemeProvider>
              <GlobalContextProvider>
                <ToastContext.Provider value={{ ...toastState, api }}>
                  {/* Only on a demo server; nothing is rendered anywhere else. */}
                  <DemoBanner />
                  {notice}
                  {/* After a sign-in with a backup code: set up the authenticator again. */}
                  <SetUpAgainBanner />
                  {/* Keeps the fl_formats cookie in step with the account. Draws nothing. */}
                  <FormatsCookieSync />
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
          </Providers>
        </FormatsProvider>
      </body>
    </html>
  );
}
