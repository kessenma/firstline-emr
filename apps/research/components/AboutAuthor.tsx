// "About the author" at the end of an article: closed by default (<details>, no script).
// Only authors listed here get one; an article by anyone else shows nothing.

const AUTHORS: Record<string, { paragraphs: string[]; links: { label: string; href: string }[] }> = {
  'Kyle Essenmacher': {
    paragraphs: [
      "I'm Kyle Essenmacher, and I'm building Firstline. My day job is consulting on a US hospital system's patient app, on mobile and web.",
      "For the last year or so I've been building apps that run small language models on the phone itself. The main one is Die Kartei, a German learning app with an on-device tutor. I trained the tutor models myself; they're on Hugging Face.",
    ],
    links: [
      { label: 'LinkedIn', href: 'https://linkedin.com/in/kessenma' },
      { label: 'remote.haus', href: 'https://remote.haus' },
      { label: 'Building a German AI tutor app', href: 'https://diekartei.app/research/german-ai-tutor/' },
      { label: 'Can Kolibri-1 teach my German tutor?', href: 'https://diekartei.app/research/kolibri-bakeoff/' },
      { label: 'Die Kartei on the App Store', href: 'https://apps.apple.com/us/app/die-kartei/id6770390331' },
      { label: 'My models on Hugging Face', href: 'https://huggingface.co/kessenma/models' },
    ],
  },
};

export function AboutAuthor({ author }: { author: string }) {
  const about = AUTHORS[author];
  if (!about) return null;
  return (
    <details className="about-author group mt-12 rounded-lg border border-border bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold [&::-webkit-details-marker]:hidden">
        About the author
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="space-y-3 border-t border-border px-5 pb-5 pt-4 text-[0.98rem] leading-relaxed">
        {about.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-sm">
          {about.links.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                className="text-teal-700 underline decoration-1 underline-offset-[3px] hover:text-teal-900 dark:text-teal-300 dark:hover:text-teal-200"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
