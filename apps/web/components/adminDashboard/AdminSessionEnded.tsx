// apps/web/components/adminDashboard/AdminSessionEnded.tsx
"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { SessionExpiredModal } from "./SessionExpiredModal";
import { watchAdminSession } from "./adminSessionWatch";

/**
 * The admin dashboard's one "session ended" dialog: opens when any section's admin request
 * comes back 401 (adminSessionWatch.ts). "Log in" goes to the sign-in page and comes back here.
 */
export function AdminSessionEnded() {
  const [ended, setEnded] = useState(false);

  useEffect(() => watchAdminSession(() => setEnded(true)), []);

  return (
    <SessionExpiredModal
      isOpen={ended}
      onClose={() => setEnded(false)}
      onSuccessfulLogin={() =>
        void signIn(undefined, { callbackUrl: `${window.location.pathname}${window.location.search}` })
      }
    />
  );
}
