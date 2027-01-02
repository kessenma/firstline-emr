// apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx
"use client";
//
// A mission's Cases settings (docs/features/my-cases: D2, D5, D9, D10, D13, D17, Q14) and Copy
// settings from… (D11). Settings are saved with Save; planners, the anesthesia lead and the
// local staff list change at once. Nothing here is Beta (D15): a mission without settings
// behaves as Pick your own with no planner.

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, X } from "lucide-react";
import {
  CASE_STYLES,
  DEFAULT_CASE_SETTINGS,
  ITINERARIES,
  MY_CASES_LIMITS,
  MISSION_ROLE_LABELS,
  type CaseSettings,
  type CaseSettingsResponse,
  type CopySettingsPreview,
  type MissionRole,
} from "@firstline/shared/my-cases";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioCard } from "@/components/ui/radio-card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/hooks/useToast";
import * as api from "@/components/my-cases/casesApi";
import { ITINERARY_WORDS, STYLE_WORDS } from "@/components/my-cases/caseListView";
import { personName, usePeople } from "@/components/my-cases/CaseDialogs";

const STYLE_HINTS: Record<CaseSettings["style"], string> = {
  pick_own: "Clinicians put themselves on cases. Planners, the head of anesthesia and admins can put anyone on.",
  picks_need_ok: "Clinicians ask; a planner accepts the ask in the draft and publishes.",
  planner_assigns: "Only planners, the head of anesthesia and admins put people on cases.",
};

const ITINERARY_HINTS: Record<CaseSettings["itinerary"], string> = {
  before_arrival: "Intake and screening happen before the trip. The planner builds the whole mission and publishes it; cases show To confirm until a surgeon sees the patient.",
  on_ground: "Patients are screened on arrival. The planner builds tomorrow's list each evening.",
};

const FIELD_WORDS: Record<keyof CaseSettings, string> = {
  style: "Case style",
  itinerary: "How the list is built",
  dayArrangedBy: "Who arranges the day",
  anesthesiaSource: "Anesthesia on this mission",
  timeZone: "Time zone",
  rooms: "Rooms",
  reminderTime: "Reminder time",
  reminderPush: "Reminder push",
  dayStart: "Day starts",
  dayEnd: "Day ends",
  assistantRules: "Scheduling assistant rules",
  peopleMode: "Who goes on suggested cases",
  packing: "How suggestions fill the days",
  fillTargetPercent: "Fill each room-day to",
  useClearingPlan: "Use the plan made at clearing",
  specialtyMinutes: "Minutes per specialty",
};

const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
};

const show = (v: unknown): string => (Array.isArray(v) ? v.join(", ") || "none" : v === null || v === undefined ? "not set" : String(v));

export interface MissionOption {
  id: string;
  name: string;
  startDate?: string | Date | null;
}

