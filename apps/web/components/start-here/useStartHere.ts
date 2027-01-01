// apps/web/components/start-here/useStartHere.ts
"use client";

// What "Start here" shows the signed-in account on this server (./startHere.ts decides; this
// reads what the page already has: the session, the organization's public profile, and on a
// demo the list of made-up patients the account sees).
//
// The patient list is read only on a demo, only for an account whose steps open a made-up
// patient, and only once the steps are on screen (`wanted`). It is the dashboard's own list
// (GET /api/patient); an organization's server is never asked.

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { useDemo } from "@/components/demo/useDemo";
import { usePatientStatusSet } from "@/hooks/usePatientStatusSet";
import { offeredKinds } from "@/components/demo/demoEntry";
import { needsPatients, shownStartHere, type ShownStartHere, type StartHerePatient, type StartHereViewer } from "./startHere";

/** How many patients of the list are looked through for one to open. */
const LIST_LIMIT = 200;

export function useStartHere(wanted: boolean): ShownStartHere | null {
  const { data: session } = useSession();
  const demo = useDemo();
  const anesthesiaOn = useModule(ANESTHESIA_RECORD_MODULE);
  const statusSet = usePatientStatusSet();
  const [patients, setPatients] = useState<StartHerePatient[] | null>(null);

  const user = session?.user;
  const viewer: StartHereViewer | null = user
    ? {
        accountType: user.accountType,
        specialties: user.doctorSpecialty as readonly string[] | undefined,
        isAdmin: user.isAdmin === true,
        userId: user.id,
        email: user.email,
      }
    : null;
  const server = {
    demoRoles: demo ? offeredKinds(demo.entry).map((kind) => kind.role as string) : null,
    anesthesiaOn,
    statusSet,
    demoGuides: demo?.entry?.guides ?? null,
  };
  const read = wanted && needsPatients(viewer, server);
  // The list is read again for another account or other specialties (the Profile box's switch
  // and a specialty change both keep the page).
  const readFor = read ? `${user?.id}|${(viewer?.specialties ?? []).join(",")}` : null;

  useEffect(() => {
    if (!readFor) return;
    let gone = false;
    setPatients(null);
    fetch(`/api/patient?limit=${LIST_LIMIT}`, { credentials: "same-origin", cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (gone) return;
        // No list: the steps say there is no patient to open, and the Patient Dashboard has them.
        setPatients(Array.isArray(body?.data) ? (body.data as StartHerePatient[]) : []);
      })
      .catch(() => {
        if (!gone) setPatients([]);
      });
    return () => {
      gone = true;
    };
  }, [readFor]);

  return shownStartHere(viewer, server, read ? patients : null);
}
