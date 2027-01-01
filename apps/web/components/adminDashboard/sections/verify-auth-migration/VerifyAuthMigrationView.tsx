"use client";

// components/adminDashboard/sections/verify-auth-migration/VerifyAuthMigrationView.tsx
// Admin-dashboard wrapper around the shared VerifyAuthPanel. Same interactive
// checks as the standalone /verify-auth page, with the server's status summary
// above them (as on the phone).
import VerifyAuthPanel from "@/components/verify-auth/VerifyAuthPanel";
import AuthMigrationStatusCard from "./AuthMigrationStatusCard";

export default function VerifyAuthMigrationView({
  isDialog: _isDialog,
}: {
  isDialog?: boolean;
}) {
  return (
    <div className="p-6 border-border border-l-2">
      <AuthMigrationStatusCard />
      <VerifyAuthPanel />
    </div>
  );
}
