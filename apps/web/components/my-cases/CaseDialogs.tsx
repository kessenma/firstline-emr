// apps/web/components/my-cases/CaseDialogs.tsx
"use client";
//
// The small forms a list opens: plan a case, change a case, cancel it, put someone on it, start
// it. Each one hands its answer to the caller; the caller decides live or draft
// (useCaseActions).

import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ASSIGNMENT_ROLES,
  MY_CASES_LIMITS,
  type AssignmentRole,
  type CaseListItem,
  type DraftCaseFields,
  type LocalStaffRow,
} from "@firstline/shared/my-cases";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ROLE_WORDS } from "./caseListView";
import type { NewCaseInput, PersonChoice } from "./useCaseActions";
import { t } from "@firstline/shared/i18n";

// ─── People ─────────────────────────────────────────────────────────────────────────────────

export interface DirectoryPerson {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  accountType: string | null;
  doctorSpecialty?: string[] | null;
  missions?: string[] | null;
  /** The account's photo, when it has one (faces, Q31). */
  image?: string | null;
}

export const personName = (p: Pick<DirectoryPerson, "firstName" | "lastName" | "email">) =>
  `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() || p.email;

/**
 * Staff a planner can put on cases or an admin can mark: every approved account (the contract
 * lets any of them be a planner or be on a case), the mission's own members first. Many
 * installs never fill mission membership, so narrowing to members would often list nobody.
 */
export function usePeople(missionId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["case-people", missionId ?? "org"],
    queryFn: async (): Promise<DirectoryPerson[]> => {
      const qs = new URLSearchParams({ limit: "100" });
      const res = await fetch(`/api/users/directory?${qs.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("Couldn't load the staff list.");
      const data = (await res.json()) as { users?: DirectoryPerson[] };
      const all = data.users ?? [];
      if (!missionId) return all;
      const onMission = (p: DirectoryPerson) => (p.missions ?? []).includes(missionId);
      return [...all.filter(onMission), ...all.filter((p) => !onMission(p))];
    },
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
    </div>
  );
}

const intOrNull = (s: string): number | null => {
  const n = Number(s);
  return s.trim() && Number.isInteger(n) && n > 0 ? n : null;
};

