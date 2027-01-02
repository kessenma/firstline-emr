// apps/web/components/adminDashboard/AdminDashboardView.tsx
"use client";

import React, { useCallback, useEffect, useState, useMemo } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  RefreshCw,
  Search,
  HelpCircle,
  LayoutGrid,
  List,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Heading } from "@/components/ui/text";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { AdminConfigProvider } from "@/components/adminDashboard/context/AdminConfigContext";
import { useAdminSectionNav } from "./context/AdminSectionNavContext";
import SetupChecklistView from "./setup-checklist/SetupChecklistView";
import CodeListNoticesReminderView from "./code-list-notices/CodeListNoticesReminderView";
import OpenCoolifyButton from "./coolify/OpenCoolifyButton";
import { ExpandableSection } from "./shared/ExpandableSection";
import { DemoBlockedSection } from "./shared/DemoBlockedSection";
import { demoBlockedSection } from "@/lib/demo/adminSections";
import { useDemo } from "@/components/demo/useDemo";
import { ToastContext, useToastState } from "@/components/hooks/useToast";
import { ToastComponent } from "@/components/hooks/useToast";
import { AdminSessionEnded } from "./AdminSessionEnded";
import {
  sections,
  getSectionsByCategory,
  CATEGORY_ORDER,
  type SectionCategory,
  type SectionDefinition,
} from "./sectionRegistry";
import { shown } from "@/lib/i18n/labels";
import { adminCategoryLabel, adminSectionWords } from "@firstline/shared/admin";
import { useOrg } from "@/components/org/OrgProvider";
import { sectionMatchesSearch } from "./sectionSearch";
import { refreshOnScreen } from "./refreshSection";

// ─── Sections rendered by the server ─────────────────────────────────────────

/**
 * A section the server rendered and handed to the page as a finished piece (its title, icon
 * and body), next to the ones in sectionRegistry.ts. For a section that exists on some servers
 * only: this file and the registry then hold nothing about it.
 */
export interface ServerSection {
  id: string;
  title: string;
  category: SectionCategory;
  icon: React.ReactNode;
  body: React.ReactNode;
  /** Open it when the page loads. */
  open?: boolean;
}

function asDefinition(section: ServerSection): SectionDefinition {
  return {
    id: section.id as SectionDefinition["id"],
    title: section.title,
    category: section.category,
    icon: (() => <>{section.icon}</>) as unknown as SectionDefinition["icon"],
    component: () => <>{section.body}</>,
  };
}

/** Languages: a section is also found by its title as the reader sees it. */
const shownTitleMatches = (s: SectionDefinition, searchTerm: string) =>
  searchTerm.trim() !== "" && shown(s.title).toLocaleLowerCase().includes(searchTerm.trim().toLocaleLowerCase());

// ─── Section body ────────────────────────────────────────────────────────────

/**
 * A section's own screen. On a demo server, a section the demo doesn't run
 * shows what it does and a note instead (lib/demo/adminSections.ts), and its
 * component is never mounted, so it sends no requests.
 */
function SectionBody({ section }: { section: SectionDefinition }) {
  const demo = useDemo();
  const blocked = demo ? demoBlockedSection(section.id) : null;
  if (blocked) return <DemoBlockedSection section={blocked} />;
  const SectionComponent = section.component;
  return <SectionComponent isDialog={false} />;
}

/**
 * Reloads what is open (refreshSection.ts) and spins until its requests are done. A native
 * title for the hint: components/form/Tooltip has no hover logic of its own.
 */
function RefreshButton({ label, onRefresh }: { label: string; onRefresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={run}
      disabled={busy}
      aria-label={label}
      title={label}
      aria-busy={busy}
    >
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
    </Button>
  );
}

// ─── Grid View ───────────────────────────────────────────────────────────────

function SectionGrid({
  sectionsByCategory,
  searchTerm,
  onSelectSection,
}: {
  sectionsByCategory: Map<SectionCategory, SectionDefinition[]>;
  searchTerm: string;
  onSelectSection: (section: SectionDefinition) => void;
}) {
  let totalVisible = 0;
  const missionWordKey = useOrg().missionWord;

  return (
    <>
      {CATEGORY_ORDER.map((category) => {
        const categorySections = sectionsByCategory.get(category) ?? [];
        const visible = categorySections.filter((s) => sectionMatchesSearch(s, searchTerm) || shownTitleMatches(s, searchTerm));
        if (visible.length === 0) return null;
        totalVisible += visible.length;

        return (
          <div key={category} className="mt-8 first:mt-0">
            <div className="flex items-center gap-3 mb-4">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">
                {shown(adminCategoryLabel(category, missionWordKey))}
              </h2>
              <Separator className="flex-1" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {visible.map((section) => {
                const Icon = section.icon;
                return (
                  <Card
                    key={section.id}
                    className="group flex flex-col items-center justify-center gap-2 p-4 cursor-pointer border border-border bg-card hover:bg-muted/60 hover:border-primary/30 transition-colors"
                    onClick={() => onSelectSection(section)}
                  >
                    <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-muted group-hover:bg-primary/10 transition-colors">
                      <Icon className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>
                    <span className="text-xs font-medium text-center text-foreground leading-tight">
                      {shown(section.title)}
                    </span>
                    {section.subtitle && (
                      <span className="text-caption text-center text-muted-foreground line-clamp-2">
                        {section.subtitle}
                      </span>
                    )}
                  </Card>
                );
              })}
            </div>
          </div>
        );
      })}

      {totalVisible === 0 && (
        <p className="mt-8 text-center text-muted-foreground">
          No sections match your search.
        </p>
      )}
    </>
  );
}

