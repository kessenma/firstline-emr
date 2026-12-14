// components/adminDashboard/code-list-notices/CodeListNoticesReminderView.tsx
//
// Shown once on the Admin Dashboard when the organization published its own staff terms and
// they lack the code list notices (Q107). Until the admin closes it, once per account (Q124;
// useCodeListNoticesReminder).
"use client";
import { Check, Copy, Info, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sections } from "../sectionRegistry";
import { useAdminSectionNav } from "../context/AdminSectionNavContext";
import { useCodeListNoticesReminder } from "./useCodeListNoticesReminder";

const DOCS_LEGAL = "https://docs.firstline.care/admin/organization/#legal-documents";

export default function CodeListNoticesReminderView() {
  const vm = useCodeListNoticesReminder();
  const nav = useAdminSectionNav();
  if (!vm.visible) return null;

  const openLegal = () => {
    const legal = sections.find((s) => s.id === "legal-documents");
    if (legal && nav) nav.selectSection(legal);
  };

  return (
    <section
      aria-labelledby="code-list-notices-title"
      className="mb-6 rounded-xl border border-border bg-card p-4 shadow-sm"
      data-testid="code-list-notices-reminder"
    >
      <div className="flex items-start gap-3">
        <Info className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h2 id="code-list-notices-title" className="text-base font-semibold text-foreground">
            Your staff terms may need the code list notices
          </h2>
          <p className="text-sm text-muted-foreground">
            Firstline&apos;s built-in staff terms now end with a short Code lists section: the notices
            for the LOINC and RxNorm lists that come with Firstline. Your organization&apos;s own staff
            terms don&apos;t include it yet. When you next edit them, you may want to add it.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={vm.toggleText} aria-expanded={vm.showText}>
              {vm.showText ? "Hide the text" : "Show the text"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={vm.copy}>
              {vm.copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
              {vm.copied ? "Copied" : "Copy the section"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={openLegal}>
              Open Legal Documents
            </Button>
            <a
              href={DOCS_LEGAL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              About staff terms
            </a>
          </div>
          {vm.showText && (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted p-3 font-sans text-xs text-foreground">
              {vm.section}
            </pre>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={vm.dismiss}
          aria-label="Don't show this again"
          title="Don't show this again"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </section>
  );
}
