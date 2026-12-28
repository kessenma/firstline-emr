import {
  AUDIENCE_LABELS,
  GROUP_TITLES,
  type WhatsNewGroup,
  readWhatsNew,
  releaseSubtitle,
  releaseTitle,
} from "@/lib/whats-new";

/** `code` spans in a changelog line; everything else is plain text. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/).map((p, i) =>
        p.startsWith("`") && p.endsWith("`") && p.length > 1 ? <code key={i}>{p.slice(1, -1)}</code> : p,
      )}
    </>
  );
}

/**
 * Every release in CHANGELOG.md, newest first, with "Not released yet" on top: what is on the
 * main branch and waiting for the next release. Read at build time (lib/whats-new.ts).
 *
 *   <WhatsNew />
 */
export function WhatsNew() {
  const releases = readWhatsNew();
  return (
    <>
      {releases.map((r) => {
        const sub = releaseSubtitle(r);
        const id = r.unreleased ? "not-released-yet" : `v${r.version}`;
        return (
          <section key={id}>
            <h2 id={id}>{releaseTitle(r)}</h2>
            {sub && <p className="text-fd-muted-foreground text-sm">{sub}</p>}
            {r.lines.length === 0 && r.upgradeNotes.length === 0 && <p>Nothing listed yet.</p>}
            {(Object.keys(GROUP_TITLES) as WhatsNewGroup[]).map((g) => {
              const lines = r.lines.filter((l) => l.group === g);
              if (!lines.length) return null;
              return (
                <div key={g}>
                  <h3>{GROUP_TITLES[g]}</h3>
                  <ul>
                    {lines.map((l, i) => (
                      <li key={i}>
                        <Inline text={l.text} />{" "}
                        <span className="text-fd-muted-foreground text-xs whitespace-nowrap">
                          {AUDIENCE_LABELS[l.audience]} · {l.platforms.join(", ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {r.upgradeNotes.length > 0 && (
              <div>
                <h3>Upgrade notes (for IT)</h3>
                <ul>
                  {r.upgradeNotes.map((u, i) => (
                    <li key={i}>
                      <Inline text={u} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
