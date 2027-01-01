// apps/web/components/anesthesia-settings/MissionAnesthesiaSettingsPage.tsx
//
// The working half of a mission's Anesthesia settings page: it loads the settings, the team and
// what the organization has set, keeps the form's draft, and saves. What the caller may do is
// the server's answer (`canEdit`); this file only shows it.
//
// A refused save (the marker was taken away, the mission was completed, the person left the
// mission while the page was open) turns the form read-only and keeps what was set, so it can
// be copied. A save that got no answer keeps the form as it is and can be sent again.
//
// The drug list and the case templates show as editors when the server says the caller may
// change them (ListsEditors.tsx; the answer of GET /api/anesthesia/list-changes). The lines
// of "Set for the whole organization" then leave those lists out, since they are no longer
// something to ask an admin for.
"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  SAVE_FAILED,
  SAVE_REFUSED_KEPT,
  addDestination,
  adminHeldLines,
  readSettingsDraft,
  settingsDraftOf,
  type AdminHeldLine,
  type MissionAnesthesiaSettingsResponse,
  type MissionTeamResponse,
  type SettingsDraft,
} from "@firstline/shared/anesthesia";
import { useListsEditor } from "@/components/adminDashboard/sections/beta-features/anesthesia/listsEditor";
import { useOrg } from "@/components/org/OrgProvider";
import { ListsEditors, heldLinesShown, listsToEdit } from "./ListsEditors";
import {
  MissionAnesthesiaSettingsView,
  type Load,
  type SaveState,
  type SettingsForm,
} from "./MissionAnesthesiaSettingsView";
import { isRefusal, loadAdminHeld, loadSettings, loadTeam, saveSettings } from "./settingsApi";

export interface MissionAnesthesiaSettingsPageProps {
  mission: { id: string | null; name: string; completed: boolean };
  isAdmin: boolean;
}

/** "19 Dec 2026, 14:05" in the browser's own language and zone. */
export function formatWhen(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const date = when.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const time = when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `${date}, ${time}`;
}

interface Loaded {
  response: MissionAnesthesiaSettingsResponse;
  draft: SettingsDraft;
  confirmList: boolean;
}

export function MissionAnesthesiaSettingsPage({ mission, isAdmin }: MissionAnesthesiaSettingsPageProps) {
  const organization = useOrg().displayName;
  const [loaded, setLoaded] = useState<Load<Loaded>>({ phase: "loading" });
  const [team, setTeam] = useState<Load<MissionTeamResponse>>({ phase: "loading" });
  const [held, setHeld] = useState<Load<AdminHeldLine[]>>({ phase: "loading" });
  const [save, setSave] = useState<SaveState>({ phase: "idle" });
  const [locked, setLocked] = useState(false);
  const [newPlace, setNewPlace] = useState("");
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The two lists, their saves and their History; `about` is what the server says the caller may change.
  const lists = useListsEditor();
  const editable = listsToEdit(lists.about);
  const heldShown: Load<AdminHeldLine[]> = useMemo(() => {
    if (held.phase !== "ready") return held;
    return { phase: "ready", value: heldLinesShown(held.value, lists.about) };
  }, [held, lists.about]);

  useEffect(() => {
    let live = true;
    setLoaded({ phase: "loading" });
    loadSettings(mission.id)
      .then((response) => {
        if (live) setLoaded({ phase: "ready", value: { response, draft: settingsDraftOf(response.settings), confirmList: false } });
      })
      .catch(() => {
        if (live) setLoaded({ phase: "failed" });
      });
    setTeam({ phase: "loading" });
    loadTeam(mission.id)
      .then((value) => {
        if (live) setTeam({ phase: "ready", value });
      })
      .catch(() => {
        if (live) setTeam({ phase: "failed" });
      });
    setHeld({ phase: "loading" });
    loadAdminHeld()
      .then((facts) => {
        if (live) setHeld({ phase: "ready", value: adminHeldLines(facts) });
      })
      .catch(() => {
        if (live) setHeld({ phase: "failed" });
      });
    return () => {
      live = false;
    };
  }, [mission.id, attempt]);

  const edit = useCallback((change: (form: Loaded) => Loaded) => {
    setLoaded((now) => (now.phase === "ready" ? { phase: "ready", value: change(now.value) } : now));
    setSave((now) => (now.phase === "saving" ? now : { phase: "idle" }));
  }, []);

  const settings: Load<SettingsForm> = useMemo(() => {
    if (loaded.phase !== "ready") return loaded;
    const read = readSettingsDraft(loaded.value.draft, loaded.value.response.settings, loaded.value.confirmList);
    // A draft that cannot be sent yet still enables Save, so the sentence saying why is shown.
    return { phase: "ready", value: { ...loaded.value, canSave: read.ok ? read.changed : true } };
  }, [loaded]);

  const onSave = useCallback(async () => {
    if (loaded.phase !== "ready" || save.phase === "saving") return;
    const { draft, response, confirmList } = loaded.value;
    const read = readSettingsDraft(draft, response.settings, confirmList);
    if (!read.ok) {
      setSave({ phase: "invalid", errors: read.errors });
      return;
    }
    if (!read.changed) return;
    setSave({ phase: "saving" });
    try {
      const saved = await saveSettings(mission.id, read.input);
      setLoaded({ phase: "ready", value: { response: saved, draft: settingsDraftOf(saved.settings), confirmList: false } });
      setSave({ phase: "saved" });
    } catch (error) {
      if (isRefusal(error)) {
        // The right ended while the page was open: keep what was set, and stop offering to save.
        setLocked(true);
        setSave({ phase: "refused", message: `${error.status === 403 ? `${error.message} ` : ""}${SAVE_REFUSED_KEPT}` });
      } else if (error instanceof Error && "status" in error && (error as { status: number }).status === 400) {
        setSave({ phase: "invalid", errors: [error.message] });
      } else {
        setSave({ phase: "failed", message: SAVE_FAILED });
      }
    }
  }, [loaded, mission.id, save.phase]);

  return (
    <MissionAnesthesiaSettingsView
      mission={mission}
      organization={organization}
      isAdmin={isAdmin}
      settings={settings}
      save={save}
      locked={locked}
      team={team}
      held={heldShown}
      listsEditors={editable.length > 0 ? <ListsEditors about={lists.about} model={lists} organization={organization} /> : null}
      newPlace={newPlace}
      placeError={placeError}
      formatWhen={formatWhen}
      on={{
        change: (patch) => edit((form) => ({ ...form, draft: { ...form.draft, ...patch } })),
        togglePlace: (key, on) =>
          edit((form) => ({ ...form, draft: { ...form.draft, destinations: form.draft.destinations.map((d) => (d.key === key ? { ...d, on } : d)) } })),
        removePlace: (key) => edit((form) => ({ ...form, draft: { ...form.draft, destinations: form.draft.destinations.filter((d) => d.key !== key || d.builtIn) } })),
        typePlace: (text) => {
          setNewPlace(text);
          setPlaceError(null);
        },
        addPlace: () => {
          if (loaded.phase !== "ready") return;
          const added = addDestination(loaded.value.draft.destinations, newPlace);
          if (!added.ok) {
            setPlaceError(added.error);
            return;
          }
          edit((form) => ({ ...form, draft: { ...form.draft, destinations: added.list } }));
          setNewPlace("");
          setPlaceError(null);
        },
        confirmList: () => edit((form) => ({ ...form, confirmList: true })),
        save: () => void onSave(),
        retry: () => setAttempt((n) => n + 1),
      }}
    />
  );
}

export default MissionAnesthesiaSettingsPage;