function RoomField({ id, value, onChange, rooms }: { id: string; value: string; onChange: (v: string) => void; rooms: readonly string[] }) {
  return (
    <>
      <Input id={id} list={`${id}-rooms`} value={value} maxLength={MY_CASES_LIMITS.roomLength} onChange={(e) => onChange(e.target.value)} placeholder="Room 1" />
      <datalist id={`${id}-rooms`}>
        {rooms.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
    </>
  );
}

// ─── Plan a case ────────────────────────────────────────────────────────────────────────────

export function PlanCaseDialog({
  open,
  onOpenChange,
  patient,
  defaultDay,
  defaultRoom,
  rooms,
  offerMyRole,
  note,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: { id: string; label: string } | null;
  defaultDay: string;
  defaultRoom?: string | null;
  rooms: readonly string[];
  /** A clinician planning live is put on the case; ask in which role. */
  offerMyRole: boolean;
  /** A line above the form (a patient from outside the mission). */
  note?: string | null;
  onSubmit: (input: NewCaseInput) => Promise<boolean>;
}) {
  const [operation, setOperation] = useState("");
  const [day, setDay] = useState(defaultDay);
  const [room, setRoom] = useState(defaultRoom ?? "");
  const [position, setPosition] = useState("");
  const [minutes, setMinutes] = useState("");
  const [standby, setStandby] = useState(false);
  const [myRole, setMyRole] = useState<AssignmentRole | "none">("surgeon");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOperation("");
    setDay(defaultDay);
    setRoom(defaultRoom ?? "");
    setPosition("");
    setMinutes("");
    setStandby(false);
    setMyRole("surgeon");
  }, [open, defaultDay, defaultRoom]);

  const submit = async () => {
    if (!patient || !operation.trim() || !day) return;
    setBusy(true);
    const ok = await onSubmit({
      patientId: patient.id,
      operation: operation.trim(),
      plannedOn: day,
      room: room.trim() || null,
      listPosition: intOrNull(position),
      plannedMinutes: intOrNull(minutes),
      standby,
      myRole: offerMyRole && myRole !== "none" ? myRole : null,
    });
    setBusy(false);
    if (ok) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Plan a case</DialogTitle>
          <DialogDescription>{patient ? `For ${patient.label}` : "Pick a patient first."}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {note && <p className="rounded-md border border-amber-600/40 bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">{note}</p>}
          <Field label="Operation" htmlFor="plan-operation">
            <Input id="plan-operation" value={operation} maxLength={MY_CASES_LIMITS.operationLength} onChange={(e) => setOperation(e.target.value)} placeholder="Knee arthroscopy" autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day" htmlFor="plan-day">
              <Input id="plan-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
            <Field label="Room" htmlFor="plan-room">
              <RoomField id="plan-room" value={room} onChange={setRoom} rooms={rooms} />
            </Field>
            <Field label="Place in the day" htmlFor="plan-position">
              <Input id="plan-position" type="number" min={1} value={position} onChange={(e) => setPosition(e.target.value)} placeholder="Last" />
            </Field>
            <Field label="Planned minutes" htmlFor="plan-minutes">
              <Input id="plan-minutes" type="number" min={1} max={MY_CASES_LIMITS.plannedMinutesMax} value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="60" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={standby} onCheckedChange={(v) => setStandby(v === true)} />
            {t("Standby (done if time allows, listed at the end)")}
          </label>
          {offerMyRole && (
            <Field label="Your role on it">
              <Select value={myRole} onValueChange={(v) => setMyRole(v as AssignmentRole | "none")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSIGNMENT_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_WORDS[r]}
                    </SelectItem>
                  ))}
                  <SelectItem value="none">Not me</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" intent="primary" loading={busy} disabled={!patient || !operation.trim() || !day} onClick={submit}>
            Plan the case
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Change a case ──────────────────────────────────────────────────────────────────────────

