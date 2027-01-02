// Docs: https://docs.firstline.care/clinicians/doctor/
"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { Textarea } from "@/components/ui/textarea";
import { Eye, Loader2, ShieldQuestion, UserPlus } from "lucide-react";
import { useSession } from "next-auth/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CHART_LOOK_ACTION_LABEL,
  CHART_LOOK_EXPLANATION,
  CHART_LOOK_REASON_MAX,
  checkLookReason,
  careTeamRoleDescription,
  careTeamRolesOffered,
  careTeamRoleWord,
  type CareTeamRole,
} from "@firstline/shared/care-team";
import { isClinician } from "@firstline/shared/user";
import { useOrg } from "@/components/org/OrgProvider";

interface RequestChartAccessModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: string;
  patientName?: string;
  /** Why access was refused — comes from `evaluateChartAccess`. */
  message?: string | null;
  /** Called once the user has joined the care team and may proceed. */
  onGranted: () => void;
}

/**
 * Shown when someone opens a chart they are not cleared for.
 *
 * Patients are never hidden from the dashboard; specialty is enforced here
 * instead. Two ways in: join the care team (the `patient_care_team` row), or
 * look at the chart for 24 hours with a reason (POST
 * /api/patient/{id}/chart-look). Both, and every open, are in the record of
 * chart access that admins review.
 */
export function RequestChartAccessModal({
  open,
  onOpenChange,
  patientId,
  patientName,
  message,
  onGranted,
}: RequestChartAccessModalProps) {
  const { data: session } = useSession();
  const accountType = (session?.user as any)?.accountType as string | undefined;
  // Words and roles follow the modules (org-modules D8).
  const org = useOrg();
  const availableRoles = careTeamRolesOffered(accountType || "", org);

  const [selectedRole, setSelectedRole] = useState<string>("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookReason, setLookReason] = useState("");
  const [looking, setLooking] = useState(false);
  const [lookError, setLookError] = useState<string | null>(null);
  // Only doctors are ever refused a chart, and only they get the look.
  const canLook = isClinician(accountType);
  const queryClient = useQueryClient();

  const handleLook = async () => {
    const reason = checkLookReason(lookReason);
    if (!reason.ok) {
      setLookError(reason.message);
      return;
    }
    setLooking(true);
    setLookError(null);
    try {
      const res = await fetch(`/api/patient/${encodeURIComponent(patientId)}/chart-look`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.reason }),
      });
      const body = await res.json().catch(() => null);
      // 409: the chart opens anyway (joined meanwhile): carry on as granted.
      if (!res.ok && res.status !== 409) {
        throw new Error(body?.error ?? "Could not start the 24-hour look");
      }
      void queryClient.invalidateQueries({ queryKey: ["myChartLooks"] });
      onGranted();
      onOpenChange(false);
    } catch (err) {
      setLookError(err instanceof Error ? err.message : "Could not start the 24-hour look");
    } finally {
      setLooking(false);
    }
  };

  const handleJoin = async () => {
    if (!selectedRole) return;
    setJoining(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/patient/${encodeURIComponent(patientId)}/take-case`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: selectedRole as CareTeamRole }),
        },
      );
      if (!res.ok) throw new Error("Failed to join the care team");
      // Granted first, so a page that leaves when the prompt is dismissed
      // (the chart page) can tell a join from a cancel.
      onGranted();
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to join the care team",
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldQuestion className="h-5 w-5 text-primary" />
            Join this patient&apos;s care team
          </DialogTitle>
          <DialogDescription>
            {message ||
              "This patient is not assigned to your specialty."}
            {patientName ? ` (${patientName})` : ""}
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          Joining records you on the care team so there is a clear trail of who
          accessed this record.
        </p>

        {availableRoles.length === 0 ? (
          <p className="text-sm text-destructive">
            Your account type cannot join care teams. Ask an administrator for
            access.
          </p>
        ) : (
          <RadioCard.Root
            value={selectedRole}
            onValueChange={setSelectedRole}
            className="flex flex-col gap-2"
          >
            {availableRoles.map((role) => (
              <RadioCard.Item key={role} value={role}>
                <div className="text-sm font-medium">{careTeamRoleWord(role, org)}</div>
                <div className="text-xs text-muted-foreground">
                  {careTeamRoleDescription(role, org)}
                </div>
              </RadioCard.Item>
            ))}
          </RadioCard.Root>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {canLook && (
          <div className="border-t border-border pt-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Eye className="h-4 w-4 text-primary" />
              {CHART_LOOK_ACTION_LABEL}
            </div>
            <p className="text-xs text-muted-foreground">{CHART_LOOK_EXPLANATION}</p>
            <Textarea
              aria-label="Why you need to look at this chart"
              placeholder="Reason (required), e.g. covering for the surgeon tonight"
              value={lookReason}
              maxLength={CHART_LOOK_REASON_MAX}
              onChange={(e) => {
                setLookReason(e.target.value);
                setLookError(null);
              }}
              rows={2}
            />
            {lookError && <p className="text-sm text-destructive">{lookError}</p>}
            <Button
              type="button"
              intent="outline"
              onClick={handleLook}
              disabled={looking || !checkLookReason(lookReason).ok}
            >
              {looking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
              Start 24-hour look
            </Button>
          </div>
        )}

        <DialogFooter>
          <Button type="button" intent="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button intent="primary"
            type="button"
            onClick={handleJoin}
            disabled={!selectedRole || joining || availableRoles.length === 0}
          >
            {joining ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            Join &amp; open chart
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
