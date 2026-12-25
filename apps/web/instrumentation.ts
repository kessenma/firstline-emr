// apps/web/instrumentation.ts
//
// Runs once when the server starts (Next.js instrumentation hook). Logs any sync or call address
// a production server refuses (lib/org/serviceAddress.ts), and starts the once-a-minute
// sweep that takes charts off doctors' phones when a 24-hour look's time is up
// (lib/patient/chartSyncSweep.ts), and registers with the push gateway when push is on and no
// key is stored yet (lib/push/registration.ts). Node.js runtime only (Next compiles this file for the edge
// runtime too, where the database module can't load: keep the import inside this check), and
// not during a build.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { logRefusedServiceAddresses } = await import("./lib/org/serviceAddress");
    logRefusedServiceAddresses();
    const { startChartSyncSweep } = await import("./lib/patient/chartSyncSweep");
    startChartSyncSweep();
    // iPhone push switched on with no key yet: register with the push gateway once, a little
    // after start-up so this server's address answers (lib/push/registration.ts, plan D7b).
    const { registerOnStart } = await import("./lib/push/registration");
    registerOnStart();
  }
}
