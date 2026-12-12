import defaultMdxComponents from "fumadocs-ui/mdx";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import type { MDXComponents } from "mdx/types";
import { RepoValues, Source } from "@/components/source";
import { Shot, Shots } from "@/components/shot";
import { PublishTimeline } from "@/components/publish-timeline";
import { UploadParticles } from "@/components/upload-particles";

/**
 * Components available in every MDX page without importing.
 * Defaults include Callout, Card/Cards, code blocks (with copy button) and tables.
 * Source and RepoValues point at code in the repository (see scripts/code-refs.mjs).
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
    PublishTimeline,
    UploadParticles,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