// ─── Section Detail (inline full-width) ──────────────────────────────────────

function SectionDetail({
  section,
  reloadKey,
  onBack,
  onRefresh,
}: {
  section: SectionDefinition;
  reloadKey: number;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}) {
  const Icon = section.icon;

  return (
    <div>
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-4"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dashboard
      </button>
      <Card className="border border-border bg-card p-6">
        <div className="flex items-center gap-2 mb-6">
          <Icon className="h-5 w-5 text-muted-foreground" aria-hidden />
          {/* The open section is the page: its title is the page's only h1 (W9). */}
          <Heading level={1}>
            {shown(section.title)}
          </Heading>
          <div className="ml-auto">
            <RefreshButton label="Reload this section" onRefresh={onRefresh} />
          </div>
        </div>
        {/* A new key mounts the section again on refresh (refreshSection.ts). */}
        <React.Fragment key={`${section.id}:${reloadKey}`}>
          <SectionBody section={section} />
        </React.Fragment>
      </Card>
    </div>
  );
}

// ─── Accordion (list) View ───────────────────────────────────────────────────

function SectionAccordion({
  sectionsByCategory,
  searchTerm,
  openSection,
  reloads,
  onToggleSection,
}: {
  sectionsByCategory: Map<SectionCategory, SectionDefinition[]>;
  searchTerm: string;
  openSection: string | null;
  reloads: Record<string, number>;
  onToggleSection: (sectionId: string) => void;
}) {
  let totalVisible = 0;
  const missionWordKey = useOrg().missionWord;

  return (
    <>
      {CATEGORY_ORDER.map((category) => {
        const categorySections = sectionsByCategory.get(category) ?? [];
        const visible = categorySections.filter((s) => sectionMatchesSearch(s, searchTerm) || shownTitleMatches(s, searchTerm));
        if (visible.length === 0) return null;
        totalVisible += visible.length;

        return (
          <div key={category} className="mt-8 first:mt-0">
            <div className="flex items-center gap-3 mb-4">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">
                {shown(adminCategoryLabel(category, missionWordKey))}
              </h2>
              <Separator className="flex-1" />
            </div>
            {visible.map((section) => {
              return (
                <ExpandableSection
                  key={section.id}
                  id={section.id}
                  title={section.title}
                  icon={section.icon}
                  isOpen={openSection === section.id}
                  onToggle={() => onToggleSection(section.id)}
                >
                  <React.Fragment key={`${section.id}:${reloads[section.id] ?? 0}`}>
                    <SectionBody section={section} />
                  </React.Fragment>
                </ExpandableSection>
              );
            })}
          </div>
        );
      })}

      {totalVisible === 0 && (
        <p className="mt-8 text-center text-muted-foreground">
          No sections match your search.
        </p>
      )}
    </>
  );
}

// ─── Main Dashboard Content ──────────────────────────────────────────────────

