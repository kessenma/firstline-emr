// Docs: https://docs.firstline.care/clinicians/patient-chart/
// apps/web/components/patient-chart/PatientViewModel
import { t } from "@firstline/shared/i18n";
import { useState, useEffect, useRef, ComponentType } from 'react';
import { useReactToPrint } from 'react-to-print';
import { Clinical } from "@firstline/shared/i18n/react";
import { fontVariables } from '@/app/fonts';
import { printWithFonts } from '@/lib/print/printWithFonts';
import { useRouter, useParams } from 'next/navigation';
import { PatientDashboardProvider, usePatientDashboard } from './PatientViewModelContext';
import { User, FileText, LoaderPinwheel, PanelTopOpen, PillBottle, ImageIcon, VideoIcon, FileDown, SendHorizontal, Loader2, Users, ClipboardList, HeartPulse, Syringe, CalendarClock } from 'lucide-react';
import PatientInfoView from './patient-info/PatientInfoView';
import { ClinicalListsProvider } from './clinical-lists/ClinicalListsContext';
import ClinicalListsView from './clinical-lists/ClinicalListsView';
import { fetchAllListItems } from './clinical-lists/listItemsApi';
import { VisitsProvider, useVisits } from './visits/VisitsContext';
import VisitsSectionView from './visits/VisitsSectionView';
import LatestVitalsCard from './visits/LatestVitalsCard';
import { fetchEncounters, fetchObservations } from './visits/visitsApi';
import { DEFAULT_EXPORT_FIELDS, DEFAULT_EXPORT_SECTIONS } from './export/exportOptions';
import { CombinedNotesView } from '@/components/patient-chart/PatientNotes/CombinedNotesView';
import { Skeleton } from '@/components/ui/skeleton';
import MedicationsView from './Medications/MedicationsView';
import ImageGallery from './media-gallery/ImageGallery';
import TelegramMessagesDoctorView from '@/components/patient-chart/telegram-messages/TelegramMessagesDoctorView';
import TelegramLinkCodeCard from '@/components/patient-chart/telegram-messages/TelegramLinkCodeCard';
import { CircleLoader } from 'react-spinners';
import { CareTeamSection } from './care-team/CareTeamSection';
import { CareTeamModal } from './care-team/CareTeamModal';
import { RequestChartAccessModal } from './care-team/RequestChartAccessModal';
import { ChartLookBanner } from './care-team/ChartLookBanner';
import { joinPromptFor } from './care-team/joinPrompt';
import { useSession } from 'next-auth/react';
import { evaluateChartAccess } from '@firstline/shared/care-team';

import { TelegramIcon } from "@/components/icons/TelegramIcon";
import VideoCallView from './videocall/VideoCallView';
import ExportPatientChartView from './export/ExportPatientChartView';
import { useUnitSystem } from '@/hooks/useUnitSystem';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/hooks/useToast';
import ExportChartDialog from './export/ExportChartDialog';
import { exportReadyToPrint, renderedExportOf, type PrintRequest } from './export/printGuard';
import { getAnonymizedName } from '@firstline/shared/patient-utils';
import { buildPatientCardPayload, serializePatientCard, getPrimarySpecialty, type RecipientUser } from '@firstline/shared/patient-share';
import { SendPatientRecipientPicker } from './SendPatientRecipientPicker';
import { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, useModule } from '@/components/modules/useModule';
import AnesthesiaSectionView from './anesthesia/AnesthesiaSectionView';
import PatientCasesSection from './cases/PatientCasesSection';
import { ChartSectionBetaBadge } from './anesthesia/BetaBadge';
import { RecordId } from '@/components/ui/code';

type InternalThreadOption = {
    id?: string;
    _id?: string;
    slug?: string;
    title?: string | null;
    displayTitle?: string | null;
    participants?: string[];
    isGroupChat?: boolean;
};

