// Docs: https://docs.firstline.care/admin/mission-anesthesia-settings/
// apps/web/components/anesthesia-settings/MissionAnesthesiaSettingsView.tsx
//
// A mission's Anesthesia settings page as it is drawn (round 2, plan D3 and D4). This file
// holds no state and asks the server nothing: MissionAnesthesiaSettingsPage.tsx loads, saves
// and hands the result here, so every state of the page can be drawn in a test.
//
//   Settings     the four of D3. Read-only unless the server said the caller may change them
//                (`canEdit` of GET /api/anesthesia/mission-settings). Nothing here is a dose, a
//                rate or a limit, and no sentence proposes one.
//   Team         an accordion: leads first, then people holding Anesthesia, then the rest, each
//                with one line for their level. A level is a label; nobody is asked for it here.
//   Organization what an admin holds, read-only.
//   Drugs        where the mission's drugs sheet will be reached.
//
// The words are in @firstline/shared/anesthesia (settingsPage.ts), shared with the phone's page.
"use client";

import React from "react";
import Link from "next/link";
import { ANESTHESIA_BETA_NOTE } from "@firstline/shared/beta-features";
import {
  ADD_A_PLACE,
  ADD_PLACE_BUTTON,
  ADMIN_HELD_UNKNOWN,
  ADMIN_HOLDS_TITLE,
  DESTINATIONS_DRAFT_NOTE,
  DRUGS_LINK_NOT_YET,
  DRUGS_LINK_TITLE,
  LEVEL_IS_A_LABEL,
  LIST_KEPT_AS_OWN,
  LOAD_FAILED,
  LOCAL_STAFF_TITLE,
  MINUTES_WORD,
  NO_MISSION_TEAM,
  NO_SPECIALTY_ON_ACCOUNT,
  READ_ONLY_COMPLETED,
  READ_ONLY_MEMBER,
  RECOVERY_MINUTES_DRAFT_NOTE,
  RECOVERY_ROUND_MINUTES,
  REMOVE_PLACE_BUTTON,
  SAVE_SETTINGS,
  SAVING_SETTINGS,
  SETTINGS_ARE_DEFAULTS,
  SETTINGS_PAGE_TITLE,
  SETTINGS_SAVED,
  SETTING_WORDS,
  TEAM_EMPTY,
  TEAM_LOAD_FAILED,
  TEAM_TITLE,
  TRY_AGAIN,
  USE_LIST_AS_IT_IS,
  askAnAdmin,
  defaultMarkWords,
  lastChangedLine,
  missionAnesthesiaDefaults,
  leadLabelsOnPage,
  levelLine,
  offerPlaceLabel,
  removePlaceLabel,
  settingsBlockTitle,
  switchStateWord,
  teamCountWords,
  type AdminHeldLine,
  type MissionAnesthesiaSettingsResponse,
  type MissionTeamResponse,
  type SettingsDraft,
} from "@firstline/shared/anesthesia";
import { Face } from "@/components/my-cases/Faces";
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { LeadLabel } from "@/components/ui/lead-label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader, SectionHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Text, textClass } from "@/components/ui/text";

export type Load<T> = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; value: T };

export type SaveState =
  | { phase: "idle" }
  | { phase: "saving" }
  | { phase: "saved" }
  /** What was typed cannot be sent: the sentences say why. */
  | { phase: "invalid"; errors: string[] }
  /** The server refused: the right ended while the page was open. The form keeps what was set. */
  | { phase: "refused"; message: string }
  /** No answer, or a server error. Nothing was lost; the person can try again. */
  | { phase: "failed"; message: string };

export interface SettingsForm {
  response: MissionAnesthesiaSettingsResponse;
  draft: SettingsDraft;
  /** The built-in list of places is to be saved as this mission's own, as it is. */
  confirmList: boolean;
  /** The draft differs from what is in force and can be sent. */
  canSave: boolean;
}

export interface SettingsViewHandlers {
  change(patch: Partial<Pick<SettingsDraft, "dripFigure" | "listLastRound" | "recoveryRoundMinutes">>): void;
  togglePlace(key: string, on: boolean): void;
  removePlace(key: string): void;
  typePlace(text: string): void;
  addPlace(): void;
  confirmList(): void;
  save(): void;
  retry(): void;
}

