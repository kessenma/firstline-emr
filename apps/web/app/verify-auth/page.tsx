// app/verify-auth/page.tsx
// The post-migration verification tool, for administrators. The phone's admin
// card opens this URL in the system browser (where WebAuthn/passkeys work,
// unlike an embedded WebView); signed out, the proxy sends the visitor to sign
// in and back here (?next=/verify-auth). Anyone else is sent home.
import VerifyAuthPanel from "@/components/verify-auth/VerifyAuthPanel";
import { requireAdmin } from "@/lib/dal";

export const metadata = {
  title: "Verify Auth Migration",
};

export const dynamic = "force-dynamic";

export default async function VerifyAuthPage() {
  await requireAdmin();
  return (
    <div className="min-h-screen bg-background px-4 py-10 flex justify-center">
      <VerifyAuthPanel />
    </div>
  );
}
