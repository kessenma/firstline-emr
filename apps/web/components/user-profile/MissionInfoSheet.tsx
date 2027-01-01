"use client";

import { accountTypeWord } from "@firstline/shared/patient";
import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { formatDob } from "@firstline/shared/patient-utils";
import { leadLabelOf } from "@firstline/shared/my-cases";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Avatar } from "@/components/ui/avatar";
import { LeadLabel } from "@/components/ui/lead-label";
import { getSettings } from "@/components/my-cases/casesApi";
import { SURGERY_MODULE, useModule } from "@/components/modules/useModule";
import {
  MessageSquare,
  Loader2,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Calendar,
  MapPin,
  Hospital,
  Globe,
  Eye,
  EyeOff,
} from "lucide-react";
import { getMediaUrl } from "@/lib/media";
import { Button, IconButton } from "@/components/ui/button";
import { MediaViewer, type ViewerMedia } from "@/components/ui/MediaViewer";
import {
  ASK_TO_JOIN_MISSION,
  MISSION_FILES_MEMBERS_ONLY,
  missionJoinRequestResult,
} from "@firstline/shared/media";
import type { MissionUrl, MissionHospital } from "@/db/schema/missions";
import { t } from "@firstline/shared/i18n";

interface MissionMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  image: string | null;
  accountType: string;
  doctorSpecialty: string[];
}

interface MissionAttachmentInfo {
  id: string;
  displayName: string;
  fileName: string;
  contentType: string;
  fileSize: number | null;
  filePath: string;
}

interface MissionInfoSheetProps {
  missionId: string;
  missionName: string;
  description?: string | null;
  country: string;
  city?: string | null;
  hospitals?: MissionHospital[] | string[] | null;
  status: string;
  startDate?: string | null;
  endDate?: string | null;
  urls?: MissionUrl[] | null;
  isOpen: boolean;
  onClose: () => void;
}