export interface MissionAnesthesiaSettingsViewProps {
  mission: { id: string | null; name: string; completed: boolean };
  organization: string;
  /** The caller is an admin, as the server's session says: only decides whether a link to the admin dashboard is shown. */
  isAdmin: boolean;
  settings: Load<SettingsForm>;
  save: SaveState;
  /** A save was refused: the form is read-only from then on and keeps what was set. */
  locked: boolean;
  team: Load<MissionTeamResponse>;
  held: Load<AdminHeldLine[]>;
  /**
   * The drug list and the case templates as editors, for a caller the server says may change
   * them (ListsEditors.tsx). Absent or null: the lists stay the read-only lines of `held`.
   */
  listsEditors?: React.ReactNode;
  newPlace: string;
  placeError: string | null;
  /** How a stored time reads on this screen ("19 Dec 2026, 14:05"). */
  formatWhen(iso: string): string;
  on: SettingsViewHandlers;
}

const BLOCK = "rounded-lg border border-border bg-card p-4 sm:p-6";

function DefaultMark({ isDefault, words }: { isDefault: boolean; words: string }) {
  return (
    <Text role="caption" tone="muted" as="span" data-default-mark>
      {defaultMarkWords(isDefault, words)}
    </Text>
  );
}

function SwitchSetting({
  id,
  words,
  checked,
  isDefault,
  disabled,
  onChange,
}: {
  id: "dripFigure" | "listLastRound";
  words: (typeof SETTING_WORDS)[keyof typeof SETTING_WORDS];
  checked: boolean;
  isDefault: boolean;
  disabled: boolean;
  onChange(next: boolean): void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-4" data-setting={id}>
      <div className="min-w-0 space-y-1">
        <Label htmlFor={`setting-${id}`} className={textClass("bodyStrong")}>
          {words.label}
        </Label>
        <Text id={`setting-${id}-help`} tone="muted" className="max-w-prose">
          {words.help}
        </Text>
        <DefaultMark isDefault={isDefault} words={words.defaultWords} />
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-0.5">
        <Text role="label" as="span" aria-hidden>
          {switchStateWord(checked)}
        </Text>
        <Switch id={`setting-${id}`} checked={checked} disabled={disabled} onCheckedChange={onChange} aria-describedby={`setting-${id}-help`} />
      </div>
    </div>
  );
}

