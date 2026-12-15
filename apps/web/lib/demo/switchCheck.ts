// apps/web/lib/demo/switchCheck.ts
//
// The line the admin Server setup section shows when DEMO_MODE is set on a
// server that is not a demo (docs/features/demo-mode-plan.md, Edge cases:
// "DEMO_MODE=true set on a real server"). The setting does nothing there; the
// admin should still learn it is set and take it out.
//
// Nothing is shown without the setting, and nothing on a real demo (where the
// Server setup section is not available anyway).

import type { ServerCheck } from "@/lib/server-config/checks";

export function demoSwitchCheck(envOn: boolean, isDemo: boolean): ServerCheck | null {
  if (!envOn || isDemo) return null;
  return {
    id: "demo",
    label: "Demo setting",
    ok: false,
    detail:
      "DEMO_MODE is set, but this server is not a demo, so the setting does nothing. " +
      "It is only for a public demo with made-up patients: remove it from this server's settings.",
  };
}
