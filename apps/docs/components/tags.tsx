import Link from "next/link";
import { CloudUpload, Cpu, Monitor, SignalMedium, Wifi, WifiOff, type LucideIcon } from "lucide-react";
import { badges, CAPABILITIES_PATH, parseTags, type TagGroup, type TagId } from "@/lib/tags";

/**
 * Feature tag badges (ids in lib/tags.ts). In MDX, on the line under a `##` heading:
 *
 *   <Tags of="syncs-later chart" />
 *
 * Each badge links to the Offline capabilities page filtered by that tag.
 */
const GROUP_STYLE: Record<TagGroup, string> = {
  offline: "border-transparent font-medium",
  type: "border-fd-border bg-fd-card text-fd-foreground",
  other: "border-dashed border-fd-border text-fd-muted-foreground",
};

// Offline states: teal (the docs' primary) when it works offline, muted when it doesn't.
const OFFLINE_STYLE: Partial<Record<TagId, string>> = {
  offline: "bg-fd-primary/12 text-fd-primary dark:bg-fd-primary/20",
  "syncs-later": "bg-fd-primary/12 text-fd-primary dark:bg-fd-primary/20",
  partly: "border-fd-primary/50! bg-transparent text-fd-primary",
  online: "bg-fd-muted text-fd-muted-foreground",
  "web-only": "bg-fd-muted text-fd-muted-foreground",
};

export const TAG_ICON: Partial<Record<TagId, LucideIcon>> = {
  offline: WifiOff,
  "syncs-later": CloudUpload,
  partly: SignalMedium,
  online: Wifi,
  "web-only": Monitor,
  "on-device": Cpu,
};

export function tagClass(id: TagId, group: TagGroup) {
  return `${GROUP_STYLE[group]} ${OFFLINE_STYLE[id] ?? ""}`;
}

export function TagBadges({
  ids,
  className = "",
  links = true,
}: {
  ids: readonly TagId[];
  className?: string;
  /** false on the Offline capabilities page itself, where the filters do this job */
  links?: boolean;
}) {
  const list = badges(ids);
  if (!list.length) return null;
  return (
    <div className={`not-prose flex flex-wrap items-center gap-1.5 ${className}`}>
      {list.map((b) => {
        const Icon = TAG_ICON[b.id];
        const cls = `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs leading-5 no-underline ${tagClass(b.id, b.group)}`;
        if (!links)
          return (
            <span key={b.id} title={b.title} className={cls}>
              {Icon ? <Icon aria-hidden className="size-3.5 shrink-0" /> : null}
              {b.label}
            </span>
          );
        return (
          <Link
            key={b.id}
            href={`${CAPABILITIES_PATH}?tag=${b.id}`}
            title={b.title}
            className={`${cls} transition-opacity hover:opacity-80`}
          >
            {Icon ? <Icon aria-hidden className="size-3.5 shrink-0" /> : null}
            {b.label}
          </Link>
        );
      })}
    </div>
  );
}

/** MDX: badges for the section above. */
export function Tags({ of }: { of: string }) {
  return <TagBadges ids={parseTags(of)} className="-mt-3 mb-5" />;
}
