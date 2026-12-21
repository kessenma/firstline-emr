// apps/web/components/patient-chart/care-team/ChartLookBanner.tsx
//
// The banner on a chart opened through a 24-hour look (rules:
// @firstline/shared/care-team chart-look.ts): says the person is not on the care
// team, that every open is recorded, and how long the look has left. Updates once
// a minute; when the look ends it says so and offers to join the care team.
"use client";

import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { lookBannerText, lookTimeLeft } from "@firstline/shared/care-team";

interface ChartLookBannerProps {
  endsAt: string;
  onJoin?: () => void;
}

export function ChartLookBanner({ endsAt, onJoin }: ChartLookBannerProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const ended = lookTimeLeft(endsAt, now) === "ended";

  return (
    <div
      role="status"
      data-chart-look-banner
      className={`mb-4 flex flex-wrap items-center gap-3 rounded-md border px-4 py-3 text-sm print:hidden ${
        ended
          ? "border-destructive/40 bg-destructive/10 text-destructive"
          : "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200"
      }`}
    >
      <Eye className="h-4 w-4 shrink-0" />
      <span className="flex-1">{lookBannerText(endsAt, now)}</span>
      {onJoin && (
        <button
          type="button"
          onClick={onJoin}
          className="text-sm font-medium underline underline-offset-2"
        >
          Join the care team
        </button>
      )}
    </div>
  );
}