export function EditCaseDialog({
  c,
  onOpenChange,
  rooms,
  onSubmit,
}: {
  c: CaseListItem | null;
  onOpenChange: (open: boolean) => void;
  rooms: readonly string[];
  onSubmit: (fields: DraftCaseFields) => void;
}) {
  const [operation, setOperation] = useState("");
  const [day, setDay] = useState("");
  const [room, setRoom] = useState("");
  const [position, setPosition] = useState("");
  const [minutes, setMinutes] = useState("");
  const [standby, setStandby] = useState(false);

  useEffect(() => {
    if (!c) return;
    setOperation(c.operation);
    setDay(c.plannedOn ?? "");
    setRoom(c.room ?? "");
    setPosition(c.listPosition != null ? String(c.listPosition) : "");
    setMinutes(c.plannedMinutes != null ? String(c.plannedMinutes) : "");
    setStandby(c.standby);
  }, [c]);

  const submit = () => {
    if (!c) return;
    const f: DraftCaseFields = {};
    if (operation.trim() && operation.trim() !== c.operation) f.operation = operation.trim();
    if (day && day !== c.plannedOn) f.plannedOn = day;
    const r = room.trim() || null;
    if (r !== (c.room ?? null)) f.room = r;
    const p = intOrNull(position);
    if (p !== c.listPosition) f.listPosition = p;
    const m = intOrNull(minutes);
    if (m !== c.plannedMinutes) f.plannedMinutes = m;
    if (standby !== c.standby) f.standby = standby;
    if (Object.keys(f).length) onSubmit(f);
    onOpenChange(false);
  };

  return (
    <Dialog open={!!c} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Change the case</DialogTitle>
          <DialogDescription>{c ? `${c.patient.initials} · ${c.operation}` : ""}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field label="Operation" htmlFor="edit-operation">
            <Input id="edit-operation" value={operation} maxLength={MY_CASES_LIMITS.operationLength} onChange={(e) => setOperation(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day" htmlFor="edit-day" hint="A later day postpones the case.">
              <Input id="edit-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
            <Field label="Room" htmlFor="edit-room">
              <RoomField id="edit-room" value={room} onChange={setRoom} rooms={rooms} />
            </Field>
            <Field label="Place in the day" htmlFor="edit-position">
              <Input id="edit-position" type="number" min={1} value={position} onChange={(e) => setPosition(e.target.value)} />
            </Field>
            <Field label="Planned minutes" htmlFor="edit-minutes">
              <Input id="edit-minutes" type="number" min={1} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={standby} onCheckedChange={(v) => setStandby(v === true)} />
            {t("Standby")}
          </label>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" intent="primary" onClick={submit}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Cancel ─────────────────────────────────────────────────────────────────────────────────

const REASONS = ["Did not come", "Not fit for surgery today", "Out of time", "Patient declined"];

export function CancelCaseDialog({
  c,
  onOpenChange,
  onSubmit,
}: {
  c: CaseListItem | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (reason: string, moveUp: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [moveUp, setMoveUp] = useState(true);
  useEffect(() => {
    if (c) {
      setReason("");
      setMoveUp(true);
    }
  }, [c]);
  return (
    <Dialog open={!!c} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel the case</DialogTitle>
          <DialogDescription>{c ? `${c.patient.initials} · ${c.operation}. It stays on the list, struck through.` : ""}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <Button key={r} type="button" size="sm" intent={reason === r ? "primary" : "outline"} onClick={() => setReason(r)}>
                {r}
              </Button>
            ))}
          </div>
          <Field label="Reason" htmlFor="cancel-reason">
            <Textarea id="cancel-reason" value={reason} maxLength={MY_CASES_LIMITS.reasonLength} onChange={(e) => setReason(e.target.value)} rows={2} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={moveUp} onCheckedChange={(v) => setMoveUp(v === true)} />
            {t("Move the room's later cases up")}
          </label>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Keep the case
          </Button>
          <Button
            type="button"
            intent="destructive"
            disabled={!reason.trim()}
            onClick={() => {
              onSubmit(reason.trim(), moveUp);
              onOpenChange(false);
            }}
          >
            Cancel the case
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Put someone on ─────────────────────────────────────────────────────────────────────────

type Source = "staff" | "local" | "typed";

export function AddPersonDialog({
  c,
  onOpenChange,
  people,
  localStaff,
  roles,
  onSubmit,
}: {
  c: CaseListItem | null;
  onOpenChange: (open: boolean) => void;
  people: readonly DirectoryPerson[];
  localStaff: readonly LocalStaffRow[];
  /** The roles this person may plan (the anesthesia lead: anesthesia only). */
  roles: readonly AssignmentRole[];
  onSubmit: (who: PersonChoice, role: AssignmentRole) => void;
}) {
  const [role, setRole] = useState<AssignmentRole>(roles[0] ?? "surgeon");
  const [source, setSource] = useState<Source>("staff");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string>("");
  const [typed, setTyped] = useState("");

  useEffect(() => {
    if (!c) return;
    setRole(roles[0] ?? "surgeon");
    setSource("staff");
    setQuery("");
    setPicked("");
    setTyped("");
  }, [c, roles]);

  const onCase = new Set(c?.assignments.filter((a) => !a.removedAt && a.userId).map((a) => a.userId));
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people
      .filter((p) => !onCase.has(p.id))
      .filter((p) => !q || personName(p).toLowerCase().includes(q) || (p.doctorSpecialty ?? []).some((s) => s.toLowerCase().includes(q)))
      .slice(0, 50);
  }, [people, query, onCase]);
  const activeStaff = localStaff.filter((s) => s.active);

  const choice = (): PersonChoice | null => {
    if (source === "staff") {
      const p = people.find((x) => x.id === picked);
      return p ? { userId: p.id, name: personName(p) } : null;
    }
    if (source === "local") {
      const s = activeStaff.find((x) => x.id === picked);
      return s ? { localStaffId: s.id, name: s.name } : null;
    }
    return typed.trim() ? { name: typed.trim() } : null;
  };

  return (
    <Dialog open={!!c} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Put someone on the case</DialogTitle>
          <DialogDescription>{c ? `${c.patient.initials} · ${c.operation}` : ""}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Field label="Role">
            <Select value={role} onValueChange={(v) => setRole(v as AssignmentRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_WORDS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Who">
            {(
              [
                ["staff", "Staff with an account"],
                ["local", "Local staff list"],
                ["typed", "Type a name"],
              ] as Array<[Source, string]>
            ).map(([v, label]) => (
              <Button
                key={v}
                type="button"
                size="sm"
                role="radio"
                aria-checked={source === v}
                intent={source === v ? "primary" : "outline"}
                onClick={() => {
                  setSource(v);
                  setPicked("");
                }}
              >
                {label}
              </Button>
            ))}
          </div>
          {source === "staff" && (
            <div className="flex flex-col gap-2">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or specialty" aria-label="Search staff" />
              <div className="max-h-56 overflow-y-auto rounded-md border border-border">
                {shown.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nobody matches.</p>}
                {shown.map((p) => (
                  <Button
                    key={p.id}
                    type="button"
                    intent="ghost"
                    size="md"
                    aria-pressed={picked === p.id}
                    onClick={() => setPicked(p.id)}
                    className={`w-full justify-between rounded-none text-left font-normal text-foreground ${picked === p.id ? "bg-muted font-medium" : ""}`}
                  >
                    <span className="flex w-full min-w-0 items-center justify-between gap-2">
                      <span className="truncate">{personName(p)}</span>
                      <span className="truncate text-caption text-muted-foreground">{(p.doctorSpecialty ?? []).slice(0, 2).join(", ")}</span>
                    </span>
                  </Button>
                ))}
              </div>
            </div>
          )}
          {source === "local" && (
            <div className="max-h-56 overflow-y-auto rounded-md border border-border">
              {activeStaff.length === 0 && (
                <p className="p-3 text-sm text-muted-foreground">No local staff listed for this mission yet. An admin or planner adds them in the mission&apos;s Cases settings.</p>
              )}
              {activeStaff.map((s) => (
                <Button
                  key={s.id}
                  type="button"
                  intent="ghost"
                  size="md"
                  aria-pressed={picked === s.id}
                  onClick={() => setPicked(s.id)}
                  className={`w-full justify-between rounded-none text-left font-normal text-foreground ${picked === s.id ? "bg-muted font-medium" : ""}`}
                >
                  <span className="flex w-full min-w-0 items-center justify-between gap-2">
                    <span className="truncate">{s.name}</span>
                    <span className="truncate text-caption text-muted-foreground">{s.role ?? ""}</span>
                  </span>
                </Button>
              ))}
            </div>
          )}
          {source === "typed" && (
            <Field label="Name" htmlFor="typed-name" hint="For someone without an account. They get no My cases.">
              <Input id="typed-name" value={typed} maxLength={MY_CASES_LIMITS.nameLength} onChange={(e) => setTyped(e.target.value)} />
            </Field>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            intent="primary"
            disabled={!choice()}
            onClick={() => {
              const who = choice();
              if (who) onSubmit(who, role);
              onOpenChange(false);
            }}
          >
            Put on the case
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Start ──────────────────────────────────────────────────────────────────────────────────

export function StartCaseDialog({ c, onOpenChange, onSubmit }: { c: CaseListItem | null; onOpenChange: (open: boolean) => void; onSubmit: () => void }) {
  return (
    <Dialog open={!!c} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Start the case?</DialogTitle>
          <DialogDescription>
            {c
              ? `${c.patient.initials} · ${c.operation}. The people on it become the record's staff, and the patient moves to Peri-Op / In Surgery.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            Not yet
          </Button>
          <Button
            type="button"
            intent="primary"
            onClick={() => {
              onSubmit();
              onOpenChange(false);
            }}
          >
            Start the case
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
