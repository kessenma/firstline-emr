"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { GROUP_LABEL, isTag, offlineOf, TAGS, TYPE_TAGS, type OfflineTag, type TagId } from "@/lib/tags";
import { TAG_ICON, TagBadges } from "./tags";

export type CapabilityRow = { page: string; section: string; url: string; tags: TagId[] };

type Mode = "all" | "works" | "partly" | "needs";
const MODES: { id: Mode; label: string; match: OfflineTag[]; icon?: TagId }[] = [
  { id: "all", label: "Everything", match: [] },
  { id: "works", label: "Works offline", match: ["offline", "syncs-later"], icon: "offline" },
  { id: "partly", label: "Partly offline", match: ["partly"], icon: "partly" },
  { id: "needs", label: "Needs a connection", match: ["online", "web-only"], icon: "online" },
];

// Works offline first, then partly, then the rest.
const RANK: Record<OfflineTag, number> = { offline: 0, "syncs-later": 0, partly: 1, online: 2, "web-only": 3 };

function Chip({
  on,
  onClick,
  children,
  title,
  icon,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
  icon?: TagId;
}) {
  const Icon = icon ? TAG_ICON[icon] : undefined;
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      aria-pressed={on}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors ${
        on
          ? "border-fd-primary bg-fd-primary text-fd-primary-foreground"
          : "border-fd-border bg-fd-card text-fd-foreground hover:bg-fd-accent"
      }`}
    >
      {Icon ? <Icon aria-hidden className="size-3.5 shrink-0" /> : null}
      {children}
    </button>
  );
}

export function CapabilitiesClient({ rows }: { rows: CapabilityRow[] }) {
  const [mode, setMode] = useState<Mode>("all");
  const [types, setTypes] = useState<TagId[]>([]);
  const [extra, setExtra] = useState<TagId[]>([]);

  // ?tag=… from a badge elsewhere on the site
  useEffect(() => {
    const tag = new URLSearchParams(window.location.search).get("tag");
    if (!tag || !isTag(tag)) return;
    const m = MODES.find((x) => (x.match as string[]).includes(tag));
    if (m) setMode(m.id);
    else if (TAGS[tag].group === "type") setTypes([tag]);
    else setExtra([tag]);
  }, []);

  const shown = useMemo(() => {
    const match = MODES.find((m) => m.id === mode)!.match;
    return rows.filter((r) => {
      const off = offlineOf(r.tags);
      return (
        (match.length === 0 || (off && match.includes(off))) &&
        (types.length === 0 || types.some((t) => r.tags.includes(t))) &&
        extra.every((t) => r.tags.includes(t))
      );
    });
  }, [rows, mode, types, extra]);

  const groups = useMemo(() => {
    const byType = new Map<TagId, CapabilityRow[]>();
    for (const r of shown) {
      const first = r.tags.find((t) => TAGS[t].group === "type");
      if (!first) continue;
      byType.set(first, [...(byType.get(first) ?? []), r]);
    }
    return TYPE_TAGS.filter((t) => byType.has(t)).map((t) => {
      const list = byType.get(t)!;
      list.sort((a, b) => RANK[offlineOf(a.tags) ?? "online"] - RANK[offlineOf(b.tags) ?? "online"]);
      return [t, list] as const;
    });
  }, [shown]);

  const count = (m: Mode) => {
    const match = MODES.find((x) => x.id === m)!.match;
    return rows.filter((r) => {
      const off = offlineOf(r.tags);
      return off && match.includes(off);
    }).length;
  };
  const filtered = mode !== "all" || types.length > 0 || extra.length > 0;
  const toggle = (list: TagId[], set: (v: TagId[]) => void, t: TagId) =>
    set(list.includes(t) ? list.filter((x) => x !== t) : [...list, t]);

  return (
    <div className="not-prose my-6 flex flex-col gap-6">
      <div className="flex flex-col gap-4 rounded-xl border bg-fd-card p-4">
        <Row label={GROUP_LABEL.offline}>
          {MODES.map((m) => (
            <Chip key={m.id} on={mode === m.id} onClick={() => setMode(m.id)} icon={m.icon}>
              {m.label}
              {m.id !== "all" ? <span className="opacity-70">{count(m.id)}</span> : null}
            </Chip>
          ))}
        </Row>
        <Row label={GROUP_LABEL.type}>
          {TYPE_TAGS.map((t) => (
            <Chip key={t} on={types.includes(t)} onClick={() => toggle(types, setTypes, t)} title={TAGS[t].title}>
              {TAGS[t].label}
            </Chip>
          ))}
        </Row>
        <Row label={GROUP_LABEL.other}>
          <Chip
            on={extra.includes("on-device")}
            onClick={() => toggle(extra, setExtra, "on-device")}
            title={TAGS["on-device"].title}
            icon="on-device"
          >
            {TAGS["on-device"].label}
          </Chip>
        </Row>
        <div className="flex items-center justify-between text-xs text-fd-muted-foreground">
          <span>
            {shown.length} of {rows.length} features
          </span>
          {filtered ? (
            <button
              type="button"
              className="underline"
              onClick={() => {
                setMode("all");
                setTypes([]);
                setExtra([]);
              }}
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {groups.length === 0 && <p className="text-sm text-fd-muted-foreground">Nothing matches all of these.</p>}
      {groups.map(([type, list]) => (
        <section key={type} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{TAGS[type].label}</h3>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {list.map((r) => (
              <li
                key={r.url}
                className="flex flex-col gap-1.5 rounded-lg border px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
              >
                <div className="flex min-w-0 flex-col">
                  <Link href={r.url} className="text-sm font-medium text-fd-foreground hover:underline">
                    {r.section}
                  </Link>
                  <span className="text-xs text-fd-muted-foreground">{r.page}</span>
                </div>
                <TagBadges ids={r.tags.filter((t) => t !== type)} className="sm:justify-end" links={false} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-fd-muted-foreground">{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
