// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/web/components/anesthesia-drugs/MissionDrugsView.tsx
//
// A mission's Drugs page, part 1 (docs/features/anesthesia/drugs-on-a-mission, phase DR1): what
// the mission's anesthesia records say was used, and what was asked for. Read-only, for admins.
//
// The page shows what GET /api/anesthesia/mission-drugs sent and works nothing out: no sum, no
// conversion, no comparison and no order by a number are made here. A sum arrives as text and is
// drawn as it came. Nothing is coloured by a number, and no line says what is needed. It names
// no patient, no case and no person, because the answer holds none.
//
// Under "Asked for" a link opens the admin's medication orders on this mission's orders (phase
// DR6). The page is drawn for admins only, and the orders are theirs to read: the link is an
// address and hands over nothing.
"use client";

import React from "react";
import { plural, t } from "@firstline/shared/i18n";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { BetaBadge, BetaNoteLine } from "@/components/patient-chart/anesthesia/BetaBadge";
import { buttonVariants } from "@/components/ui/button";
import { Heading, Text } from "@/components/ui/text";
import type { MissionDrugsResponse } from "@/lib/anesthesia/missionDrugsShape";
import { medOrdersOfMissionPath } from "@/lib/anesthesia/ordersOfMissionShape";
import { cn } from "@/lib/utils";

export type MissionDrugsState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "loaded"; drugs: MissionDrugsResponse };

const row = "grid grid-cols-1 gap-x-4 border-b border-border py-1.5 last:border-b-0 sm:grid-cols-[1fr_10rem_7rem]";

function Part({
  id,
  title,
  description,
  emptyText,
  after,
  children,
}: {
  id: string;
  title: string;
  description: string;
  emptyText: string | null;
  /** Drawn under the part's lines, and under its empty sentence. */
  after?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" data-mission-drugs-part={id} aria-label={title}>
      <Heading level={3} role="cardTitle">
        {title}
      </Heading>
      <Text role="caption" tone="muted">
        {description}
      </Text>
      {emptyText !== null ? (
        <Text role="body" tone="muted" data-mission-drugs-empty={id}>
          {emptyText}
        </Text>
      ) : (
        <ul className="flex flex-col rounded-lg border border-border bg-card px-3">{children}</ul>
      )}
      {after}
    </section>
  );
}

/** The page itself, drawn from what the route sent. Nothing is drawn while the anesthesia record is off. */
export function MissionDrugsView({ missionId, missionName, state }: { missionId?: string | null; missionName: string; state: MissionDrugsState }) {
  const on = useModule(ANESTHESIA_RECORD_MODULE);
  if (!on) return null;
  const drugs = state.status === "loaded" ? state.drugs : null;
  return (
    <div className="flex flex-col gap-5" data-mission-drugs>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Heading level={2} role="sectionTitle">
            {t("Drugs")}
          </Heading>
          <BetaBadge />
        </div>
        <Text role="body" tone="muted" className="break-words">
          <bdi>{missionName}</bdi>
        </Text>
        <Text role="body" tone="default" data-mission-drugs-sentence>
          {t("Read from the records and the requests. Nothing here is a count of what is in the store room.")}
        </Text>
        <BetaNoteLine />
      </div>

      {state.status === "loading" && (
        <Text role="body" tone="muted" ariaRole="status">
          {t("Loading this mission's drugs…")}
        </Text>
      )}
      {state.status === "failed" && (
        <Text role="body" tone="default" ariaRole="alert">
          {t("This mission's drugs could not be loaded.")}
        </Text>
      )}

      {drugs && (
        <>
          <Part
            id="used"
            title={t("Used")}
            description={t("Doses on this mission's anesthesia records, added per drug and unit as typed. Struck doses are left out. Nothing is converted, and two units are never added together.")}
            emptyText={drugs.used.length === 0 ? t("No dose on this mission's records.") : null}
          >
            {drugs.used.map((line) => (
              <li key={`${line.drugKey ?? ""}|${line.drug}|${line.unit}`} className={row} data-used-line>
                <Text role="body" tone="default" className="min-w-0 break-words">
                  <bdi>{line.drug}</bdi>
                </Text>
                <Text role="body" tone="default" tabular className="break-words">
                  <bdi>{`${line.sum} ${line.unit}`}</bdi>
                </Text>
                <Text role="body" tone="muted">
                  {plural(line.cases, { one: "# case", other: "# cases" })}
                </Text>
              </li>
            ))}
          </Part>

          <Part
            id="drips"
            title={t("Drip totals")}
            description={t("Each drip's total as filled in on its record, one line per drip. They are not added up and are not part of the doses above.")}
            emptyText={drugs.dripTotals.length === 0 ? t("No drip total on this mission's records.") : null}
          >
            {drugs.dripTotals.map((line, i) => (
              <li key={i} className={row} data-drip-line>
                <Text role="body" tone="default" className="min-w-0 break-words">
                  <bdi>{line.drug}</bdi>
                </Text>
                <Text role="body" tone="default" tabular className="break-words">
                  <bdi>{`${line.total} ${line.unit}`}</bdi>
                </Text>
              </li>
            ))}
          </Part>

          <Part
            id="asked"
            title={t("Asked for")}
            description={t("Medicines named in requests for unavailable medicines for this mission's patients, by the name as typed. Two spellings are two lines.")}
            emptyText={drugs.askedFor.length === 0 ? t("No request names a medicine.") : null}
            after={
              missionId ? (
                // A plain link: the admin dashboard reads its address when it loads.
                <div>
                  <a href={medOrdersOfMissionPath(missionId)} className={cn(buttonVariants({ intent: "outline", size: "sm" }))} data-mission-orders-link>
                    {t("Open this mission's requests in Medical Orders")}
                  </a>
                </div>
              ) : null
            }
          >
            {drugs.askedFor.map((line) => (
              <li key={line.name.toLowerCase()} className={row} data-asked-line>
                <Text role="body" tone="default" className="min-w-0 break-words">
                  <bdi>{line.name}</bdi>
                </Text>
                <Text role="body" tone="muted" className="sm:col-start-3">
                  {plural(line.requests, { one: "# request", other: "# requests" })}
                </Text>
              </li>
            ))}
          </Part>
        </>
      )}
    </div>
  );
}

export default MissionDrugsView;
