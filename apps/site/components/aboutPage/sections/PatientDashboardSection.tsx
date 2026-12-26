"use client";

import { InteractiveFeatureScroller } from "./InteractiveFeatureScroller";
import { features } from "./patient-dashboard-features";

export function PatientDashboardSection({ className = "" }: { className?: string }) {
  return (
    <InteractiveFeatureScroller
      heading="Intuitive patient management"
      features={features}
      className={className}
    />
  );
}
