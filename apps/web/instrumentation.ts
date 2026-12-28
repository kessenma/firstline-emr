// apps/web/instrumentation.ts
//
// Runs once when the server starts (Next.js instrumentation hook). Logs any sync or call address
// a production server refuses (lib/org/serviceAddress.ts), starts the once-a-minute
// sweep that takes charts off doctors' phones when a 24-hour look's time is up
// (lib/patient/chartSyncSweep.ts), and starts the background job that encrypts files stored
// before encryption and moves files to a new storage key (lib/storage/encryption/runner.ts).
// Node.js runtime only (Next compiles this file for the edge
// runtime too, where the database module can't load: keep the import inside this check), and
// not during a build.

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { logRefusedServiceAddresses } = await import("./lib/org/serviceAddress");
    logRefusedServiceAddresses();
    // Without a usable storage key no file is stored: say so in the deploy log too.
    const { logStorageKeyState } = await import("./lib/storage/storageKey");
    logStorageKeyState();
    const { startChartSyncSweep } = await import("./lib/patient/chartSyncSweep");
    startChartSyncSweep();
    const { startStorageEncryptionJob } = await import("./lib/storage/encryption/runner");
    startStorageEncryptionJob();
  }
}
