// apps/web/components/demo/DemoSampleRow.tsx
"use client";

// "Use a sample", next to a photo picker or the voice recorder on a demo
// (docs/features/demo-mode-plan.md, D10 and Q12). It hands the caller one of
// the two made-up files that ship with the app, so a visitor without a camera,
// a microphone or a file at hand still sees the result. The caller keeps the
// file on the device like any other file picked on a demo; nothing is
// uploaded.
//
// Renders nothing on an organization's server, whoever mounts it.

import { useState } from "react";
import { ImageIcon, Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DEMO_MEDIA_LABEL,
  DEMO_SAMPLE_BUTTON,
  DEMO_SAMPLES,
  type DemoMediaKind,
  type DemoSample,
} from "@/lib/demo/tryMedia";
import { loadDemoSample } from "./demoMedia";
import { useDemo } from "./useDemo";

const KIND_WORDS: Record<DemoMediaKind, string> = {
  photo: "photo",
  voice: "voice note",
};

interface DemoSampleRowProps {
  /** One button per kind. With a single kind the button reads "Use a sample". */
  kinds: readonly DemoMediaKind[];
  /** Gets the sample as a File, with what is known about it. */
  onSample: (file: File, sample: DemoSample) => void | Promise<void>;
  disabled?: boolean;
  className?: string;
}

export function DemoSampleRow({ kinds, onSample, disabled, className }: DemoSampleRowProps) {
  const demo = useDemo();
  const [problem, setProblem] = useState<string | null>(null);

  if (!demo) return null;

  const attach = async (kind: DemoMediaKind) => {
    setProblem(null);
    try {
      const file = await loadDemoSample(kind);
      await onSample(file, DEMO_SAMPLES[kind]);
    } catch (error) {
      console.error("Error loading the sample:", error);
      setProblem("The sample could not be loaded. Try again.");
    }
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className ?? ""}`}
      data-demo-samples
    >
      {kinds.map((kind) => (
        <Button
          key={kind}
          type="button"
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={disabled}
          onClick={() => void attach(kind)}
        >
          {kind === "voice" ? (
            <Mic className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
          )}
          {kinds.length === 1 ? DEMO_SAMPLE_BUTTON : `${DEMO_SAMPLE_BUTTON} ${KIND_WORDS[kind]}`}
        </Button>
      ))}
      <p className="text-xs text-muted-foreground">{DEMO_MEDIA_LABEL}</p>
      {problem && (
        <p role="alert" className="w-full text-xs text-red-700 dark:text-red-400">
          {problem}
        </p>
      )}
    </div>
  );
}
