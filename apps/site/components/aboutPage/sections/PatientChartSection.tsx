"use client";

import { InteractiveFeatureScroller } from "./InteractiveFeatureScroller";
import { features } from "./patient-chart-features";

export function PatientChartSection({ className = "" }: { className?: string }) {
  return (
    <InteractiveFeatureScroller
      heading="Complete patient care, one tap away"
      features={features}
      className={className}
    />
  );
}
