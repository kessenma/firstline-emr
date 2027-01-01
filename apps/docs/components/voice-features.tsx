import Link from "next/link";
import { allSections } from "@/lib/tag-index";
import { TAGS, VOICE_TAGS, voiceOf } from "@/lib/tags";
import { TAG_ICON, TagBadges } from "./tags";

/**
 * MDX: the Voice features list. Every section with a voice tag (lib/tags.ts), grouped by its first
 * voice tag, with the section's `voice="…"` line and its other tags. The offline badge comes from
 * the section's own tags, so this page makes no offline claim of its own.
 */
export async function VoiceFeatures() {
  const rows = (await allSections()).filter((s) => voiceOf(s.tags));
  const groups = VOICE_TAGS.map((t) => [t, rows.filter((r) => voiceOf(r.tags) === t)] as const).filter(
    ([, list]) => list.length > 0,
  );

  return (
    <div className="not-prose my-6 flex flex-col gap-6">
      {groups.map(([voice, list]) => {
        const Icon = TAG_ICON[voice];
        return (
          <section key={voice} id={voice} className="flex scroll-mt-24 flex-col gap-2">
            <div className="flex flex-col gap-0.5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                {Icon ? <Icon aria-hidden className="size-4 shrink-0 text-fd-primary" /> : null}
                {TAGS[voice].label}
              </h3>
              <p className="text-xs text-fd-muted-foreground">{TAGS[voice].title}.</p>
            </div>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {list.map((r) => (
                <li key={r.url} className="flex flex-col gap-1.5 rounded-lg border px-3 py-2">
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="flex min-w-0 flex-col">
                      <Link href={r.url} className="text-sm font-medium text-fd-foreground hover:underline">
                        {r.heading}
                      </Link>
                      <span className="text-xs text-fd-muted-foreground">{r.page}</span>
                    </div>
                    <TagBadges
                      ids={r.tags.filter((t) => t !== voice && TAGS[t].group !== "type")}
                      className="sm:shrink-0 sm:justify-end"
                      links={false}
                    />
                  </div>
                  {r.voice ? <p className="text-sm text-fd-foreground">{r.voice}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