const PatientDashboardContent: React.FC = () => {
    const router = useRouter();
    const { setToast } = useToast();
    const { data: session } = useSession();
    const {
        patientInfo,
        patientViewModel,
        loadingPatientInfo,
        fetchPatientData,
        isExpanded,
        toggleExpand,
        chartAccessDenied,
        chartLookEndsAt,
    } = usePatientDashboard();
    const { focus: visitFocus } = useVisits();
    // Organization modules (components/modules): the Cases section is the surgery module's, the
    // anesthesia record (a Beta module, which needs surgery) adds its own section.
    const surgeryOn = useModule(SURGERY_MODULE);
    const anesthesiaOn = useModule(ANESTHESIA_RECORD_MODULE);

    const [openSections, setOpenSections] = useState<string[]>(['patient-dashboard', 'clinical-lists']);
    const printRef = useRef<HTMLDivElement>(null);
    const prevStateRef = useRef<{ open: string[]; expanded: boolean } | null>(null);
    // Set once the join prompt's join succeeds: closing the prompt then
    // reloads the chart instead of leaving for the dashboard.
    const joinedRef = useRef(false);
    useEffect(() => {
        // Refused again after a join (the chart reloaded with a 403): Cancel leaves again.
        if (chartAccessDenied) joinedRef.current = false;
    }, [chartAccessDenied]);
    const [isExporting, setIsExporting] = useState(false);
    const [exportData, setExportData] = useState<any | null>(null);
    const { unitSystem: exportUnitSystem } = useUnitSystem();
    const [exportError, setExportError] = useState<string | null>(null);
    const [exportMode, setExportMode] = useState<'full' | 'anon'>('full');
    // A print waits for the export view of its own request (id + mode) to be on screen.
    const [printRequest, setPrintRequest] = useState<PrintRequest | null>(null);
    const printSeqRef = useRef(0);
    const activePrintRef = useRef<PrintRequest | null>(null);
    const prevTitleRef = useRef<string | null>(null);
    const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
    const [isSendDialogOpen, setIsSendDialogOpen] = useState(false);
    const [isCareTeamModalOpen, setIsCareTeamModalOpen] = useState(false);
    const [isPostSendDialogOpen, setIsPostSendDialogOpen] = useState(false);
    const [threadOptions, setThreadOptions] = useState<InternalThreadOption[]>([]);
    const [threadsLoading, setThreadsLoading] = useState(false);
    const [threadsError, setThreadsError] = useState<string | null>(null);
    const [selectedRecipient, setSelectedRecipient] = useState<RecipientUser | null>(null);
    const [attachMessage, setAttachMessage] = useState('');
    const [isSendingToChat, setIsSendingToChat] = useState(false);
    const [sentThreadPathId, setSentThreadPathId] = useState<string | null>(null);
    const [advancedOpen, setAdvancedOpen] = useState(false);
    const [selectedSections, setSelectedSections] = useState<string[]>(DEFAULT_EXPORT_SECTIONS);
    const [selectedFields, setSelectedFields] = useState<string[]>(DEFAULT_EXPORT_FIELDS);

    const toggleSectionSelect = (key: string) => {
        setSelectedSections(prev => prev.includes(key) ? prev.filter(s => s !== key) : [...prev, key]);
    };
    const toggleFieldSelect = (key: string) => {
        setSelectedFields(prev => prev.includes(key) ? prev.filter(f => f !== key) : [...prev, key]);
    };

    useEffect(() => {
        fetchPatientData();
    }, [fetchPatientData]);

    // A call or a note asked to show its visit: open the Visits section.
    useEffect(() => {
        if (!visitFocus) return;
        setOpenSections(prev => prev.includes('visits') ? prev : [...prev, 'visits']);
    }, [visitFocus]);

    const openVisitsSection = () => {
        setOpenSections(prev => prev.includes('visits') ? prev : [...prev, 'visits']);
        requestAnimationFrame(() => document.getElementById('chart-section-visits')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    };

    useEffect(() => {
        if (!isSendDialogOpen) return;
        const fetchInternalThreads = async () => {
            setThreadsLoading(true);
            setThreadsError(null);
            try {
                const res = await fetch('/api/internal-messages', { credentials: 'include' });
                if (!res.ok) {
                    throw new Error('Failed to load internal chats');
                }
                const data = await res.json();
                setThreadOptions(data?.threads || []);
            } catch (err) {
                console.error('Failed loading internal threads:', err);
                setThreadsError(err instanceof Error ? err.message : 'Failed to load internal chats');
            } finally {
                setThreadsLoading(false);
            }
        };

        fetchInternalThreads();
    }, [isSendDialogOpen]);

    const toggleSection = (section: string) => {
        if (openSections.includes(section)) {
            if (section === 'patient-dashboard') {
                toggleExpand();
            } else {
                setOpenSections(prev => prev.filter(s => s !== section));
            }
        } else {
            setOpenSections(prev => [...prev, section]);
        }
    };

    const patientId = patientViewModel?.getPrimaryDetails().patientID?.toString() || '';
    const exportDate = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

    const renderSectionContent = (section: string) => {
        if (section === 'patient-dashboard') {
            if (!patientViewModel || loadingPatientInfo) {
                return null;
            }
            const typedBmi = patientViewModel.patient?.bmi ?? null;
            return isExpanded ? (
                <>
                    <PatientInfoView isExpanded={isExpanded} />
                    <div className="flex flex-col gap-4 px-4 pb-4">
                        <LatestVitalsCard typedBmi={typedBmi} onOpenVisits={openVisitsSection} />
                        <CareTeamSection patientId={patientId} />
                    </div>
                </>
            ) : (
                <div className="p-4">
                    <LatestVitalsCard typedBmi={typedBmi} onOpenVisits={openVisitsSection} />
                </div>
            );
        } else if (section === 'clinical-lists') {
            return <ClinicalListsView />;
        } else if (section === 'visits') {
            return <VisitsSectionView />;
        } else if (section === 'anesthesia') {
            return <AnesthesiaSectionView patientId={patientId} />;
        } else if (section === 'cases') {
            return (
                <PatientCasesSection
                    patientId={patientId}
                    patientMissionId={patientInfo?.missionId ?? null}
                    patientLabel={patientInfo?.patientName?.trim() || t("this patient")}
                />
            );
        } else if (section === 'notes') {
            return <CombinedNotesView patientId={patientViewModel?.getPrimaryDetails().patientID?.toString() || ''} />;
        } else if (section === 'medications') {
            return <MedicationsView patientId={patientViewModel?.getPrimaryDetails().patientID?.toString() || ''} />;
        } else if (section === 'images') {
            return <ImageGallery />;
        } else if (section === 'contact') {
            return (
                <div className="bg-gradient-to-b from-secondary to-background h-full">
                    {patientInfo?.telegramChatId ? (
                        <TelegramMessagesDoctorView languageUsed={patientInfo.language} telegramChatId={patientInfo.telegramChatId} doctorEmail={patientInfo.doctorEmail ?? ''} />
                    ) : (
                        <TelegramLinkCodeCard
                            patientId={patientInfo?.patientID?.toString() || ''}
                            patientName={patientInfo?.patientName?.trim() || 'this patient'}
                            patientLanguage={patientInfo?.language}
                        />
                    )}
                </div>
            );
        } else if (section === 'video') {
            return <VideoCallView />;
        }
    };

    type Section = {
        id: string;
        icon: ComponentType<any>; // Accepts any component type
        label: string;
        color: string;
        textColor: string;
    };

    const sections: Section[] = [
        {
            id: 'patient-dashboard',
            icon: User,
            label: t('Patient Info'),
            color: 'bg-card border border-border',
            textColor: 'text-primary'
        },
        {
            id: 'clinical-lists',
            icon: ClipboardList,
            label: t('History, Allergies & Medicines'),
            color: 'bg-card border border-border',
            textColor: 'text-primary'
        },
        {
            id: 'visits',
            icon: HeartPulse,
            label: t('Visits, Vitals & Labs'),
            color: 'bg-card border border-border',
            textColor: 'text-primary'
        },
        ...(surgeryOn
            ? [
                  {
                      id: 'cases',
                      icon: CalendarClock,
                      label: 'Cases',
                      color: 'bg-card border border-border',
                      textColor: 'text-primary'
                  },
              ]
            : []),
        {
            id: 'notes',
            icon: FileText,
            label: t('Notes'),
            color: 'bg-card border border-border',
            textColor: 'text-primary'
        },
        {
            id: 'medications',
            icon: PillBottle,
            label: t('Medications'),
            color: 'bg-primary',
            textColor: 'text-primary-foreground'
        },
        {
            id: 'images',
            icon: ImageIcon,
            label: t('Media'),
            color: 'bg-card border border-border',
            textColor: 'text-primary'
        },
    ];

    const contactSections: Section[] = [
        {
            id: 'contact',
            icon: TelegramIcon,
            label: t('Messaging'),
            color: 'bg-secondary',
            textColor: 'text-secondary-foreground'
        },
        {
            id: 'video',
            icon: VideoIcon,
            label: t('Video'),
            color: 'bg-accent',
            textColor: 'text-accent-foreground'
        }
    ]

    if (anesthesiaOn) {
        // After the visits, before the notes.
        sections.splice(3, 0, {
            id: 'anesthesia',
            icon: Syringe,
            label: t('Anesthesia'),
            color: 'bg-card border border-border',
            textColor: 'text-primary'
        });
    }

    if (patientInfo?.telegramChatId) {
        sections.push(...contactSections);
    }

    const handleBeforePrint = () => {
        if (isExporting) {
            // Print only the export view rendered for this request and mode.
            const active = activePrintRef.current;
            if (!active || !exportReadyToPrint(active, renderedExportOf(printRef.current))) {
                return Promise.reject(new Error('The export on screen is not the one requested'));
            }
            // For export mode, set a mode-specific document title and skip UI expansion
            prevTitleRef.current = document.title;
            const newTitle = active.mode === 'anon' ? `patient_anon_${exportDate}` : `${patientId || 'patient'}_${exportDate}`;
            document.title = newTitle;
            return Promise.resolve();
        }
        // Save current state
        prevStateRef.current = { open: openSections, expanded: isExpanded };
        // Open all sections and expand patient info before printing
        const allSectionIds = sections.map(s => s.id);
        setOpenSections(allSectionIds);
        if (!isExpanded) {
            toggleExpand();
        }
        // Small delay to allow DOM to update
        return new Promise<void>(resolve => setTimeout(resolve, 300));
    };

    const handleAfterPrint = () => {
        if (isExporting) {
            if (prevTitleRef.current) {
                document.title = prevTitleRef.current;
                prevTitleRef.current = null;
            }
            activePrintRef.current = null;
            setIsExporting(false);
            setExportError(null);
            setExportData(null);
            return;
        }
        const prev = prevStateRef.current;
        if (prev) {
            setOpenSections(prev.open);
            if (prev.expanded !== isExpanded) {
                toggleExpand();
            }
            prevStateRef.current = null;
        }
    };

    const triggerPrint = useReactToPrint({
        contentRef: printRef,
        documentTitle: `${patientId || 'patient'}_${exportDate}`,
        // White paper whatever the screen theme (design-system Phase 10, Q19).
        pageStyle: "@page { size: auto; margin: 12mm; }\n* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }\nbody { background: #fff; }",
        onBeforePrint: handleBeforePrint,
        // Prints once the frame has loaded Inter, so the PDF is never in the fallback face.
        print: (frame) => printWithFonts(frame),
        onAfterPrint: handleAfterPrint,
        onPrintError: () => {
            // Nothing printed: leave the export view so the chart shows again.
            activePrintRef.current = null;
            setIsExporting(false);
            setExportData(null);
            setToast({ title: 'The PDF could not be prepared. Try again.', variant: 'destructive' });
        },
    });

    // Print after the export view for the request has rendered (effects run after commit), and
    // only when what is on screen is that request's mode.
    useEffect(() => {
        if (!printRequest) return;
        if (!exportReadyToPrint(printRequest, renderedExportOf(printRef.current))) return;
        activePrintRef.current = printRequest;
        setPrintRequest(null);
        triggerPrint();
    }, [printRequest, exportData, triggerPrint]);

    const handleExportClick = async () => {
        if (!patientId) return;
        const request: PrintRequest = { id: ++printSeqRef.current, mode: exportMode };
        setIsExporting(true);
        setExportError(null);
        setExportData(null);
        setPrintRequest(null);
        try {
            const res = await fetch(`/api/patient/${patientId}/export?mode=${request.mode}`, { method: 'GET' });
            if (!res.ok) {
                const text = await res.text();
                throw new Error(text || 'Failed to export data');
            }
            const json = await res.json();
            // History, allergies and medicines print from the list rows. If they can't be
            // loaded, stop: a chart printed without its allergy list would mislead.
            const listItems = await fetchAllListItems(patientId);
            // Visits print with their vitals and lab results; like the lists, a failed load
            // stops the export rather than printing a chart without them.
            const [encounters, observations] = await Promise.all([
                fetchEncounters(patientId),
                fetchObservations(patientId),
            ]);
            // A newer export started meanwhile: it prints, this one doesn't.
            if (printSeqRef.current !== request.id) return;
            const payload = {
                ...json,
                listItems,
                visits: { encounters, observations },
                mode: request.mode,
                requestId: request.id,
                included: {
                    sections: selectedSections,
                    fields: selectedFields,
                },
            };
            setExportData(payload);
            setPrintRequest(request);
        } catch (err: any) {
            if (printSeqRef.current !== request.id) return;
            console.error('Export failed:', err);
            setExportError(err?.message || 'Export failed');
            setIsExporting(false);
        }
    };

    const getThreadApiId = (thread: InternalThreadOption) => (
        thread.id || thread._id || ''
    );

    const getThreadPathId = (thread: InternalThreadOption) => (
        thread.slug || thread.id || thread._id || ''
    );

    const getThreadLabel = (thread: InternalThreadOption) => {
        const title = (thread.displayTitle || thread.title || '').trim();
        if (title) return title;
        if (thread.isGroupChat) return 'Group Chat';
        return 'Direct Chat';
    };

    const handleSendPatientToChat = async () => {
        if (!selectedRecipient) {
            setThreadsError('Please choose who to send this patient to.');
            return;
        }
        const patient = patientViewModel?.patient;
        const cardPayload = patient ? buildPatientCardPayload(patient) : null;
        if (!cardPayload) {
            setThreadsError('Patient data is still loading. Please try again.');
            return;
        }

        setIsSendingToChat(true);
        setThreadsError(null);
        try {
            // Resolve the chosen person to a DM thread, creating one if they've
            // never been messaged. getOrCreateDirectThread dedupes server-side.
            const dmRes = await fetch('/api/internal-messages/direct', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ participantId: selectedRecipient.id }),
            });
            if (!dmRes.ok) {
                throw new Error('Could not open a chat with that person');
            }
            const { thread } = await dmRes.json();
            const targetId: string = thread?.id;
            if (!targetId) {
                throw new Error('Could not open a chat with that person');
            }

            const cardData = serializePatientCard(cardPayload);

            const sendCardRes = await fetch(`/api/internal-messages/${encodeURIComponent(targetId)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ text: cardData, type: 'patient-card' }),
            });

            if (!sendCardRes.ok) {
                throw new Error('Failed to send patient card');
            }

            const extraMessage = attachMessage.trim();
            if (extraMessage) {
                const sendTextRes = await fetch(`/api/internal-messages/${encodeURIComponent(targetId)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ text: extraMessage, type: 'text' }),
                });

                if (!sendTextRes.ok) {
                    throw new Error('Patient card sent, but attached message failed to send');
                }
            }

            setToast({
                title: 'Patient sent',
                description: t('Patient card was sent to {name}.', { name: [selectedRecipient.firstName, selectedRecipient.lastName].filter(Boolean).join(' ') || selectedRecipient.email }),
                variant: 'success',
            });
            setSentThreadPathId(thread?.slug || targetId);
            setIsSendDialogOpen(false);
            setIsPostSendDialogOpen(true);
            setSelectedRecipient(null);
            setAttachMessage('');
        } catch (err) {
            console.error('Failed sending patient to chat:', err);
            setThreadsError(err instanceof Error ? err.message : 'Failed to send patient to chat');
            setToast({
                title: 'Send failed',
                description: err instanceof Error ? err.message : 'Failed to send patient to chat',
                variant: 'destructive',
            });
        } finally {
            setIsSendingToChat(false);
        }
    };

    // Gate the chart itself, not just the links into it. This is the one place
    // that also covers a pasted /patient/{id} URL, browser history, and the
    // "View Chart" buttons on shared patient cards — all of which bypass the
    // dashboard's own gate.
    const chartAccess = evaluateChartAccess({
        accountType: (session?.user as any)?.accountType,
        isAdmin: session?.user?.isAdmin,
        userId: (session?.user as any)?.id,
        userEmail: session?.user?.email,
        doctorSpecialties: (session?.user as any)?.doctorSpecialty,
        patient: {
            specialties: patientViewModel?.patient?.specialties,
            careTeam: patientViewModel?.patient?.careTeam as any,
        },
        // The server opened this chart through the person's 24-hour look.
        hasChartLook: !!chartLookEndsAt,
    });
    // The server applies the same rule and answers 403 for a chart this user
    // can't open (no chart data comes back then), so that case shows the
    // prompt too.
    const chartBlocked =
        !loadingPatientInfo &&
        (!!chartAccessDenied || (!!patientViewModel && !chartAccess.allowed));

    if (chartBlocked) {
        const prompt = joinPromptFor({
            refused: chartAccessDenied,
            loadedPatientId: patientId || '',
            loadedPatient: patientViewModel?.patient,
            ruleMessage: chartAccess.message,
        });
        return (
            <div className="container mx-auto px-4 py-8 pt-24">
                <RequestChartAccessModal
                    open={true}
                    onOpenChange={(open) => {
                        if (!open && !joinedRef.current) router.push('/patient-dashboard');
                    }}
                    patientId={prompt.patientId}
                    patientName={prompt.patientName}
                    message={prompt.message}
                    onGranted={() => {
                        joinedRef.current = true;
                        // Reload: the chart's blocks fetched while refused and
                        // would keep their "not found" until reloaded.
                        window.location.reload();
                    }}
                />
            </div>
        );
    }

    return (
        // The font classes travel with the element react-to-print copies: the print frame has
        // none of the page's <html> classes, so without them the PDF fell back to the system face.
        <div ref={printRef} className={`container mx-auto px-4 py-8 overflow-hidden pt-24 ${fontVariables} print-fonts`}>
            {chartLookEndsAt && !isExporting && (
                <ChartLookBanner endsAt={chartLookEndsAt} onJoin={() => setIsCareTeamModalOpen(true)} />
            )}
            {/* Left out while the export view is up: react-to-print copies this element, and
                print:hidden alone didn't keep the buttons out of every browser's PDF.
                Another language's words can be longer than the row (German at 390: the first
                button began left of the screen). There the row may take a second line; the
                English row is as it was. */}
            {!isExporting && (
            <div className="flex justify-end gap-2 mb-4 print:hidden [&:not(:lang(en))]:flex-wrap" data-chart-header-actions>
                <button
                    type="button"
                    onClick={() => setIsCareTeamModalOpen(true)}
                    disabled={!patientId || loadingPatientInfo}
                    className="inline-flex items-center px-4 py-2 rounded-md border border-border bg-background text-foreground hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                    aria-label="View care team"
                >
                    <Users className="w-5 h-5 mr-2" />
                    Care Team
                </button>
                <button
                    type="button"
                    onClick={() => setIsSendDialogOpen(true)}
                    disabled={!patientId || loadingPatientInfo || isExporting}
                    className="inline-flex items-center px-4 py-2 rounded-md border border-border bg-background text-foreground hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                    aria-label="Send patient card to chat"
                >
                    <SendHorizontal className="w-5 h-5 mr-2" />
                    Send to Chat
                </button>
                <button
                    type="button"
                    onClick={() => setIsExportDialogOpen(true)}
                    disabled={!patientId || loadingPatientInfo}
                    className="inline-flex items-center px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                    aria-label="Export patient chart"
                >
                    <FileDown className="w-5 h-5 mr-2" />
                    Export
                </button>
            </div>
            )}

            {/* Care Team Modal */}
            <CareTeamModal
                patientId={patientId}
                patientName={patientViewModel?.patient ? getAnonymizedName(patientViewModel.patient.firstName, patientViewModel.patient.lastName) : undefined}
                isOpen={isCareTeamModalOpen}
                onClose={() => setIsCareTeamModalOpen(false)}
            />

            {/* Send To Chat Dialog */}
            <Dialog open={isSendDialogOpen} onOpenChange={(open) => {
                setIsSendDialogOpen(open);
                if (!open) {
                    setThreadsError(null);
                    setSelectedRecipient(null);
                    setAttachMessage('');
                }
            }}>
                <DialogContent size="md">
                    <DialogHeader>
                        <DialogTitle>Send Patient To Chat</DialogTitle>
                        <DialogDescription>
                            Choose who to send this patient to, and optionally add a follow-up message.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3">
                        <SendPatientRecipientPicker
                            missionId={patientViewModel?.patient?.missionId}
                            specialty={getPrimarySpecialty(patientViewModel?.patient?.specialties)}
                            selectedUserId={selectedRecipient?.id ?? null}
                            onSelect={setSelectedRecipient}
                            disabled={isSendingToChat}
                        />

                        <div className="space-y-2">
                            <div className="text-sm font-medium text-foreground">Attach Message (Optional)</div>
                            <Textarea
                                value={attachMessage}
                                onChange={(e) => setAttachMessage(e.target.value)}
                                placeholder="Add context after the patient card..."
                                className="min-h-[84px]"
                            />
                        </div>

                        {threadsError && (
                            <div className="text-sm text-destructive">{threadsError}</div>
                        )}
                    </div>

                    <DialogFooter>
                        <button
                            type="button"
                            className="px-4 py-2 rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                            onClick={() => setIsSendDialogOpen(false)}
                            disabled={isSendingToChat}
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            className="inline-flex items-center px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                            onClick={handleSendPatientToChat}
                            disabled={isSendingToChat || !selectedRecipient}
                        >
                            {isSendingToChat ? (
                                <>
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                    Sending...
                                </>
                            ) : (
                                'Send'
                            )}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Post-Send Navigation Prompt */}
            <Dialog open={isPostSendDialogOpen} onOpenChange={setIsPostSendDialogOpen}>
                <DialogContent size="sm">
                    <DialogHeader>
                        <DialogTitle>Patient Sent</DialogTitle>
                        <DialogDescription>
                            Do you want to go to that chat now or stay on this patient chart?
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <button
                            type="button"
                            className="px-4 py-2 rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                            onClick={() => setIsPostSendDialogOpen(false)}
                        >
                            Stay on Chart
                        </button>
                        <button
                            type="button"
                            className="px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                            disabled={!sentThreadPathId}
                            onClick={() => {
                                if (!sentThreadPathId) return;
                                setIsPostSendDialogOpen(false);
                                router.push(`/messages/${encodeURIComponent(sentThreadPathId)}`);
                            }}
                        >
                            Go to Chat
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Export dialog: PDF modes or a FHIR file */}
            <ExportChartDialog
                open={isExportDialogOpen}
                onOpenChange={setIsExportDialogOpen}
                patientId={patientId}
                exportMode={exportMode}
                onExportModeChange={setExportMode}
                advancedOpen={advancedOpen}
                onAdvancedOpenChange={setAdvancedOpen}
                selectedSections={selectedSections}
                selectedFields={selectedFields}
                toggleSectionSelect={toggleSectionSelect}
                toggleFieldSelect={toggleFieldSelect}
                onExportPdf={handleExportClick}
            />
            {isExporting ? (
                <div className="bg-background rounded-lg shadow-md overflow-hidden">
                    {exportError ? (
                        <div className="p-4 text-destructive">{exportError}</div>
                    ) : (
                        <ExportPatientChartView data={exportData} exportDateISO={new Date().toISOString()} unitSystem={exportUnitSystem} />
                    )}
                </div>
            ) : (
                <div className="flex flex-col gap-4">
                    {sections.map((section) => (
                        <div key={section.id} id={`chart-section-${section.id}`} className="bg-card rounded-lg shadow-md overflow-hidden border border-border">
                            <div
                                className={`flex justify-between items-center cursor-pointer p-4 ${section.color}`}
                                onClick={() => toggleSection(section.id)}
                            >
                                <div className="flex items-center">
                                    {section.id === 'patient-dashboard' && loadingPatientInfo ? (
                                        <LoaderPinwheel className={`w-6 h-6 mr-2 ${section.textColor} animate-spin`} />
                                    ) : (
                                        <section.icon className={`w-6 h-6 mr-2 ${section.textColor}`} />
                                    )}
                                    <h2 className={`text-2xl font-semibold ${section.textColor}`}>
                                        {section.id === 'patient-dashboard' ? (
                                            !patientViewModel || loadingPatientInfo ? (
                                                <Skeleton className="w-32 h-8" />
                                            ) : (
                                                patientViewModel.getPrimaryDetails()?.patientName || "Patient Info"
                                            )
                                        ) : (
                                            section.label
                                        )}
                                    </h2>
                                    {/* The anesthesia record is marked as beta wherever it shows. */}
                                    <ChartSectionBetaBadge sectionId={section.id} />
                                    {section.id === 'patient-dashboard' && patientViewModel && !loadingPatientInfo && patientViewModel.getPrimaryDetails().recordNumber && (
                                        <RecordId
                                            className="ml-3 rounded-md border border-border bg-muted px-2 py-0.5 text-muted-foreground"
                                            value={patientViewModel.getPrimaryDetails().recordNumber}
                                        />
                                    )}
                                </div>
                                <span
                                    className={`transform transition-transform ${
                                        openSections.includes(section.id) ? 'rotate-180' : ''
                                    } ${section.textColor}`}
                                >
                                    <PanelTopOpen />
                                </span>
                            </div>
                            {openSections.includes(section.id) && (
                                <div className={`overflow-hidden transition-all duration-300 ease-in-out ${isExpanded ? 'border-t border-border' : ''}`}>
                                    <div className={`p-0 bg-transparent`}>
                                        {renderSectionContent(section.id)}
                                    </div>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// The clinical lists and the visits load once per chart and are shared by their sections, the
// notes (problem list, visit picker), the call history and the PDF export.
const ChartClinicalLists: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { id } = useParams() as { id: string };
    return (
        <ClinicalListsProvider patientId={id}>
            <VisitsProvider patientId={id}>{children}</VisitsProvider>
        </ClinicalListsProvider>
    );
};

const PatientViewModel: React.FC = () => (
    <PatientDashboardProvider>
        <ChartClinicalLists>
            <PatientDashboardContent />
        </ChartClinicalLists>
    </PatientDashboardProvider>
);

export default PatientViewModel;
