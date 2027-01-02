// apps/web/components/whatsNew/WhatsNewView.tsx
//
// The What's new page's look, after Die Kartei's WhatsNewView (whats-new-in-the-apps.md W5):
// the open releases first, lines by group with the group's icon, "New" on lines not read yet,
// "(beta)" as a Beta tag, a Web or Phone tag per line; earlier releases folded; the full
// changelog in the docs at the bottom. A server component: no state, folding is <details>.
// Changelog lines are English and stay left to right inside a right-to-left screen (W9).
import type React from "react";
import { ChevronDown, Circle, ExternalLink, Minus, RefreshCw, Shield, Sparkles, Wrench } from "lucide-react";
import type { I18n } from "@firstline/shared/i18n";
import { clinicalDate } from "@firstline/shared/i18n";
import {
  groupLines,
  lineKey,
  splitBeta,
  whatsNewDocsUrl,
  type ReleaseView,
  type WhatsNewGroupOrOther,
  type WhatsNewLine,
} from "@firstline/shared/whatsNew";
import { PageHeader } from "@/components/ui/page-header";
import { Heading, Text } from "@/components/ui/text";
import type { WhatsNewPage } from "@/lib/whatsNew/view";

const GROUP_ICON: Record<WhatsNewGroupOrOther, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  added: Sparkles,
  changed: RefreshCw,
  fixed: Wrench,
  security: Shield,
  removed: Minus,
  deprecated: Minus,
  other: Circle,
};

function GroupName({ group }: { group: WhatsNewGroupOrOther }) {
  switch (group) {
    case "added":
      return <>Added</>;
    case "changed":
      return <>Changed</>;
    case "fixed":
      return <>Fixed</>;
    case "security":
      return <>Security</>;
    case "removed":
      return <>Removed</>;
    case "deprecated":
      return <>Deprecated</>;
    default:
      return <>Other</>;
  }
}

/** `code` spans in a changelog line as <code>; the rest as written. */
function LineText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/).map((part, i) =>
        part.length > 1 && part.startsWith("`") && part.endsWith("`") ? (
          <code key={i} className="text-code">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Tag({ children, strong = false }: { children: React.ReactNode; strong?: boolean }) {
  return (
    <span
      className={
        strong
          ? "inline-flex items-center rounded-full bg-primary px-2 text-caption font-semibold text-primary-foreground"
          : "inline-flex items-center rounded-full border border-border px-2 text-caption text-muted-foreground"
      }
    >
      {children}
    </span>
  );
}

function Line({ line, isNew }: { line: WhatsNewLine; isNew: boolean }) {
  const { text, beta } = splitBeta(line.text);
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1" data-whats-new-line={lineKey(line.text)}>
      <span dir="ltr" lang="en" translate="no" className="min-w-0 flex-1 basis-64 text-start text-body">
        <LineText text={text} />
      </span>
      <span className="flex shrink-0 flex-wrap items-center gap-1">
        {isNew && <Tag strong>New</Tag>}
        {beta && <Tag>Beta</Tag>}
        {line.platforms.includes("web") && <Tag>Web</Tag>}
        {line.platforms.includes("phone") && <Tag>Phone</Tag>}
      </span>
    </li>
  );
}

function ReleaseLines({ view, newKeys }: { view: ReleaseView; newKeys: ReadonlySet<string> }) {
  return (
    <div className="flex flex-col gap-4">
      {groupLines(view.lines).map(({ group, lines }) => {
        const Icon = GROUP_ICON[group];
        return (
          <div key={group} className="flex flex-col gap-1">
            <Heading level={3} role="label" tone="muted" className="flex items-center gap-2">
              <Icon className="size-4 shrink-0" aria-hidden />
              <GroupName group={group} />
            </Heading>
            <ul className="flex flex-col">
              {lines.map((line, i) => (
                <Line key={`${i}-${lineKey(line.text)}`} line={line} isNew={newKeys.has(lineKey(line.text))} />
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function ReleaseTitle({ view }: { view: ReleaseView }) {
  const version = view.release.version;
  return view.release.unreleased || !version ? <>Not released yet</> : <>Version {version}</>;
}

function releaseKey(view: ReleaseView): string {
  return view.release.unreleased ? "unreleased" : `v${view.release.version}`;
}

export function WhatsNewView({ page, i18n }: { page: WhatsNewPage; i18n: I18n }) {
  const newKeys = new Set(page.newKeys);
  const dateOf = (view: ReleaseView) => (view.release.date ? clinicalDate(view.release.date, "date", i18n) : "");
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pb-28 pt-20">
      <PageHeader
        title="What's new"
        description="What changed in Firstline for you, on the web and on the phone. Lines you haven't seen yet are marked New."
        icon={<Sparkles className="size-6 shrink-0 text-primary" aria-hidden />}
      />

      {page.open.length === 0 && page.earlier.length === 0 && (
        <Text tone="muted">Nothing is listed for you yet.</Text>
      )}

      {page.open.map((view) => (
        <section key={releaseKey(view)} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-col gap-1">
            <Heading level={2} role="sectionTitle">
              <ReleaseTitle view={view} />
            </Heading>
            {view.release.date && (
              <Text role="caption" tone="muted">
                {dateOf(view)}
              </Text>
            )}
          </div>
          <ReleaseLines view={view} newKeys={newKeys} />
        </section>
      ))}

      {page.earlier.length > 0 && (
        <section className="flex flex-col gap-3">
          <Heading level={2} role="sectionTitle">
            Earlier releases
          </Heading>
          {page.earlier.map((view) => (
            <details key={releaseKey(view)} className="group rounded-lg border border-border bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                <span className="flex flex-col">
                  <span className="text-body-strong">
                    <ReleaseTitle view={view} />
                  </span>
                  {view.release.date && (
                    <Text as="span" role="caption" tone="muted">
                      {dateOf(view)}
                    </Text>
                  )}
                </span>
                <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="px-4 pb-4">
                <ReleaseLines view={view} newKeys={new Set()} />
              </div>
            </details>
          ))}
        </section>
      )}

      <a
        href={whatsNewDocsUrl()}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 self-start text-body text-primary underline-offset-4 hover:underline"
      >
        The full changelog
        <ExternalLink className="size-4 shrink-0" aria-hidden />
      </a>
    </div>
  );
}
