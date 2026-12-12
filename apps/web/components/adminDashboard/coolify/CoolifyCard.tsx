// components/adminDashboard/coolify/CoolifyCard.tsx
//
// Server Setup: where server settings are changed (Coolify), with direct links
// when the installer recorded Coolify's address.
"use client";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useCoolifyLinks } from "./useCoolifyLinks";

const DOCS = "https://docs.firstline.care";

export default function CoolifyCard() {
  const { coolify, isLoading } = useCoolifyLinks();
  if (isLoading) return null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-4" aria-labelledby="coolify-title">
      <div className="flex flex-col gap-1">
        <h3 id="coolify-title" className="font-semibold text-foreground">
          Coolify
        </h3>
        <p className="text-sm text-muted-foreground">
          Coolify runs this server. Change a setting under Environment Variables, then press Redeploy. Deploys,
          logs and Coolify&apos;s own backups are there too.
        </p>
      </div>

      {coolify ? (
        <>
          <div className="flex flex-wrap gap-2">
            <a
              href={coolify.environmentVariables ?? coolify.dashboard}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ size: "sm" })}
            >
              {coolify.environmentVariables ? "Open environment variables" : "Open Coolify"}
              <ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
            </a>
            {coolify.resource && (
              <a
                href={coolify.resource}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Firstline in Coolify
                <ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {`Address: ${coolify.dashboard}. If you change it, update FIRSTLINE_COOLIFY_URL in Coolify.`}
          </p>
          {!coolify.https && (
            <p className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                Coolify has no HTTPS address yet, so its password travels unencrypted. Give it a domain in Coolify →
                Settings, then close port 8000.{" "}
                <a
                  href={`${DOCS}/self-hosting/security-checklist/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline underline-offset-4"
                >
                  How to
                </a>
              </span>
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Add <code className="rounded bg-muted px-1 text-xs">FIRSTLINE_COOLIFY_URL</code> (Coolify&apos;s address, like
          https://coolify.example.org) in Coolify to get a button here. The installer sets it on new installs.
        </p>
      )}
    </section>
  );
}
