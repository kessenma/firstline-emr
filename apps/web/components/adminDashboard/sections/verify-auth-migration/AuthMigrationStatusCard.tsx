// Docs: https://docs.firstline.care/admin/system/
// apps/web/components/adminDashboard/sections/verify-auth-migration/AuthMigrationStatusCard.tsx
//
// The status summary above the sign-in move tests, as on the phone: passkeys and 2FA secrets
// in the database, whether the two server keys are set, whether Zitadel answers, and the
// WebAuthn RP-ID. Read from GET /api/admin/GET/auth-migration/status. Each check shows a word
// as well as an icon, so nothing relies on colour alone.
"use client";

import React from "react";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { Check, RefreshCw, X } from "lucide-react";
import type { AuthMigrationStatus } from "@firstline/shared/admin";
import { Button } from "@/components/ui/button";
import { authMigrationRows } from "@/lib/admin/authMigrationRows";

export interface AuthMigrationStatusPanelProps {
  status: AuthMigrationStatus | null;
  isLoading: boolean;
  error: string | null;
  isRefreshing?: boolean;
  onRefresh?: () => void;
}

export function AuthMigrationStatusPanel({
  status,
  isLoading,
  error,
  isRefreshing = false,
  onRefresh,
}: AuthMigrationStatusPanelProps) {
  return (
    <section
      className="mb-6 flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
      aria-labelledby="auth-migration-status-title"
      data-testid="auth-migration-status"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="auth-migration-status-title" className="text-base font-semibold text-foreground">
          Status on this server
        </h3>
        {onRefresh ? (
          <Button type="button" intent="outline" size="sm" onClick={onRefresh} disabled={isRefreshing}>
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        ) : null}
      </div>
      {isLoading && !status ? <p className="text-sm text-muted-foreground">Loading status…</p> : null}
      {error && !status ? <p className="text-sm text-destructive">{error}</p> : null}
      {status ? (
        <>
          <ul className="flex flex-col gap-2">
            {authMigrationRows(status).map((row) => (
              <li key={row.label} className="flex flex-wrap items-center gap-2 text-sm">
                {row.ok ? (
                  <Check className="h-4 w-4 text-success" aria-hidden="true" />
                ) : (
                  <X className="h-4 w-4 text-destructive" aria-hidden="true" />
                )}
                <span className="text-foreground">{row.label}</span>
                <span className={row.ok ? "text-xs text-success" : "text-xs text-destructive"}>
                  {row.ok ? "OK" : "Check"}
                </span>
                {row.detail ? (
                  <span className="ml-auto text-xs text-muted-foreground">{row.detail}</span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{`WebAuthn RP-ID: ${status.webauthnRpId}`}</p>
        </>
      ) : null}
    </section>
  );
}

export default function AuthMigrationStatusCard() {
  const { data: session } = useSession();
  const token = session?.user?.token;
  const query = useQuery<AuthMigrationStatus>({
    queryKey: ["admin-auth-migration-status"],
    queryFn: async () => {
      const res = await fetch("/api/admin/GET/auth-migration/status", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(res.status === 401 ? "Your session has ended." : "Could not load the status.");
      }
      return res.json();
    },
    enabled: !!token,
  });
  return (
    <AuthMigrationStatusPanel
      status={query.data ?? null}
      isLoading={query.isLoading}
      error={query.error instanceof Error ? query.error.message : null}
      isRefreshing={query.isFetching}
      onRefresh={() => query.refetch()}
    />
  );
}
