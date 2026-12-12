// components/adminDashboard/coolify/OpenCoolifyButton.tsx
//
// "Open Coolify" next to the admin dashboard's title. Opens the Firstline
// resource in Coolify when its path is known, otherwise Coolify's start page.
"use client";
import { ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useCoolifyLinks } from "./useCoolifyLinks";

export default function OpenCoolifyButton() {
  const { coolify } = useCoolifyLinks();
  if (!coolify) return null;
  return (
    <a
      href={coolify.resource ?? coolify.dashboard}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: "outline", size: "sm" })}
      title={
        coolify.https
          ? "Coolify runs the server: deploys, settings, backups and logs"
          : "Coolify runs the server. It has no HTTPS address yet: see Secure Coolify"
      }
    >
      Open Coolify
      <ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
    </a>
  );
}