function SettingsBlock({ form, save, locked, mission, newPlace, placeError, formatWhen, on }: Pick<MissionAnesthesiaSettingsViewProps, "save" | "locked" | "mission" | "newPlace" | "placeError" | "formatWhen" | "on"> & { form: SettingsForm }) {
  const { response, draft } = form;
  const canEdit = response.canEdit && !locked;
  const saving = save.phase === "saving";
  const disabled = !canEdit || saving;
  const inForce = response.settings;
  const listIsDraft = inForce.destinations.length === 0;
  const changed = lastChangedLine(response.row?.updatedByName, response.row ? formatWhen(response.row.updatedAt) : null);
  const minutes = SETTING_WORDS.recoveryRoundMinutes;
  const places = SETTING_WORDS.destinations;
  // The mark beside a value says whether the value SHOWN is the built-in one.
  const builtIn = missionAnesthesiaDefaults();
  const shownIsDefault = {
    dripFigure: draft.dripFigure === builtIn.dripFigure,
    listLastRound: draft.listLastRound === builtIn.listLastRound,
    recoveryRoundMinutes: draft.recoveryRoundMinutes.trim() === String(builtIn.recoveryRoundMinutes),
  };

  return (
    <section className={BLOCK} aria-labelledby="settings-title" data-block="settings" data-can-edit={canEdit ? "yes" : "no"}>
      <SectionHeader title={<span id="settings-title">{settingsBlockTitle(mission.id)}</span>} role="cardTitle" />
      <div className="mt-2 space-y-2">
        {!response.row && (
          <Text tone="muted" data-defaults-note>
            {SETTINGS_ARE_DEFAULTS}
          </Text>
        )}
        {changed && (
          <Text role="caption" tone="muted" as="p" data-last-changed>
            {changed}
          </Text>
        )}
        {!response.canEdit && (
          <Alert data-read-only>
            <AlertDescription>{mission.completed ? READ_ONLY_COMPLETED : READ_ONLY_MEMBER}</AlertDescription>
          </Alert>
        )}
      </div>

      <div className="mt-2 divide-y divide-border">
        <SwitchSetting
          id="dripFigure"
          words={SETTING_WORDS.dripFigure}
          checked={draft.dripFigure}
          isDefault={shownIsDefault.dripFigure}
          disabled={disabled}
          onChange={(next) => on.change({ dripFigure: next })}
        />
        <SwitchSetting
          id="listLastRound"
          words={SETTING_WORDS.listLastRound}
          checked={draft.listLastRound}
          isDefault={shownIsDefault.listLastRound}
          disabled={disabled}
          onChange={(next) => on.change({ listLastRound: next })}
        />

        <div className="space-y-2 py-4" data-setting="recoveryRoundMinutes">
          <Label htmlFor="setting-minutes" className={textClass("bodyStrong")}>
            {minutes.label}
          </Label>
          <Text id="setting-minutes-help" tone="muted" className="max-w-prose">
            {minutes.help}
          </Text>
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-24">
              <Input
                id="setting-minutes"
                type="number"
                inputMode="numeric"
                min={RECOVERY_ROUND_MINUTES.min}
                max={RECOVERY_ROUND_MINUTES.max}
                step={1}
                value={draft.recoveryRoundMinutes}
                readOnly={!canEdit}
                disabled={saving}
                onChange={(event) => on.change({ recoveryRoundMinutes: event.target.value })}
                aria-describedby="setting-minutes-help"
              />
            </div>
            <Text role="label" as="span">
              {MINUTES_WORD}
            </Text>
            <DefaultMark isDefault={shownIsDefault.recoveryRoundMinutes} words={minutes.defaultWords} />
          </div>
          {shownIsDefault.recoveryRoundMinutes && (
            <Text role="caption" tone="muted" as="p">
              {RECOVERY_MINUTES_DRAFT_NOTE}
            </Text>
          )}
        </div>

        <div className="space-y-3 py-4" data-setting="destinations">
          <div className="space-y-1">
            <Text role="bodyStrong" as="h3" id="setting-places-title">
              {places.label}
            </Text>
            <Text tone="muted" className="max-w-prose">
              {places.help}
            </Text>
            {listIsDraft && (
              <Text role="caption" tone="warning" as="p" data-draft-note>
                {DESTINATIONS_DRAFT_NOTE}
              </Text>
            )}
          </div>
          <ul className="divide-y divide-border rounded-md border border-border" aria-labelledby="setting-places-title">
            {draft.destinations.map((place) => (
              <li key={place.key} className="flex items-center justify-between gap-3 px-3 py-2">
                <Text as="span" tone={place.on ? "default" : "muted"} className="min-w-0 break-words">
                  {place.label}
                </Text>
                {place.builtIn ? (
                  <Switch checked={place.on} disabled={disabled} onCheckedChange={(next) => on.togglePlace(place.key, next)} aria-label={offerPlaceLabel(place.label)} />
                ) : (
                  canEdit && (
                    <Button intent="ghost" size="sm" disabled={saving} onClick={() => on.removePlace(place.key)} aria-label={removePlaceLabel(place.label)}>
                      {REMOVE_PLACE_BUTTON}
                    </Button>
                  )
                )}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <Label htmlFor="setting-new-place" className={textClass("label")}>
                    {ADD_A_PLACE}
                  </Label>
                  <Input
                    id="setting-new-place"
                    value={newPlace}
                    disabled={saving}
                    onChange={(event) => on.typePlace(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        on.addPlace();
                      }
                    }}
                    aria-invalid={placeError ? true : undefined}
                    aria-describedby={placeError ? "setting-new-place-error" : undefined}
                  />
                </div>
                <Button intent="outline" disabled={saving || newPlace.trim() === ""} onClick={on.addPlace}>
                  {ADD_PLACE_BUTTON}
                </Button>
              </div>
              {placeError && (
                <Text id="setting-new-place-error" role="caption" tone="destructive" as="p" ariaRole="alert">
                  {placeError}
                </Text>
              )}
              {listIsDraft && !form.confirmList && (
                <Button intent="outline" size="sm" disabled={saving} onClick={on.confirmList} data-confirm-list>
                  {USE_LIST_AS_IT_IS}
                </Button>
              )}
              {listIsDraft && form.confirmList && (
                <Text role="caption" tone="muted" as="p">
                  {LIST_KEPT_AS_OWN}
                </Text>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-3" data-save-bar>
        {canEdit && (
          <Button intent="primary" loading={saving} disabled={saving || !form.canSave} onClick={on.save} data-save>
            {SAVE_SETTINGS}
          </Button>
        )}
        <div aria-live="polite" className="min-w-0 flex-1" data-save-state={save.phase}>
          {save.phase === "saving" && (
            <Text role="label" tone="muted" as="span">
              {SAVING_SETTINGS}
            </Text>
          )}
          {save.phase === "saved" && (
            <Text role="label" tone="success" as="span">
              {SETTINGS_SAVED}
            </Text>
          )}
        </div>
      </div>
      {save.phase === "invalid" && (
        <Alert variant="destructive" className="mt-3" data-save-invalid>
          <AlertDescription>
            {save.errors.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </AlertDescription>
        </Alert>
      )}
      {(save.phase === "refused" || save.phase === "failed") && (
        <Alert variant="destructive" className="mt-3" data-save-problem={save.phase}>
          <AlertDescription>{save.message}</AlertDescription>
        </Alert>
      )}
    </section>
  );
}

function TeamBlock({ team, mission }: Pick<MissionAnesthesiaSettingsViewProps, "team" | "mission">) {
  if (mission.id === null) {
    return (
      <section className={BLOCK} aria-labelledby="team-title" data-block="team">
        <SectionHeader title={<span id="team-title">{TEAM_TITLE}</span>} role="cardTitle" description={NO_MISSION_TEAM} />
      </section>
    );
  }
  const value = team.phase === "ready" ? team.value : null;
  return (
    <section className={`${BLOCK} !pb-0`} aria-label={TEAM_TITLE} data-block="team">
      <Accordion type="single" collapsible defaultValue="team" className="pb-0">
        <AccordionItem value="team" className="border-b-0">
          <AccordionTrigger className="justify-between gap-3 py-0 pb-4 text-left">
            <span className="min-w-0 space-y-1">
              <span className={`block ${textClass("cardTitle", { tone: "default" })}`}>{TEAM_TITLE}</span>
              {value && (
                <span className={`block ${textClass("caption", { tone: "muted" })}`} data-team-count>
                  {teamCountWords(value.team.length, value.localStaff.length)}
                </span>
              )}
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-2">
            {team.phase === "loading" && (
              <div className="space-y-3" aria-busy="true" aria-label="Loading the team">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            )}
            {team.phase === "failed" && (
              <Text tone="destructive" ariaRole="alert">
                {TEAM_LOAD_FAILED}
              </Text>
            )}
            {value && (
              <>
                <Text role="caption" tone="muted" as="p" className="max-w-prose" data-level-note>
                  {LEVEL_IS_A_LABEL}
                </Text>
                {value.team.length === 0 ? (
                  <Text tone="muted" className="py-3">
                    {TEAM_EMPTY}
                  </Text>
                ) : (
                  <ul className="mt-2 divide-y divide-border">
                    {value.team.map((person) => {
                      const labels = leadLabelsOnPage(person.markers);
                      return (
                        <li key={person.id} className="flex items-start gap-3 py-3" data-team-member={labels.length > 0 ? "lead" : "member"}>
                          <Face person={{ name: person.name, image: person.image }} size="lg" ring={false} />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <Text role="bodyStrong" as="span" className="break-words">
                                {person.name}
                              </Text>
                              {labels.map((label) => (
                                <LeadLabel key={label} label={label} />
                              ))}
                            </div>
                            <Text role="caption" tone="muted" as="p">
                              {person.specialties.length > 0 ? person.specialties.join(", ") : NO_SPECIALTY_ON_ACCOUNT}
                            </Text>
                            <Text role="caption" as="p" data-level>
                              {levelLine(person.level)}
                            </Text>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {value.localStaff.length > 0 && (
                  <div className="mt-2 border-t border-border pt-3" data-local-staff>
                    <Text role="label" tone="muted" as="h3">
                      {LOCAL_STAFF_TITLE}
                    </Text>
                    <ul className="mt-1 divide-y divide-border">
                      {value.localStaff.map((person) => (
                        <li key={`${person.name}|${person.role ?? ""}`} className="py-2">
                          <Text role="bodyStrong" as="span" className="break-words">
                            {person.name}
                          </Text>
                          {person.role && (
                            <Text role="caption" tone="muted" as="p">
                              {person.role}
                            </Text>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  );
}

function HeldBlock({ held, organization, isAdmin }: Pick<MissionAnesthesiaSettingsViewProps, "held" | "organization" | "isAdmin">) {
  return (
    <section className={BLOCK} aria-labelledby="held-title" data-block="held">
      <SectionHeader title={<span id="held-title">{ADMIN_HOLDS_TITLE}</span>} role="cardTitle" description={askAnAdmin(organization)} />
      {held.phase === "loading" && (
        <div className="mt-3 space-y-2" aria-busy="true" aria-label="Loading what the organization has set">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      )}
      {held.phase === "failed" && (
        <Text tone="destructive" className="mt-3" ariaRole="alert">
          {ADMIN_HELD_UNKNOWN}
        </Text>
      )}
      {held.phase === "ready" && (
        <dl className="mt-3 divide-y divide-border">
          {held.value.map((line) => (
            <div key={line.key} className="grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[14rem_minmax(0,1fr)]" data-held={line.key}>
              <dt className={textClass("label", { tone: "muted" })}>{line.label}</dt>
              <dd className={textClass("body")}>{line.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {isAdmin && (
        <div className="mt-3">
          <Button intent="link" asChild className="px-0">
            <Link href="/admin?section=beta-features">Open these in the admin dashboard</Link>
          </Button>
        </div>
      )}
    </section>
  );
}

function DrugsBlock() {
  return (
    <section className={BLOCK} aria-labelledby="drugs-title" data-block="drugs">
      <SectionHeader title={<span id="drugs-title">{DRUGS_LINK_TITLE}</span>} role="cardTitle" description={DRUGS_LINK_NOT_YET} />
    </section>
  );
}

export function MissionAnesthesiaSettingsView(props: MissionAnesthesiaSettingsViewProps) {
  const { mission, settings, on } = props;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-24 pb-24 text-foreground" data-anesthesia-settings-page>
      <div className="space-y-2">
        <PageHeader title={SETTINGS_PAGE_TITLE} description={mission.name} actions={<BetaBadge />} />
        <Text tone="muted" data-beta-note>
          {ANESTHESIA_BETA_NOTE}
        </Text>
        <Button intent="link" asChild className="px-0">
          <Link href={`/theatre-list?mission=${mission.id ?? "org"}`}>Back to the Theatre list</Link>
        </Button>
      </div>

      {/* Narrow: settings, team, organization, drugs. Wide: the team stays beside the settings. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_auto_1fr]">
        <div className="min-w-0 lg:col-start-1">
          {settings.phase === "loading" && (
            <section className={BLOCK} aria-busy="true" aria-label="Loading the settings" data-block="settings" data-loading>
              <div className="space-y-4">
                <Skeleton className="h-6 w-1/3" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            </section>
          )}
          {settings.phase === "failed" && (
            <section className={BLOCK} data-block="settings" data-load-failed>
              <Alert variant="destructive">
                <AlertDescription>{LOAD_FAILED}</AlertDescription>
              </Alert>
              <Button intent="outline" className="mt-3" onClick={on.retry}>
                {TRY_AGAIN}
              </Button>
            </section>
          )}
          {settings.phase === "ready" && <SettingsBlock form={settings.value} {...props} />}
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <TeamBlock {...props} />
        </div>
        <div className="min-w-0 lg:col-start-1">
          <HeldBlock {...props} />
        </div>
        <div className="min-w-0 lg:col-start-1">
          <DrugsBlock />
        </div>
      </div>
      {/* Full width: the drug list is a wide table. */}
      {props.listsEditors ?? null}
    </div>
  );
}

export default MissionAnesthesiaSettingsView;
