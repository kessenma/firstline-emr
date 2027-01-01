"use client";
// Server Setup: build, preview and copy the diagnostic report for a support
// request (docs/features/admin-first-class-plan.md, phase 3).
import { useState } from "react";
import { useSession } from "next-auth/react";
import axios from "axios";
import { Check, ClipboardCopy, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function DiagnosticReport() {
  const { data: session } = useSession();
  const token = (session?.user as { token?: string } | undefined)?.token;
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get<{ text: string }>("/api/admin/GET/server-report", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      setText(res.data.text);
    } catch {
      setError("Couldn't build the report.");
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button intent="outline" size="sm" onClick={load} disabled={loading}>
          {loading ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <FileText className="mr-1 h-3.5 w-3.5" />}
          {text ? "Build it again" : "Build a diagnostic report"}
        </Button>
        {text && (
          <Button intent="primary" size="sm" onClick={copy}>
            {copied ? <Check className="mr-1 h-3.5 w-3.5" /> : <ClipboardCopy className="mr-1 h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {text && (
        <>
          <p className="text-xs text-muted-foreground">
            This is the whole report. It has setting names and states, versions and check results, but no values, secrets or patient
            data. Read it before you share it.
          </p>
          <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted/50 p-3 text-xs leading-relaxed text-foreground">
            {text}
          </pre>
        </>
      )}
    </div>
  );
}
