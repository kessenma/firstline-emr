// apps/web/components/demo/DemoIntakeForm.tsx
"use client";

// What the patient form adds on a demo (docs/features/demo-telegram-plan.md,
// "The form page on a demo"): a note above the form with "Fill with sample
// data", a line on the "already sent" screen, and a line in the agreement
// window. The form, its fields and its sending are the product's own.
//
// Every piece renders nothing on an organization's server, whoever mounts it.

import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RTL_LANGUAGES, toPatientLanguage } from "@firstline/shared/org";
import { intakeSampleForTap } from "@/lib/demo/intakeSamples";
import { DEMO_INTAKE_TEXTS } from "@/lib/demo/intakeTexts";
import { intakeSampleFormValues, type IntakeSampleFormValues } from "./intakeSampleValues";
import { useDemo } from "./useDemo";

function wordsFor(language: string) {
  const lang = toPatientLanguage(language);
  return {
    lang,
    texts: DEMO_INTAKE_TEXTS[lang],
    dir: RTL_LANGUAGES.includes(lang) ? ("rtl" as const) : ("ltr" as const),
  };
}

interface DemoIntakeNoteProps {
  /** The form's language. */
  language: string;
  /** Gets a made-up person as form values. Each tap hands over the next one. */
  onFill: (values: IntakeSampleFormValues) => void;
}

/** Above the form: the demo's note and the one-tap fill. */
export function DemoIntakeNote({ language, onFill }: DemoIntakeNoteProps) {
  const demo = useDemo();
  const [taps, setTaps] = useState(0);

  if (!demo) return null;
  const { lang, texts, dir } = wordsFor(language);

  const fill = () => {
    onFill(intakeSampleFormValues(intakeSampleForTap(lang, taps), lang));
    setTaps(taps + 1);
  };

  return (
    <div
      dir={dir}
      data-demo-intake="note"
      className="mb-2 flex flex-col gap-3 rounded-lg border border-border bg-muted p-3 text-foreground"
    >
      <p className="flex items-start gap-2 text-sm">
        <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{texts.note}</span>
      </p>
      <Button type="button" variant="outline" className="w-full" onClick={fill}>
        {texts.fill}
      </Button>
    </div>
  );
}

/** On the "already sent" screen: where to look next. */
export function DemoAfterSendingLine({ language }: { language: string }) {
  const demo = useDemo();
  if (!demo) return null;
  const { texts, dir } = wordsFor(language);
  return (
    <p
      dir={dir}
      data-demo-intake="after-sending"
      className="mt-6 flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-foreground"
    >
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{texts.afterSending}</span>
    </p>
  );
}

/** In the agreement window: whose terms these are, and why the boxes are ticked. */
export function DemoAgreementNote({
  language,
  sampleUsed,
}: {
  language: string;
  sampleUsed: boolean;
}) {
  const demo = useDemo();
  if (!demo) return null;
  const { texts, dir } = wordsFor(language);
  return (
    <p
      dir={dir}
      data-demo-intake="agreement"
      className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-foreground"
    >
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{sampleUsed ? `${texts.agreement} ${texts.ticked}` : texts.agreement}</span>
    </p>
  );
}
