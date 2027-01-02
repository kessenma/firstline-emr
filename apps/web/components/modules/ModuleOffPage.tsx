// apps/web/components/modules/ModuleOffPage.tsx
//
// The "switched off" page (docs/features/org-modules/README.md, D10): what a page of a module
// shows, deep links included, while the module is off. The sentence comes from the seam
// (lib/modules.ts, moduleOffRefusal), so it names the module an admin has to switch on first.
// No hooks: the pages draw it on the server.

import Link from "next/link";

export const MODULE_OFF_TITLE = "Switched off";

export function ModuleOffPage({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen text-center p-6" data-module-off>
      <h1 className="text-2xl font-semibold text-foreground">{MODULE_OFF_TITLE}</h1>
      <p className="mt-4 max-w-md text-muted-foreground">{message}</p>
      <Link
        href="/home"
        className="mt-6 px-4 py-2 text-sm bg-primary text-primary-foreground rounded hover:bg-primary/90"
      >
        Back to Home
      </Link>
    </div>
  );
}

export default ModuleOffPage;
