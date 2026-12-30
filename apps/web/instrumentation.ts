// apps/web/instrumentation.ts
//
// Runs once when the server starts (Next.js instrumentation hook). Logs any sync or call address
// a production server refuses (lib/org/serviceAddress.ts), starts the once-a-minute
// sweep that takes charts off doctors' phones when a 24-hour look's time is up
// (lib/patient/chartSyncSweep.ts) and the My cases reminders (lib/my-cases/sweep.ts), starts
// the background job that encrypts files stored before encryption and moves files to a new
// storage key (lib/storage/encryption/runner.ts), and registers with the push gateway when push
// is on and no key is stored yet (lib/push/registration.ts).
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
    // My cases reminders (lib/my-cases/sweep.ts): draft not published, no list tomorrow, and
    // the note 3 days before a mission starts.
    const { startMyCasesSweep } = await import("./lib/my-cases/sweep");
    startMyCasesSweep();
    const { startStorageEncryptionJob } = await import("./lib/storage/encryption/runner");
    startStorageEncryptionJob();
    // iPhone push switched on with no key yet: register with the push gateway once, a little
    // after start-up so this server's address answers (lib/push/registration.ts, plan D7b).
    const { registerOnStart } = await import("./lib/push/registration");
    registerOnStart();
  }
}
