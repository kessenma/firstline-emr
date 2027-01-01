"use client";

import { useRouter } from "next/navigation";
import { Globe } from "lucide-react";
import { missionPhrases } from "@firstline/shared/org";
import { Button } from "@/components/ui/button";
import { useOrg } from "@/components/org/OrgProvider";

/** Shown when the patient dashboard has zero patients to display.
 *  Patient visibility isn't mission-scoped today, so an empty dashboard means
 *  no active patients exist yet — point the user at mission enrollment. The
 *  sentences name missions in the organisation's word (a telehealth demo
 *  visitor reads Program; @firstline/shared/org, missionPhrases). */
export function EmptyPatientsState() {
  const router = useRouter();
  const words = missionPhrases(useOrg().missionWord);

  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="rounded-full bg-muted p-4 mb-4">
        <Globe className="h-8 w-8 text-muted-foreground" />
      </div>
      <h2 className="text-lg font-semibold text-foreground mb-2">
        No patients in your dashboard
      </h2>
      <p className="text-sm text-muted-foreground max-w-md mb-6">
        {words.emptyDashboardBody}
      </p>
      <Button intent="primary" onClick={() => router.push("/my-profile")}>
        <Globe className="w-4 h-4" />
        {words.emptyDashboardButtonWeb}
      </Button>
    </div>
  );
}
