// apps/web/lib/testAccounts/dashboardSection.tsx
//
// What the server adds to its pages while test accounts are switched on, and only then:
//   - the admin dashboard's Testing section (app/admin/page.tsx asks for it);
//   - the notice every admin sees on every page (app/layout.tsx asks for it).
// Both callers ask the switch first and call nothing here when it is off, so a server with
// the switch off renders exactly what it rendered before this file existed.

import type { ReactNode } from "react";
import { TestAccountsNotice, TestingIcon, TestingSection, TESTING_SECTION_TITLE } from "@/components/adminDashboard/sections/testing/TestingSection";
import { db } from "@/db";
import { verifySession } from "@/lib/dal";
import { isTestAccountLabel } from "@firstline/shared/test-accounts";
import { refuseTestAccountCaller, TestAccountsRefusal } from "./create";
import { testAccountsOverview } from "./overview";
import { testAccountsOn } from "./switch";

/** A piece of the admin dashboard rendered by the server (AdminDashboardView's `serverSections`). */
export interface ServerRenderedSection {
  id: string;
  title: string;
  category: "systemTools";
  icon: ReactNode;
  body: ReactNode;
  /** Open this section when the page loads (after one of its forms was sent). */
  open?: boolean;
}

const one = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value);

/** The Testing section for this admin, or null where test accounts are off. */
export async function testingDashboardSection(
  viewerUserId: string,
  query: Record<string, string | string[] | undefined>,
): Promise<ServerRenderedSection | null> {
  if (!testAccountsOn()) return null;
  const now = new Date();
  let viewerIsTestAccount = false;
  try {
    await refuseTestAccountCaller(db, viewerUserId, "look at");
  } catch (err) {
    if (!(err instanceof TestAccountsRefusal)) throw err;
    viewerIsTestAccount = true;
  }
  const { sets, status } = await testAccountsOverview(db, now, viewerUserId);
  const result = one(query.testing);
  const label = one(query.set);
  return {
    id: "testing",
    title: TESTING_SECTION_TITLE,
    category: "systemTools",
    icon: <TestingIcon />,
    open: result !== undefined,
    body: (
      <TestingSection
        sets={viewerIsTestAccount ? [] : sets}
        status={status}
        now={now}
        result={result}
        resultLabel={isTestAccountLabel(label) ? label : undefined}
        viewerIsTestAccount={viewerIsTestAccount}
      />
    ),
  };
}

/** The notice for a signed-in admin, or null: for everyone else, and where test accounts are off. */
export async function testAccountsNotice(): Promise<ReactNode | null> {
  if (!testAccountsOn()) return null;
  const session = await verifySession({ noRedirect: true }).catch(() => null);
  return session?.isAdmin ? <TestAccountsNotice /> : null;
}
