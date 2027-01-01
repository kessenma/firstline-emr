"use client";
// apps/web/components/adminDashboard/sections/medgemma/MedGemmaRunNow.tsx
// Run now (docs/features/medgemma, R4): asks for a batch at once instead of at the next slot.
import { useState } from "react";
import axios from "axios";
import { Button } from "@/components/ui/button";
import { errorText } from "./MedGemmaAdminViewModel";

export function MedGemmaRunNow(props: {
  disabled: boolean;
  running: boolean;
  headers: { Authorization?: string };
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setLine(null);
    try {
      const res = await axios.post<{ message: string }>("/api/admin/medgemma/run-now", {}, { headers: props.headers });
      setLine(res.data.message);
    } catch (e) {
      setLine(errorText(e));
    } finally {
      setBusy(false);
      props.onDone();
    }
  };
  return (
    <div className="flex items-center gap-3">
      <Button type="button" intent="outline" size="sm" disabled={props.disabled || busy} loading={busy} onClick={run}>
        {props.running ? "Running…" : "Run now"}
      </Button>
      {line && <span className="text-sm text-muted-foreground">{line}</span>}
    </div>
  );
}
