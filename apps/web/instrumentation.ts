// apps/web/instrumentation.ts
//
// Runs once when the server starts (Next.js instrumentation hook). Starts the once-a-minute
// sweep that takes charts off doctors' phones when a 24-hour look's time is up
// (lib/patient/chartSyncSweep.ts). Node.js runtime only (Next compiles this file for the edge
// runtime too, where the database module can't load: keep the import inside this check), and
// not during a build.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { startChartSyncSweep } = await import("./lib/patient/chartSyncSweep");
    startChartSyncSweep();
  }
}