export function MissionInfoSheet({
  missionId,
  missionName,
  description,
  country,
  city,
  hospitals,
  status,
  startDate,
  endDate,
  urls,
  isOpen,
  onClose,
}: MissionInfoSheetProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const [members, setMembers] = useState<MissionMember[]>([]);
  const [attachments, setAttachments] = useState<MissionAttachmentInfo[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [isLoadingAttachments, setIsLoadingAttachments] = useState(false);
  const [creatingDmFor, setCreatingDmFor] = useState<string | null>(null);
  const [viewingFile, setViewingFile] = useState<string | null>(null);
  // The file open in the shared viewer (PDFs in PdfViewer, from Firstline's own origin).
  const [openFile, setOpenFile] = useState<ViewerMedia | null>(null);
  // The members list answers 403 to someone outside the mission (admins get it too),
  // the same people the media routes refuse mission files to.
  const [isOutsider, setIsOutsider] = useState(false);
  const [fileNotice, setFileNotice] = useState<"members-only" | "failed" | null>(null);
  const [joinState, setJoinState] = useState<
    { status: "idle" } | { status: "sending" } | { status: "done"; sent: boolean; text: string }
  >({ status: "idle" });

  useEffect(() => {
    setFileNotice(null);
    setJoinState({ status: "idle" });
    setIsOutsider(false);
    setOpenFile(null);
  }, [missionId]);

  // Bring the notice into view: hospital photos sit above the attachments list.
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fileNotice) noticeRef.current?.scrollIntoView({ block: "nearest" });
  }, [fileNotice]);

  const fetchMembers = useCallback(async () => {
    setIsLoadingMembers(true);
    try {
      const res = await fetch(`/api/missions/${missionId}/members`);
      setIsOutsider(res.status === 403);
      if (res.ok) {
        const data = await res.json();
        setMembers(data.members || []);
      }
    } catch (err) {
      console.error("Error fetching mission members:", err);
    } finally {
      setIsLoadingMembers(false);
    }
  }, [missionId]);

  const fetchAttachments = useCallback(async () => {
    setIsLoadingAttachments(true);
    try {
      const res = await fetch(`/api/missions/${missionId}/attachments`);
      if (res.ok) {
        const data = await res.json();
        setAttachments(data.attachments || []);
      }
    } catch (err) {
      console.error("Error fetching mission attachments:", err);
    } finally {
      setIsLoadingAttachments(false);
    }
  }, [missionId]);

  useEffect(() => {
    if (isOpen && missionId) {
      fetchMembers();
      fetchAttachments();
    }
  }, [isOpen, missionId, fetchMembers, fetchAttachments]);

  const handleStartDm = async (memberId: string) => {
    if (creatingDmFor) return;
    setCreatingDmFor(memberId);
    try {
      const res = await fetch("/api/internal-messages/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId: memberId }),
      });
      if (res.ok) {
        const data = await res.json();
        onClose();
        router.push(`/messages/${data.thread.id}`);
      }
    } catch (err) {
      console.error("Error creating DM thread:", err);
    } finally {
      setCreatingDmFor(null);
    }
  };

  // The media route answers for the mission's members and admins, and (with
  // the organization's default mission file setting) for everyone while the
  // mission is planned or active, so a refusal here is what shows the
  // members-only notice (canOpenMissionFiles in @firstline/shared/media).
  const handleViewAttachment = async (
    filePath: string,
    file: { fileName?: string; contentType?: string },
  ) => {
    setViewingFile(filePath);
    let opened = false;
    try {
      const signedUrl = await getMediaUrl(filePath);
      if (signedUrl) {
        setOpenFile({ url: signedUrl, fileName: file.fileName, mimeType: file.contentType });
        opened = true;
      }
    } catch (err) {
      console.error("Error getting signed URL:", err);
    } finally {
      setViewingFile(null);
    }
    setFileNotice(opened ? null : isOutsider ? "members-only" : "failed");
  };

  const handleAskToJoin = async () => {
    if (joinState.status === "sending") return;
    setJoinState({ status: "sending" });
    let status = 0;
    let message: string | undefined;
    try {
      const res = await fetch("/api/missions/request-join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ missionIds: [missionId] }),
      });
      status = res.status;
      message = (await res.json().catch(() => ({})))?.message;
    } catch (err) {
      console.error("Error requesting to join mission:", err);
    }
    setJoinState({ status: "done", ...missionJoinRequestResult(status, message) });
  };

  const currentUserId = (session?.user as any)?.id;

  // The mission's markers (an admin sets them in its Cases settings): a lead carries a label
  // after the name. The same read the case lists make; without it the names show as before.
  // Case settings are the surgery module's (org-modules seam): off, the names show plain.
  const surgeryOn = useModule(SURGERY_MODULE);
  const markers = useQuery({
    queryKey: ["case-settings", missionId],
    queryFn: () => getSettings(missionId),
    enabled: isOpen && !!missionId && surgeryOn,
    staleTime: 30_000,
  }).data?.roles;

  const statusColors: Record<string, string> = {
    planned: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
    active: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
    completed: "bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200",
  };

  // Mission dates are calendar dates (stored as UTC midnight): format without a time-zone shift.
  const formatDate = (d: string) =>
    formatDob(d, "en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="overflow-y-auto"
        // The file viewer is portalled outside the sheet: clicks and Escape
        // there belong to the viewer and must not close the sheet.
        onInteractOutside={(e) => {
          if (openFile) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (openFile) e.preventDefault();
        }}
      >
        <SheetHeader className="mb-4">
          <SheetTitle>{missionName}</SheetTitle>
          <SheetDescription>
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColors[status] || statusColors.planned}`}>
              {status}
            </span>
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-6">
          {/* Mission Details */}
          <section>
            <h3 className="text-sm font-semibold text-foreground mb-2">Details</h3>
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="w-4 h-4 shrink-0" />
                <span>{country}{city ? `, ${city}` : ""}</span>
              </div>
              {hospitals && hospitals.length > 0 && (() => {
                // Normalize: support both legacy string[] and MissionHospital[]
                const parsed: MissionHospital[] = hospitals.map((h: any) =>
                  typeof h === "string" ? { name: h } : h
                );
                return parsed.map((hospital, hIdx) => (
                  <div key={hIdx} className="rounded-lg border border-border p-3 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Hospital className="w-4 h-4 shrink-0 text-muted-foreground" />
                      <span className="font-medium text-foreground">{hospital.name}</span>
                      {hospital.visibility === "private" && (
                        <span className="px-1.5 py-0.5 rounded text-caption font-medium bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-200 inline-flex items-center gap-0.5">
                          <EyeOff className="w-2.5 h-2.5" /> Private
                        </span>
                      )}
                    </div>
                    {hospital.description && (
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">{hospital.description}</p>
                    )}
                    {(hospital.url || hospital.website || hospital.mapLink) && (
                      <div className="flex flex-wrap gap-2 mt-1">
                        {hospital.url && (
                          <a href={hospital.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                            <ExternalLink className="w-3 h-3" /> URL
                          </a>
                        )}
                        {hospital.website && (
                          <a href={hospital.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                            <Globe className="w-3 h-3" /> Website
                          </a>
                        )}
                        {hospital.mapLink && (
                          <a href={hospital.mapLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                            <MapPin className="w-3 h-3" /> Map
                          </a>
                        )}
                      </div>
                    )}
                    {hospital.images && hospital.images.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {hospital.images.map((img, imgIdx) => (
                          <button
                            key={imgIdx}
                            type="button"
                            onClick={() => handleViewAttachment(img.filePath, img)}
                            aria-label={img.fileName ? t("View {name}", { name: img.fileName }) : t("View photo")}
                            className="w-14 h-14 rounded border border-border overflow-hidden bg-muted hover:ring-2 hover:ring-primary transition-all relative"
                          >
                            <ImageIcon className="w-5 h-5 text-muted-foreground absolute inset-0 m-auto" />
                            {viewingFile === img.filePath && (
                              <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                                <Loader2 className="w-4 h-4 animate-spin text-white" />
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ));
              })()}
              {(startDate || endDate) && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Calendar className="w-4 h-4 shrink-0" />
                  <span>
                    {startDate ? formatDate(startDate) : "TBD"}
                    {" - "}
                    {endDate ? formatDate(endDate) : "TBD"}
                  </span>
                </div>
              )}
              {description && (
                <p className="text-muted-foreground whitespace-pre-wrap mt-2">
                  {description}
                </p>
              )}
            </div>
          </section>

          {/* Links */}
          {urls && urls.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold text-foreground mb-2">Links</h3>
              <div className="space-y-1">
                {urls.map((u, i) => (
                  <a
                    key={i}
                    href={u.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 p-2 rounded hover:bg-muted/50 transition-colors text-sm text-primary"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span className="truncate">{u.displayName || u.url}</span>
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Attachments */}
          <section>
            <h3 className="text-sm font-semibold text-foreground mb-2">Attachments</h3>
            {fileNotice && (
              <div
                ref={noticeRef}
                role="status"
                data-mission-file-notice={fileNotice}
                className="mb-3 flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm"
              >
                {fileNotice === "failed" ? (
                  <p className="text-muted-foreground">Couldn&apos;t open this file. Try again.</p>
                ) : (
                  <>
                    <p className="text-foreground">{MISSION_FILES_MEMBERS_ONLY}</p>
                    {joinState.status === "done" ? (
                      <p className={joinState.sent ? "text-foreground" : "text-muted-foreground"}>
                        {joinState.text}
                      </p>
                    ) : (
                      <div>
                        <Button intent="primary"
                          type="button"
                          size="sm"
                          onClick={handleAskToJoin}
                          disabled={joinState.status === "sending"}
                        >
                          {joinState.status === "sending" && (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                          {ASK_TO_JOIN_MISSION}
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            {isLoadingAttachments ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              </div>
            ) : attachments.length === 0 ? (
              <p className="text-xs text-muted-foreground">No attachments.</p>
            ) : (
              <div className="flex flex-col gap-1">
                {attachments.map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() =>
                      handleViewAttachment(att.filePath, {
                        fileName: att.displayName || att.fileName,
                        contentType: att.contentType,
                      })
                    }
                    disabled={viewingFile === att.filePath}
                    className="w-full flex items-center gap-2 p-2 rounded hover:bg-muted/50 transition-colors text-left"
                  >
                    {att.contentType.startsWith("image/") ? (
                      <ImageIcon className="w-4 h-4 text-muted-foreground shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{att.displayName}</p>
                      <p className="text-xs text-muted-foreground">
                        {att.fileSize ? `${Math.round(att.fileSize / 1024)}KB` : ""}
                      </p>
                    </div>
                    {viewingFile === att.filePath ? (
                      <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                    ) : (
                      <Eye className="w-4 h-4 text-muted-foreground" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Team Members */}
          <section>
            <h3 className="text-sm font-semibold text-foreground mb-2">
              {t("Team Members")}
              {!isLoadingMembers && !isOutsider && (
                <span className="text-xs font-normal text-muted-foreground ml-1">
                  ({members.length})
                </span>
              )}
            </h3>
            {isLoadingMembers ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
              </div>
            ) : isOutsider ? (
              // The members list is for the mission's members and admins.
              <p className="text-xs text-muted-foreground">Join this mission to see its team.</p>
            ) : members.length === 0 ? (
              <p className="text-xs text-muted-foreground">No members.</p>
            ) : (
              <div className="space-y-2">
                {members.map((member) => {
                  const isCurrentUser = member.id === currentUserId;
                  return (
                    <div
                      key={member.id}
                      className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <Avatar
                        src={member.image || undefined}
                        initials={`${member.firstName?.[0] || ""}${member.lastName?.[0] || ""}`}
                        alt={`${member.firstName} ${member.lastName}`}
                        className="h-10 w-10 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-medium">
                          <span className="min-w-0 truncate">
                            {member.firstName} {member.lastName}
                            {isCurrentUser && (
                              <span className="text-xs text-muted-foreground ml-1">
                                (you)
                              </span>
                            )}
                          </span>
                          <LeadLabel label={leadLabelOf(markers, member.id)} />
                        </p>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">
                            {accountTypeWord(member.accountType)}
                          </span>
                          {member.doctorSpecialty?.length > 0 && (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                              {member.doctorSpecialty.join(", ")}
                            </span>
                          )}
                        </div>
                      </div>
                      {!isCurrentUser && (
                        <IconButton
                          type="button"
                          label={`Message ${member.firstName}`}
                          icon={<MessageSquare />}
                          size="icon-sm"
                          shape="round"
                          loading={creatingDmFor === member.id}
                          onClick={() => handleStartDm(member.id)}
                          disabled={creatingDmFor !== null}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
        <MediaViewer media={openFile} onClose={() => setOpenFile(null)} />
      </SheetContent>
    </Sheet>
  );
}
