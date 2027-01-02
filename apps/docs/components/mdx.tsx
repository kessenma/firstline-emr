import defaultMdxComponents from "fumadocs-ui/mdx";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import type { MDXComponents } from "mdx/types";
import { RepoValues, Source } from "@/components/source";
import { Shot, Shots } from "@/components/shot";
import { Beta, BetaNote, InReview } from "@/components/beta";
import { PublishTimeline } from "@/components/publish-timeline";
import { UploadParticles } from "@/components/upload-particles";
import { Illustration } from "@/components/illustration";
import { WhatsNew } from "@/components/whats-new";
import { Tags } from "@/components/tags";
import { OfflineCapabilities } from "@/components/capabilities";
import { VoiceFeatures } from "@/components/voice-features";
import { Highlights } from "@/components/highlights";
import { RepoLink } from "@/components/repo-link";

/**
 * Components available in every MDX page without importing.
 * Defaults include Callout, Card/Cards, code blocks (with copy button) and tables.
 * Source and RepoValues point at code in the repository (see scripts/code-refs.mjs).
 * Beta, InReview and BetaNote mark features that are still being tried in the app (see
 * components/beta.tsx); InReview is the anesthesia record's own badge.
 * Illustration shows a picture from public/illustrations/ with a caption (see illustrations/README.md).
 * WhatsNew lists the releases in CHANGELOG.md, read at build time (see lib/whats-new.ts).
 * Tags marks a section's offline behaviour, feature type and voice use; OfflineCapabilities lists
 * every tagged section and VoiceFeatures the voice-tagged ones (see lib/tags.ts). Highlights is
 * the welcome page's pair of cards to those two pages. RepoLink is the GitHub link with the
 * repository URL.
 */
export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    Step,
    Steps,
    Tab,
    Tabs,
    Source,
    RepoValues,
    Shot,
    Shots,
    Beta,
    InReview,
    BetaNote,
    PublishTimeline,
    UploadParticles,
    Illustration,
    WhatsNew,
    Tags,
    OfflineCapabilities,
    VoiceFeatures,
    Highlights,
    RepoLink,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
