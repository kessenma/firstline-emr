// apps/web/components/start-here/StartHereView.tsx
"use client";

// "Start here" as it is drawn, wherever it is shown: on the card after entering the demo
// (StartHereCard.tsx) and in Profile (StartHereProfile.tsx). One component for every kind of
// account (docs/features/specialties-and-demo-entry, D19); what it says is in ./startHere.ts.
//
// The app's own style for a link is larger than the text around it, so each link here says
// its size.
//
// The steps are a numbered list. A step's link is an ordinary link, so the keyboard reaches
// it and a screen reader reads its words; a link to the page the reader is on is not drawn.

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { betaBadgeLabelBeside } from "@firstline/shared/beta-features";
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge";
import { START_HERE_INTRO, START_HERE_TEXT as T, type ShownGuide, type ShownStartHere, type ShownStep } from "./startHere";

const linkClass =
  "inline-flex items-center gap-1 rounded-sm text-sm font-medium text-primary underline underline-offset-4 hover:no-underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function Step({ step, currentPath }: { step: ShownStep; currentPath: string | null }) {
  // The page a reader is already on needs no link to it.
  const link = step.link && step.link.href !== currentPath ? step.link : null;
  return (
    <li className="pl-1" data-start-here-step={step.key}>
      <p className="font-medium text-foreground">{step.text}</p>
      {step.where && <p className="mt-0.5 text-muted-foreground">{step.where}</p>}
      {link && (
        <p className="mt-1">
          <Link href={link.href} className={linkClass} data-start-here-link>
            {link.label}
          </Link>
        </p>
      )}
      {step.missing && (
        <p className="mt-1 text-muted-foreground" data-start-here-missing>
          {step.missing}
        </p>
      )}
    </li>
  );
}

function Guide({ guide }: { guide: ShownGuide | null }) {
  if (!guide) return null;
  return (
    <p className="mt-3" data-start-here-guide>
      <a href={guide.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {guide.label}
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
      </a>
      <span className="ml-2 text-xs text-muted-foreground">{T.guideNote}</span>
    </p>
  );
}

export function StartHereView({
  shown,
  currentPath = null,
  headingLevel = 3,
}: {
  shown: ShownStartHere;
  /** The address of the page this is drawn on, so a step does not link to it. */
  currentPath?: string | null;
  /** The level of the headings inside (under the card's or the section's own title). */
  headingLevel?: 3 | 4;
}) {
  const Heading = headingLevel === 3 ? "h3" : "h4";
  return (
    <div className="text-sm text-foreground" data-start-here={shown.kind}>
      <p className="text-muted-foreground">{START_HERE_INTRO}</p>
      <Heading className="mt-4 flex items-center gap-2 text-base font-semibold text-foreground">
        {shown.title}
        {shown.beta && <BetaBadge note={null} label={betaBadgeLabelBeside(shown.beta)} />}
      </Heading>
      {shown.beta && (
        <p className="mt-1 text-muted-foreground" data-start-here-beta>
          {shown.beta}
        </p>
      )}
      <ol className="mt-3 list-decimal space-y-3 pl-5 marker:font-semibold marker:text-foreground">
        {shown.steps.map((step) => (
          <Step key={step.key} step={step} currentPath={currentPath} />
        ))}
      </ol>
      {shown.waiting && (
        <p className="mt-2 text-xs text-muted-foreground" role="status" data-start-here-waiting>
          {T.findingPatients}
        </p>
      )}
      {shown.note && (
        <p className="mt-3 text-muted-foreground" data-start-here-note>
          {shown.note}
        </p>
      )}
      <Guide guide={shown.guide} />
      {shown.admin && (
        <div className="mt-5 border-t border-border pt-4" data-start-here-admin>
          <Heading className="text-base font-semibold text-foreground">{T.withAdminRights}</Heading>
          <ul className="mt-3 list-none space-y-3">
            <Step step={shown.admin.step} currentPath={currentPath} />
          </ul>
          <Guide guide={shown.admin.guide} />
        </div>
      )}
    </div>
  );
}
