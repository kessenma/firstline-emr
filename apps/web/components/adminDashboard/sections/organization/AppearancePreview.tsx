// apps/web/components/adminDashboard/sections/organization/AppearancePreview.tsx
//
// The organization's colours on Firstline's real components, light and dark side by side
// (design-system plan D9, Phase 5b). Each panel scopes its colours to itself
// (previewScope.ts), so nothing outside the preview changes until the colours are saved; then
// staff pages and the phone use the same orgTheme() values (Phase 9).
"use client"

import { Plus, Search } from "lucide-react"
import { ORG_THEME_MODES, type OrgTheme, type OrgThemeMode } from "@firstline/shared/org"
import { buttonIntents } from "@firstline/shared/theme"
import { Button, IconButton } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { previewScopeStyle } from "./previewScope"

const INTENT_LABELS: Record<(typeof buttonIntents)[number], string> = {
  primary: "Primary",
  secondary: "Secondary",
  outline: "Outline",
  ghost: "Ghost",
  destructive: "Delete",
  "destructive-quiet": "Remove",
  link: "Link",
}

/** The Button's own focus-visible ring, drawn without focus so both panels can show it. */
const BUTTON_FOCUS = "ring-(length:--button-ring-width) ring-ring ring-offset-(length:--button-ring-offset) ring-offset-background"
/** The Input's own focus-visible ring, likewise. */
const INPUT_FOCUS = "ring-1 ring-ring"

function Panel({ mode, theme }: { mode: OrgThemeMode; theme: OrgTheme }) {
  return (
    <div
      data-preview-mode={mode}
      // `dark` makes `dark:` classes inside follow the panel, not the dashboard.
      className={`${mode === "dark" ? "dark " : ""}overflow-hidden rounded-lg border border-border bg-background text-foreground`}
      style={previewScopeStyle(mode, theme)}
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-2">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {mode === "light" ? "Light" : "Dark"}
        </span>
      </div>

      <div className="flex flex-col gap-5 p-4">
        {/* A chart header */}
        <div className="flex flex-col gap-3 rounded-md border border-border bg-card p-3 text-card-foreground">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">Amina Haddad</p>
              <p className="text-xs text-muted-foreground">Record no. FL-1042 · 34 years</p>
            </div>
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Seen today</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" intent="outline" size="sm">Care team</Button>
            <Button type="button" intent="outline" size="sm">Send to chat</Button>
            <Button type="button" intent="primary" size="sm">Export</Button>
          </div>
        </div>

        {/* A filter row */}
        <div className="flex flex-col gap-2">
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              aria-label={`Search patients (${mode} preview)`}
              defaultValue="Amina"
              className={`bg-background pl-8 ${INPUT_FOCUS}`}
              tabIndex={-1}
              readOnly
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" intent="primary" size="sm" aria-pressed="true">All</Button>
            <Button type="button" intent="outline" size="sm" aria-pressed="false">Waiting</Button>
            <Button type="button" intent="outline" size="sm" aria-pressed="false">Seen</Button>
            <Button type="button" intent="link" size="sm">Clear filters</Button>
          </div>
        </div>

        {/* Every intent, medium */}
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">Buttons</p>
          <div className="flex flex-wrap gap-2">
            {buttonIntents.map((intent) => (
              <Button key={intent} type="button" intent={intent} size="md">
                {INTENT_LABELS[intent]}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" intent="primary" size="sm">Small</Button>
            <IconButton type="button" intent="primary" size="icon" label="Add" icon={<Plus />} />
            <Button type="button" intent="primary" disabled>Disabled</Button>
            <Button type="button" intent="primary" loading>Saving</Button>
            <Button type="button" intent="primary" className={BUTTON_FOCUS}>Focused</Button>
          </div>
        </div>

        {/* A link in text, and the secondary colour */}
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            Read the{" "}
            <a
              href="#appearance-preview"
              onClick={(e) => e.preventDefault()}
              className="text-[color:var(--color-primary-text)] underline underline-offset-4"
            >
              privacy notice
            </a>{" "}
            before you start.
          </p>
          <div className="flex flex-col gap-1">
            <div className="h-2 w-full rounded-full bg-muted">
              <div className="h-2 w-2/3 rounded-full bg-[color:var(--color-brand-accent)]" />
            </div>
            <span className="text-xs text-muted-foreground">Progress and highlights use the secondary color.</span>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AppearancePreview({ theme }: { theme: OrgTheme }) {
  return (
    <div id="appearance-preview" className="grid gap-3 lg:grid-cols-2" data-testid="appearance-preview">
      {ORG_THEME_MODES.map((mode) => (
        <Panel key={mode} mode={mode} theme={theme} />
      ))}
    </div>
  )
}

export default AppearancePreview
