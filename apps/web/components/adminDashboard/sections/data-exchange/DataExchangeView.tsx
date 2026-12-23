// Docs: https://docs.firstline.care/admin/data-exchange/
// apps/web/components/adminDashboard/sections/data-exchange/DataExchangeView.tsx
// Admin → Data exchange: connect to OpenEMR (setup steps, status, pull, send, disconnect), export
// all charts, import a FHIR file (preview, confirm, report, undo), API clients, command-line keys,
// past runs, and people named in imported files. Long runs move forward only while this page is open (it keeps calling /step);
// closing it pauses them.
"use client";

import React from "react";
import { signIn, useSession } from "next-auth/react";
import { SessionExpiredModal } from "@/components/adminDashboard/SessionExpiredModal";
import { useDataExchangeViewModel } from "./DataExchangeViewModel";
import { useConnectionViewModel } from "./useConnectionViewModel";
import { ConnectionPanel } from "./ConnectionPanel";
import { SendPanel } from "./SendPanel";
import { AutoSendCard } from "./AutoSendCard";
import { ApiClientsPanel } from "./ApiClientsPanel";
import { CliKeysPanel } from "./CliKeysPanel";
import { ExportAllPanel } from "./ExportAllPanel";
import { ImportPanel } from "./ImportPanel";
import { PastRunsPanel } from "./PastRunsPanel";
import { PeoplePanel } from "./PeoplePanel";

export default function DataExchangeView({ isDialog }: { isDialog?: boolean }) {
  const { data: session, status } = useSession();
  // The routes answer only admins; don't show their panels (and their errors) to anyone else.
  if (status !== "authenticated" || !session?.user?.isAdmin) return null;
  return <DataExchangeContent isDialog={isDialog} />;
}

function DataExchangeContent({ isDialog: _isDialog }: { isDialog?: boolean }) {
  const vm = useDataExchangeViewModel();
  const cvm = useConnectionViewModel(vm);
  const working = vm.jobs.some((j) => vm.statusFor(j).tone === "working" && j.needsStep);

  return (
    <div className="flex flex-col gap-4">
      <SessionExpiredModal
        isOpen={vm.sessionExpired}
        onClose={vm.clearSessionExpired}
        onSuccessfulLogin={() => void signIn()}
      />
      <p className="text-sm text-muted-foreground">
        Move charts in and out as FHIR files, the format OpenEMR and many other systems read, or connect
        your OpenEMR to pull and send patients.
        {working ? " Keep this page open while a run is working; closing it pauses the run." : ""}
      </p>
      <ConnectionPanel vm={vm} cvm={cvm} />
      {cvm.configured && cvm.connection && <AutoSendCard vm={vm} cvm={cvm} />}
      {cvm.configured && cvm.connection && (
        <div id="dx-send" className="scroll-mt-16">
          <SendPanel vm={vm} cvm={cvm} />
        </div>
      )}
      <ApiClientsPanel vm={vm} />
      <CliKeysPanel vm={vm} />
      <ExportAllPanel vm={vm} />
      <div id="dx-import" className="scroll-mt-16">
        <ImportPanel vm={vm} />
      </div>
      <PastRunsPanel vm={vm} />
      <PeoplePanel vm={vm} />
    </div>
  );
}