const AdminDashboardContent = ({ serverSections }: { serverSections?: ServerSection[] }) => {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchTerm, setSearchTerm] = useState("");
  // The section open in the list view (the grid's open section is activeSection).
  const [openListSection, setOpenListSection] = useState<string | null>(null);
  // Bumped per section to mount it again on refresh (sections that load outside React Query).
  const [reloads, setReloads] = useState<Record<string, number>>({});
  const queryClient = useQueryClient();

  const ctx = useAdminSectionNav()!;
  const { activeSection, selectSection, goBack } = ctx;
  // The Coolify link and the setup checklist describe the real server: a demo
  // doesn't show them (their routes are blocked there).
  const demo = useDemo();

  const fromServer = useMemo(() => (serverSections ?? []).map(asDefinition), [serverSections]);
  // Sections about missions in the organisation's word (a telehealth demo visitor: Programs).
  const missionWordKey = useOrg().missionWord;
  const sectionsByCategory = useMemo(() => {
    const grouped = getSectionsByCategory();
    for (const [category, list] of grouped) grouped.set(category, list.map((s) => adminSectionWords(s, missionWordKey)));
    for (const section of fromServer) grouped.get(section.category)?.push(section);
    return grouped;
  }, [fromServer, missionWordKey]);

  // A section the server asks to open (after one of its forms was sent), and a section that
  // was open when the server rendered it again.
  useEffect(() => {
    const wanted = (serverSections ?? []).findIndex((section) => section.open);
    const current = fromServer.find((section) => section.id === activeSection?.id);
    if (wanted >= 0) selectSection(fromServer[wanted]);
    else if (current && current !== activeSection) selectSection(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromServer]);

  // A notification can link straight to one section: /admin?section=<id>
  // (e.g. a two-factor reset waiting for a second administrator).
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("section");
    const section = id ? sections.find((s) => s.id === id) : undefined;
    if (section) selectSection(adminSectionWords(section, missionWordKey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectSection]);

  // Refresh reloads the open section (refreshSection.ts); with none open, the cards above
  // the sections. Not a timer: the button spins while the requests run.
  const openSection =
    viewMode === "grid"
      ? activeSection
      : [...sectionsByCategory.values()].flat().find((s) => s.id === openListSection) ?? null;
  const refresh = useCallback(async () => {
    const remount =
      openSection && openSection.reload !== "queries"
        ? () => setReloads((prev) => ({ ...prev, [openSection.id]: (prev[openSection.id] ?? 0) + 1 }))
        : undefined;
    await refreshOnScreen(queryClient, { remount });
  }, [queryClient, openSection]);

  // When a grid tile is selected, show the section detail inline
  if (viewMode === "grid" && activeSection) {
    return (
      <div className="bg-background container px-4 py-8 mx-auto">
        <SectionDetail
          section={activeSection}
          reloadKey={reloads[activeSection.id] ?? 0}
          onBack={goBack}
          onRefresh={refresh}
        />
      </div>
    );
  }

  return (
    <div className="bg-background container px-4 py-8 mx-auto">
      <div className="flex flex-col justify-between items-center mb-8 space-y-4 md:flex-row md:space-y-0">
        <Heading level={1}>Admin Dashboard</Heading>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {!demo && <OpenCoolifyButton />}
          <div className="relative">
            <Input
              type="text"
              placeholder="Search sections..."
              aria-label="Search sections by name, description or category"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4"
            />
            <Search className="absolute left-3 top-1/2 text-muted-foreground transform -translate-y-1/2" />
          </div>

          {/* View mode toggle */}
          <div className="flex items-center border border-border rounded-md">
            <Button
              variant={viewMode === "grid" ? "default" : "ghost"}
              size="icon"
              className="rounded-r-none h-9 w-9"
              onClick={() => {
                setViewMode("grid");
                goBack();
              }}
            >
              <LayoutGrid className="w-4 h-4" />
            </Button>
            <Button
              variant={viewMode === "list" ? "default" : "ghost"}
              size="icon"
              className="rounded-l-none h-9 w-9"
              onClick={() => setViewMode("list")}
            >
              <List className="w-4 h-4" />
            </Button>
          </div>

          <RefreshButton
            label={openSection ? "Reload the open section" : "Reload the dashboard"}
            onRefresh={refresh}
          />
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline" size="icon">
                <HelpCircle className="w-4 h-4" />
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Admin Dashboard Help</DialogTitle>
                <DialogDescription>
                  This dashboard allows you to manage various aspects of the
                  system. Click on each section to expand and view details. The
                  search bar finds a section by its name, its description or its
                  category. Toggle between grid and list views using the view
                  switcher. The refresh button reloads the open section&apos;s data.
                </DialogDescription>
              </DialogHeader>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {!searchTerm.trim() && <CodeListNoticesReminderView />}
      {!searchTerm.trim() && !demo && <SetupChecklistView />}

      {viewMode === "grid" ? (
        <SectionGrid
          sectionsByCategory={sectionsByCategory}
          searchTerm={searchTerm}
          onSelectSection={selectSection}
        />
      ) : (
        <SectionAccordion
          sectionsByCategory={sectionsByCategory}
          searchTerm={searchTerm}
          openSection={openListSection}
          reloads={reloads}
          onToggleSection={(id) => setOpenListSection((prev) => (prev === id ? null : id))}
        />
      )}
    </div>
  );
};

const AdminDashboardView = ({
  analyticsPassphrase,
  serverSections,
}: {
  analyticsPassphrase?: string;
  serverSections?: ServerSection[];
}) => {
  const [queryClient] = useState(() => new QueryClient());
  const toastState = useToastState();

  return (
    <ToastContext.Provider value={toastState}>
      <QueryClientProvider client={queryClient}>
        <AdminConfigProvider analyticsPassphrase={analyticsPassphrase}>
          <AdminDashboardContent serverSections={serverSections} />
          <AdminSessionEnded />
          <ToastComponent />
        </AdminConfigProvider>
      </QueryClientProvider>
    </ToastContext.Provider>
  );
};

export default AdminDashboardView;