export function MissionCasesDialog({
  mission,
  missions,
  onOpenChange,
}: {
  mission: MissionOption | null;
  /** Every mission (the copy list leaves this one out). */
  missions: MissionOption[];
  onOpenChange: (open: boolean) => void;
}) {
  const { setToast } = useToast();
  const qc = useQueryClient();
  const missionId = mission?.id ?? null;
  const q = useQuery({
    queryKey: ["case-settings", missionId ?? "org"],
    queryFn: () => api.getSettings(missionId),
    enabled: !!mission,
    refetchOnMount: true,
    staleTime: 0,
  });
  const people = usePeople(missionId, !!mission);
  const [form, setForm] = useState<CaseSettings>({ ...DEFAULT_CASE_SETTINGS, rooms: [] });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [roomInput, setRoomInput] = useState("");
  const [staffName, setStaffName] = useState("");
  const [staffRole, setStaffRole] = useState("");
  const [roleUser, setRoleUser] = useState<Record<MissionRole, string>>({ planner: "", anesthesia_lead: "", surgical_lead: "" });
  const [copyFrom, setCopyFrom] = useState("");
  const [preview, setPreview] = useState<CopySettingsPreview | null>(null);
  const [includeStaff, setIncludeStaff] = useState(true);

  // Load the stored settings into the form; a mission without a time zone gets the admin's
  // browser zone (D9). Only on opening a mission and after a copy: marking a planner or saving
  // local staff also returns the settings, and must not undo the form's unsaved changes.
  const loadForm = (res: CaseSettingsResponse) => {
    const st = res.settings;
    const zone = res.timeZoneSet ? st.timeZone : browserZone();
    setForm({ ...st, timeZone: zone, rooms: [...st.rooms] });
    setDirty(!res.timeZoneSet);
  };
  const loadedFor = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!mission) {
      loadedFor.current = undefined;
      return;
    }
    if (!q.data || q.isFetching || loadedFor.current === (missionId ?? "org")) return;
    loadedFor.current = missionId ?? "org";
    loadForm(q.data);
  }, [q.data, q.isFetching, mission, missionId]);

  useEffect(() => {
    if (!mission) {
      setPreview(null);
      setCopyFrom("");
    }
  }, [mission]);

  const set = <K extends keyof CaseSettings>(key: K, value: CaseSettings[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  };

  const apply = (res: CaseSettingsResponse) => {
    qc.setQueryData(["case-settings", missionId ?? "org"], res);
    void qc.invalidateQueries({ queryKey: ["case-list"] });
  };

  const save = async () => {
    setSaving(true);
    try {
      apply(await api.putSettings({ missionId, ...form }));
      setDirty(false);
      setToast({ title: "Case settings saved", variant: "success" });
    } catch (e) {
      setToast({ title: "Not saved", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const setRole = async (userId: string, role: MissionRole, on: boolean) => {
    try {
      apply(await api.setMissionRole({ missionId, userId, role, on }));
      setRoleUser((r) => ({ ...r, [role]: "" }));
    } catch (e) {
      setToast({ title: "Not changed", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    }
  };

  const saveStaff = async (input: { id?: string; name: string; role?: string | null; active?: boolean }) => {
    try {
      apply(await api.saveLocalStaff({ missionId, ...input }));
      setStaffName("");
      setStaffRole("");
    } catch (e) {
      setToast({ title: "Not saved", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    }
  };

  const loadPreview = async (fromId: string) => {
    setCopyFrom(fromId);
    setPreview(null);
    if (!fromId || !missionId) return;
    try {
      setPreview(await api.previewCopy(fromId, missionId));
    } catch (e) {
      setToast({ title: "No preview", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    }
  };

  const copy = async () => {
    if (!copyFrom || !missionId) return;
    try {
      const res = await api.copySettings({ fromMissionId: copyFrom, toMissionId: missionId, includeLocalStaff: includeStaff });
      apply(res);
      loadForm(res);
      setPreview(null);
      setCopyFrom("");
      setToast({ title: "Settings copied", description: "Mark this mission's planners and head of anesthesia again.", variant: "success" });
    } catch (e) {
      setToast({ title: "Not copied", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    }
  };

  const data = q.data;
  const roles = data?.roles ?? [];
  const holders = (role: MissionRole) => roles.filter((r) => r.role === role);
  // A surgical lead is picked from the mission's members only (the server refuses anyone else).
  const candidates = (role: MissionRole) =>
    (people.data ?? []).filter(
      (p) => !roles.some((r) => r.role === role && r.userId === p.id) && (role !== "surgical_lead" || (!!missionId && (p.missions ?? []).includes(missionId))),
    );
  const others = useMemo(
    () =>
      missions
        .filter((x) => x.id !== missionId)
        .sort((a, b) => String(b.startDate ?? "").localeCompare(String(a.startDate ?? ""))),
    [missions, missionId],
  );
  const zones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return [browserZone()];
    }
  }, []);

  const roleBlock = (role: MissionRole, title: string, hint: string) => (
    <div className="flex flex-col gap-2">
      <Label>{title}</Label>
      <p className="text-caption text-muted-foreground">{hint}</p>
      <div className="flex flex-wrap gap-2">
        {holders(role).length === 0 && <span className="text-sm text-muted-foreground">Nobody marked.</span>}
        {holders(role).map((r) => (
          <span key={r.id} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-sm">
            {r.userName}
            <IconButton type="button" label={`Remove ${r.userName}`} icon={<X />} size="icon-sm" onClick={() => void setRole(r.userId, role, false)} />
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <div className="w-64">
          <Select value={roleUser[role]} onValueChange={(v) => setRoleUser((s) => ({ ...s, [role]: v }))}>
            <SelectTrigger aria-label={`Add ${title.toLowerCase()}`}>
              <SelectValue placeholder="Pick someone" />
            </SelectTrigger>
            <SelectContent>
              {candidates(role).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {personName(p)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="button" size="sm" intent="outline" disabled={!roleUser[role]} onClick={() => void setRole(roleUser[role], role, true)}>
          Mark
        </Button>
      </div>
    </div>
  );

  return (
    <Dialog open={!!mission} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{`Cases · ${mission?.name ?? ""}`}</DialogTitle>
          <DialogDescription>How this mission&apos;s cases get their people, and who plans. Changes apply to this mission only.</DialogDescription>
        </DialogHeader>
        {q.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {q.isError && <p className="text-sm text-red-700 dark:text-red-400">{q.error.message}</p>}
        {data && (
          <div className="flex flex-col gap-5">
            {others.length > 0 && (
              <section className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <Label className="flex items-center gap-2">
                  <Copy className="h-4 w-4" aria-hidden />
                  Copy settings from…
                </Label>
                <div className="w-72">
                  <Select value={copyFrom} onValueChange={(v) => void loadPreview(v)}>
                    <SelectTrigger aria-label="Copy settings from">
                      <SelectValue placeholder="An earlier mission" />
                    </SelectTrigger>
                    <SelectContent>
                      {others.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {o.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {preview && (
                  <div className="flex flex-col gap-2 text-sm">
                    {preview.changes.length === 0 && <p>The case settings are already the same.</p>}
                    {preview.changes.length > 0 && (
                      <ul className="flex list-disc flex-col gap-0.5 pl-5">
                        {preview.changes.map((c) => (
                          <li key={c.field}>{`${FIELD_WORDS[c.field]}: ${show(c.from)} → ${show(c.to)}`}</li>
                        ))}
                      </ul>
                    )}
                    {preview.portal && <p>The patient portal&apos;s mission settings are copied too.</p>}
                    {preview.localStaff.count > 0 && (
                      <label className="flex items-center gap-2">
                        <Checkbox checked={includeStaff} onCheckedChange={(v) => setIncludeStaff(v === true)} />
                        {`Also copy the local staff list (${preview.localStaff.count}: ${preview.localStaff.names.slice(0, 5).join(", ")}${preview.localStaff.count > 5 ? "…" : ""})`}
                      </label>
                    )}
                    {(preview.lastTime.planners.length > 0 || preview.lastTime.anesthesiaLeads.length > 0 || preview.lastTime.surgicalLeads.length > 0) && (
                      <p className="text-muted-foreground">
                        {`Not copied (people change between missions). Last time: ${[
                          preview.lastTime.planners.length ? `planners ${preview.lastTime.planners.join(", ")}` : "",
                          preview.lastTime.anesthesiaLeads.length ? `${MISSION_ROLE_LABELS.anesthesia_lead.label.toLowerCase()} ${preview.lastTime.anesthesiaLeads.join(", ")}` : "",
                          preview.lastTime.surgicalLeads.length ? `${MISSION_ROLE_LABELS.surgical_lead.label.toLowerCase()} ${preview.lastTime.surgicalLeads.join(", ")}` : "",
                        ]
                          .filter(Boolean)
                          .join("; ")}.`}
                      </p>
                    )}
                    <div>
                      <Button type="button" size="sm" intent="primary" onClick={() => void copy()}>
                        Copy these settings
                      </Button>
                    </div>
                  </div>
                )}
              </section>
            )}

            <section className="flex flex-col gap-2">
              <Label>How the list is built</Label>
              <RadioCard.Root value={form.itinerary} onValueChange={(v: string) => set("itinerary", v as CaseSettings["itinerary"])} className="grid gap-2 sm:grid-cols-2">
                {ITINERARIES.map((v) => (
                  <RadioCard.Item key={v} value={v} className="p-3">
                    <span className="block pr-6 text-sm font-semibold">{ITINERARY_WORDS[v]}</span>
                    <span className="mt-1 block text-caption">{ITINERARY_HINTS[v]}</span>
                  </RadioCard.Item>
                ))}
              </RadioCard.Root>
            </section>

            <section className="flex flex-col gap-2">
              <Label>Case style</Label>
              <RadioCard.Root value={form.style} onValueChange={(v: string) => set("style", v as CaseSettings["style"])} className="grid gap-2 sm:grid-cols-3">
                {CASE_STYLES.map((v) => (
                  <RadioCard.Item key={v} value={v} className="p-3">
                    <span className="block pr-6 text-sm font-semibold">{STYLE_WORDS[v]}</span>
                    <span className="mt-1 block text-caption">{STYLE_HINTS[v]}</span>
                  </RadioCard.Item>
                ))}
              </RadioCard.Root>
              {form.style === "pick_own" && !data.hasPlanner && (
                <div className="flex flex-col gap-1.5">
                  <Label>Who arranges the day (no planner marked)</Label>
                  <Select value={form.dayArrangedBy} onValueChange={(v) => set("dayArrangedBy", v as CaseSettings["dayArrangedBy"])}>
                    <SelectTrigger className="w-72">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="on_case">Whoever is on the case</SelectItem>
                      <SelectItem value="anyone">Anyone on the mission</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-caption text-muted-foreground">Day, room and order change at once, without a draft.</p>
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4">
              {roleBlock("planner", MISSION_ROLE_LABELS.planner.plural, MISSION_ROLE_LABELS.planner.description)}
              {form.anesthesiaSource === "visiting" &&
                roleBlock("anesthesia_lead", MISSION_ROLE_LABELS.anesthesia_lead.label, MISSION_ROLE_LABELS.anesthesia_lead.description)}
              {roleBlock("surgical_lead", MISSION_ROLE_LABELS.surgical_lead.label, MISSION_ROLE_LABELS.surgical_lead.description)}
            </section>

            <section className="flex flex-col gap-2">
              <Label>Anesthesia on this mission</Label>
              <Select value={form.anesthesiaSource} onValueChange={(v) => set("anesthesiaSource", v as CaseSettings["anesthesiaSource"])}>
                <SelectTrigger className="w-72">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="visiting">Visiting providers</SelectItem>
                  <SelectItem value="local_staff">Given by local staff</SelectItem>
                </SelectContent>
              </Select>
              <Label className="mt-2">Local staff</Label>
              <p className="text-caption text-muted-foreground">Names without an account (for example a nurse anesthetist of the host hospital) that planners pick instead of typing.</p>
              <div className="flex flex-col gap-1">
                {data.localStaff.length === 0 && <span className="text-sm text-muted-foreground">None listed.</span>}
                {data.localStaff.map((st) => (
                  <div key={st.id} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1 text-sm">
                    <span className={st.active ? "" : "text-muted-foreground line-through"}>{`${st.name}${st.role ? ` · ${st.role}` : ""}`}</span>
                    <Button type="button" size="sm" intent="ghost" onClick={() => void saveStaff({ id: st.id, name: st.name, role: st.role, active: !st.active })}>
                      {st.active ? "Retire" : "Bring back"}
                    </Button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-48">
                  <Input value={staffName} maxLength={MY_CASES_LIMITS.nameLength} onChange={(e) => setStaffName(e.target.value)} placeholder="Name" aria-label="Local staff name" />
                </div>
                <div className="w-48">
                  <Input value={staffRole} maxLength={64} onChange={(e) => setStaffRole(e.target.value)} placeholder="Role (a label)" aria-label="Local staff role" />
                </div>
                <Button type="button" size="sm" intent="outline" leftIcon={<Plus className="h-4 w-4" />} disabled={!staffName.trim()} onClick={() => void saveStaff({ name: staffName.trim(), role: staffRole.trim() || null })}>
                  Add
                </Button>
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <Label>Rooms</Label>
              <div className="flex flex-wrap gap-2">
                {form.rooms.length === 0 && <span className="text-sm text-muted-foreground">None yet. Rooms can also be typed on a case.</span>}
                {form.rooms.map((r) => (
                  <span key={r} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-sm">
                    {r}
                    <IconButton type="button" label={`Remove ${r}`} icon={<X />} size="icon-sm" onClick={() => set("rooms", form.rooms.filter((x) => x !== r))} />
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <div className="w-48">
                  <Input value={roomInput} maxLength={MY_CASES_LIMITS.roomLength} onChange={(e) => setRoomInput(e.target.value)} placeholder="Room 1" aria-label="Room name" />
                </div>
                <Button
                  type="button"
                  size="sm"
                  intent="outline"
                  disabled={!roomInput.trim() || form.rooms.includes(roomInput.trim()) || form.rooms.length >= MY_CASES_LIMITS.roomsMax}
                  onClick={() => {
                    set("rooms", [...form.rooms, roomInput.trim()]);
                    setRoomInput("");
                  }}
                >
                  Add room
                </Button>
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label>Time zone</Label>
                <Select value={form.timeZone ?? "UTC"} onValueChange={(v) => set("timeZone", v)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {zones.map((z) => (
                      <SelectItem key={z} value={z}>
                        {z.replace(/_/g, " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-caption text-muted-foreground">
                  {data.timeZoneSet ? "Today, tomorrow and the reminder use this zone wherever a phone is." : "Filled from your browser. Save to keep it."}
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="reminder-time">Reminder time</Label>
                <div className="w-32">
                  <Input id="reminder-time" type="time" value={form.reminderTime} onChange={(e) => e.target.value && set("reminderTime", e.target.value)} />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={form.reminderPush} onCheckedChange={(v) => set("reminderPush", v)} />
                  Push to planners when tomorrow has no list
                </label>
                <p className="text-caption text-muted-foreground">The banner on the lists shows either way.</p>
              </div>
            </section>
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" intent="primary" loading={saving} disabled={!data || !dirty} onClick={() => void save()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
