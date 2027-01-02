// apps/web/components/anesthesia-drugs/AddNamesView.tsx
//
// "Add names" on a mission's drugs sheet as it is drawn (docs/features/anesthesia/
// drugs-on-a-mission, D5; phase DR4): three lists of names to tick from. This file holds no
// state and asks the server nothing: MissionDrugSheetPage.tsx loads the lists, keeps the ticks
// and saves.
//
// "Needed" is a tick a person gives. Every box here starts empty and changes only when the
// person changes it: nothing is ticked for them, by a list, a template or a count. No line
// offers a quantity and no field takes a number. The third list shows a name and in how many
// completed missions the records name it; it shows no amount and is in the order of the names.
// The panel is drawn only for a caller the server lets keep the sheet (the parent asks `may`).
"use client";

import React from "react";
import { offerKey, offerState, type DrugNameOffer, type DrugNamesResponse, type DrugSheetRowView } from "@firstline/shared/anesthesia";
import { plural, t } from "@firstline/shared/i18n";
import { Clinical } from "@firstline/shared/i18n/react";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Heading, Text } from "@/components/ui/text";
import type { Ticked } from "./addNames";

export type NamesLoad = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; names: DrugNamesResponse };

export interface AddNamesHandlers {
  retry(): void;
  /** The person ticked or unticked one name. */
  tick(offer: DrugNameOffer, on: boolean): void;
  /** The person picked or unpicked a template they expect to use. */
  pickTemplate(key: string, on: boolean): void;
  save(): void;
  cancel(): void;
}

export interface AddNamesViewProps {
  load: NamesLoad;
  /** The sheet's rows as they stand: a name already needed takes no tick. */
  rows: readonly DrugSheetRowView[];
  ticked: Ticked;
  /** The templates the person picked. None to begin with. */
  templates: ReadonlySet<string>;
  busy: boolean;
  /** What a save said, when it did not store every name. */
  problem: string[] | null;
  on: AddNamesHandlers;
}

const BLOCK = "rounded-lg border border-border bg-card p-4 sm:p-6";
const NAMES = "mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3";

/** One offered name: a box the person ticks, or the words that it is needed already. */
function OfferLine({ offer, list, props, children }: { offer: DrugNameOffer; list: string; props: AddNamesViewProps; children?: React.ReactNode }) {
  const state = offerState(props.rows, offer);
  const key = offerKey(offer);
  const id = `names-${list}-${key.replace(/[^A-Za-z0-9]+/g, "-")}`;
  const words = (
    <>
      <bdi>{offer.name}</bdi>
      {offer.strength ? (
        <>
          {" "}
          <span className="font-normal">
            <Clinical>{offer.strength}</Clinical>
          </span>
        </>
      ) : null}
    </>
  );
  return (
    <li className="flex min-w-0 items-start gap-2" data-offer={key} data-offer-state={state}>
      {state === "needed" ? (
        <div className="min-w-0">
          <Text role="body" tone="muted" as="span" className="block break-words">
            {words}
          </Text>
          <Text role="caption" tone="muted" as="span" className="block">
            {t("Already needed on the sheet")}
          </Text>
          {children}
        </div>
      ) : (
        <>
          <Checkbox id={id} className="mt-0.5" checked={props.ticked.has(key)} disabled={props.busy} onCheckedChange={(checked) => props.on.tick(offer, checked === true)} />
          <div className="min-w-0">
            <Label htmlFor={id} className="block break-words">
              {words}
            </Label>
            {state === "on_sheet" && (
              <Text role="caption" tone="muted" as="span" className="block">
                {t("On the sheet, not ticked as needed")}
              </Text>
            )}
            {children}
          </div>
        </>
      )}
    </li>
  );
}

