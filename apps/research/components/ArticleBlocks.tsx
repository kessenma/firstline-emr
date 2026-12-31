import type { ReactNode } from 'react';

// More article blocks for MDX (registered in mdx-components.tsx, like components/mdx.tsx).

/** A paper-style abstract at the top of an article. */
export function Abstract({ children }: { children: ReactNode }) {
  return (
    <section aria-labelledby="abstract" className="rounded-lg border border-border bg-card px-5 py-4 [&>p]:m-0 [&>p+p]:mt-3">
      <h2 id="abstract" className="!mt-0 mb-2 font-mono !text-[11px] uppercase !tracking-[0.06em] text-teal-700 dark:text-teal-300">
        Abstract
      </h2>
      {children}
    </section>
  );
}

// Logos in public/logos, shown small and only to identify a model or tool (they belong to
// their owners; nobody named here endorsed this work). Where each came from:
//   gemma.png         the Gemma mark, copied from Die Kartei's brand/model-logos (its own source
//                     wasn't recorded there); swap in a file from Google if one is published
//   tii.png           TII's avatar on Hugging Face (huggingface.co/tiiuae), 2026-12-31
//   ggml.png          ggml-org's avatar on Hugging Face (huggingface.co/ggml-org), llama.cpp's org
//   hugging-face.svg  Hugging Face's brand page (huggingface.co/brand), hf-logo.svg
type Logo = { src: string; alt: string };

function Mark({ logo, size = 28 }: { logo: Logo; size?: number }) {
  return (
    // Plain <img>: the site is a static export with unoptimised images.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logo.src}
      alt={logo.alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      style={{ width: size, height: size }}
      className="shrink-0 self-start rounded-md bg-white object-contain p-0.5 ring-1 ring-border"
    />
  );
}

type Model = { name: string; maker: string; logo: Logo; facts: string[]; href: string };

const MODELS: Model[] = [
  {
    name: 'MedGemma 2 E4B',
    maker: 'Google',
    logo: { src: '/logos/gemma.png', alt: 'Gemma logo' },
    facts: ['Trained for medical text and images', '4.5B effective parameters', '5.65 GB at 4-bit'],
    href: 'https://huggingface.co/google/medgemma-2-E4B-it',
  },
  {
    name: 'Falcon-H1 7B and 3B',
    maker: 'Technology Innovation Institute (TII), Abu Dhabi',
    logo: { src: '/logos/tii.png', alt: 'TII logo' },
    facts: ['General models, Arabic among 18 languages', '7B and 3B parameters', '4.60 GB and 1.89 GB at 4-bit'],
    href: 'https://huggingface.co/tiiuae/Falcon-H1-7B-Instruct',
  },
];

const TOOLS: { name: string; logo: Logo; href: string }[] = [
  { name: 'llama.cpp', logo: { src: '/logos/ggml.png', alt: 'ggml logo' }, href: 'https://github.com/ggml-org/llama.cpp' },
  { name: 'Hugging Face', logo: { src: '/logos/hugging-face.svg', alt: 'Hugging Face logo' }, href: 'https://huggingface.co' },
];

/** The two models side by side, with the tools they ran on. */
export function ModelCards() {
  return (
    <figure className="!my-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {MODELS.map((m) => (
          <a
            key={m.name}
            href={m.href}
            className="flex gap-3 rounded-lg border border-border bg-card px-4 py-3 no-underline hover:border-teal-500"
          >
            <Mark logo={m.logo} size={32} />
            <span className="min-w-0">
              <span className="block font-semibold leading-snug text-foreground">{m.name}</span>
              <span className="block text-sm leading-snug text-muted-foreground">{m.maker}</span>
              <span className="mt-2 block text-sm leading-snug text-muted-foreground">
                {m.facts.map((f) => (
                  <span key={f} className="block">
                    {f}
                  </span>
                ))}
              </span>
            </span>
          </a>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <span>Run with</span>
        {TOOLS.map((t) => (
          <a key={t.name} href={t.href} className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
            <Mark logo={t.logo} size={20} />
            {t.name}
          </a>
        ))}
        <span className="basis-full text-xs">
          Logos belong to their owners and are here only to name the models and tools. Neither Google nor TII
          was involved in this test.
        </span>
      </figcaption>
    </figure>
  );
}