export function AddNamesView(props: AddNamesViewProps) {
  const { load, ticked, templates, busy, problem, on } = props;
  const recordOn = useModule(ANESTHESIA_RECORD_MODULE);
  if (!recordOn) return null;
  const names = load.phase === "ready" ? load.names : null;
  return (
    <section className={BLOCK} aria-labelledby="add-names-title" data-block="add-names">
      <Heading level={2} role="cardTitle" id="add-names-title">
        {t("Add names")}
      </Heading>
      <Text role="body" tone="default" className="mt-2" data-add-names-sentence>
        {t("Tick the drugs this mission needs. Save puts every ticked name on the sheet as needed. Nothing is ticked for you, and no number is filled in.")}
      </Text>

      {load.phase === "loading" && (
        <Text role="body" tone="muted" className="mt-3" ariaRole="status">
          {t("Loading the names…")}
        </Text>
      )}
      {load.phase === "failed" && (
        <div className="mt-3" data-names-failed>
          <Alert variant="destructive">
            <AlertDescription>{t("The names could not be loaded. Check the connection and try again.")}</AlertDescription>
          </Alert>
          <Button intent="outline" className="mt-3" onClick={on.retry}>
            {t("Try again")}
          </Button>
        </div>
      )}

      {names && (
        <div className="mt-4 flex flex-col gap-6">
          <div data-names-list="list">
            <Heading level={3} role="bodyStrong">
              {t("The organization's drug list")}
            </Heading>
            {names.list.length === 0 ? (
              <Text role="body" tone="muted" className="mt-2">
                {t("The drug list is empty.")}
              </Text>
            ) : (
              <ul className={NAMES}>
                {names.list.map((offer) => (
                  <OfferLine key={offerKey(offer)} offer={offer} list="list" props={props} />
                ))}
              </ul>
            )}
          </div>

          <div data-names-list="templates">
            <Heading level={3} role="bodyStrong">
              {t("Drug buttons of templates")}
            </Heading>
            <Text role="caption" tone="muted" className="mt-1">
              {t("Pick the templates you expect to use on this mission. A template names drugs and never a dose.")}
            </Text>
            {names.templates.length === 0 ? (
              <Text role="body" tone="muted" className="mt-2">
                {t("No template is in use.")}
              </Text>
            ) : (
              <ul className="mt-2 flex flex-col gap-3">
                {names.templates.map((template) => {
                  const id = `names-template-${template.key}`;
                  const picked = templates.has(template.key);
                  return (
                    <li key={template.key} data-template={template.key} data-template-picked={picked ? "yes" : "no"}>
                      <div className="flex items-start gap-2">
                        <Checkbox id={id} className="mt-0.5" checked={picked} disabled={busy} onCheckedChange={(checked) => on.pickTemplate(template.key, checked === true)} />
                        <Label htmlFor={id} className="break-words">
                          <bdi>{template.name}</bdi>
                        </Label>
                      </div>
                      {picked &&
                        (template.drugs.length === 0 ? (
                          <Text role="caption" tone="muted" className="mt-1 ps-6">
                            {t("This template has no drug button from the drug list.")}
                          </Text>
                        ) : (
                          <ul className={`${NAMES} ps-6`}>
                            {template.drugs.map((offer) => (
                              <OfferLine key={offerKey(offer)} offer={offer} list={`template-${template.key}`} props={props} />
                            ))}
                          </ul>
                        ))}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div data-names-list="earlier">
            <Heading level={3} role="bodyStrong">
              {t("Used on earlier missions")}
            </Heading>
            <Text role="caption" tone="muted" className="mt-1">
              {t("Drugs the anesthesia records of completed missions name, and in how many of those missions. No amounts.")}
            </Text>
            {names.earlier.names.length === 0 ? (
              <Text role="body" tone="muted" className="mt-2" data-earlier-empty>
                {t("No record of a completed mission names a drug yet.")}
              </Text>
            ) : (
              <ul className={NAMES}>
                {names.earlier.names.map((offer) => (
                  <OfferLine key={`${offer.drugKey ?? ""}|${offerKey(offer)}`} offer={offer} list="earlier" props={props}>
                    <Text role="caption" tone="muted" as="span" className="block" data-earlier-missions>
                      {plural(offer.missions, { one: "named in # completed mission", other: "named in # completed missions" })}
                    </Text>
                  </OfferLine>
                ))}
              </ul>
            )}
            {names.earlier.capped && (
              <Text role="caption" tone="muted" className="mt-2" data-earlier-capped>
                {t("Only the newest {count} completed missions were read.", { count: names.earlier.missions })}
              </Text>
            )}
          </div>
        </div>
      )}

      {problem && (
        <div className="mt-4">
          <Alert variant="destructive" data-names-problem>
            <AlertDescription>
              {problem.map((line, i) => (
                <span key={i} className="block break-words">
                  {line}
                </span>
              ))}
            </AlertDescription>
          </Alert>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" intent="primary" size="sm" loading={busy} disabled={busy || !names || ticked.size === 0} onClick={on.save} data-names-save>
          {t("Save the ticked names")}
        </Button>
        <Button type="button" size="sm" intent="outline" onClick={on.cancel} disabled={busy} data-names-cancel>
          {t("Cancel")}
        </Button>
      </div>
    </section>
  );
}

export default AddNamesView;
