// apps/web/components/rxQrCode/PatientRxView.tsx
'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { usePatientViewModel } from './PatientRxViewModel';
import { ClinicalValue, patientPrescriptionColumns } from './ClinicalValue';
import { AccessCodeGate, AccessLockedCard } from './AccessCodeGate';
import PatientCancelSection from './PatientCancelSection';
import { PatientExpiredNotice } from './ExpiredNotices';
import {
    hasPharmacyQrCode,
    describePrescriptionCancellation,
    getPatientRxTranslator,
    isPrescriptionExpired,
    isRtlLanguage,
    type PatientRxTranslationKey,
} from '@firstline/shared/medications';
import { formatDob } from "@firstline/shared/patient-utils";
import { DirectionProvider } from "@radix-ui/react-direction";
import { Languages, normalizeLanguage, offeredLanguagesList } from '@firstline/shared/constants/languages';
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Table } from "@/components/ui/Table/Table";
import { Dialog, DialogContent, DialogDescription, DialogTrigger, DialogTitle, DialogHeader } from "@/components/ui/dialog";
import { Expand, ChevronDown } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {cn} from "@/lib/utils";
import { OrgLogo } from "@/components/org/OrgLogo";
import { patientDirection, URDU_LINE_ROOM } from "@/components/telegram-patient/patientDirection";
import { MachineTranslationLine } from "@/components/telegram-patient/MachineTranslationLine";

interface QRCodeDisplayProps {
    uuid: string;
}

/** Each language names itself in its own script, via the shared table. */
const LANGUAGE_LABEL_KEY: Record<Languages, PatientRxTranslationKey> = {
    [Languages.ENGLISH]: 'english',
    [Languages.ARABIC]: 'arabic',
    [Languages.PASHTO]: 'pashto',
    [Languages.FARSI]: 'farsi',
    [Languages.TURKISH]: 'turkish',
    [Languages.URDU]: 'urdu',
    [Languages.SPANISH]: 'spanish',
    [Languages.FRENCH]: 'french',
    [Languages.GERMAN]: 'german',
};

const PatientRxView: React.FC<QRCodeDisplayProps> = ({ uuid }) => {
    const {
        rxOrder,
        gate,
        submitCode,
        submitting,
        error,
        cancelled,
        cancelling,
        cancelError,
        cancelPrescription,
    } = usePatientViewModel(uuid);
    // The message that carried this link appended ?lang=, so the page opens in
    // the language the patient was written to in. normalizeLanguage falls back
    // to English for anything unrecognised, and the picker still overrides.
    const searchParams = useSearchParams();
    const [language, setLanguage] = useState<Languages>(() =>
        normalizeLanguage(searchParams?.get('lang')),
    );
    const [isAccordionOpen, setIsAccordionOpen] = useState(false);

    const t = getPatientRxTranslator(language);
    const dir = isRtlLanguage(language) ? 'rtl' : 'ltr';
    // The page's language tag: the document's is the staff language's (or none at all).
    const { lang } = patientDirection(language);

    // A dispensed prescription has no QR *by design* — the patient PATCH route
    // nulls pharmacyQrCode/pharmacyQrUrl once `submitted` is set, so the code
    // cannot be presented twice. Saying "not available" there reads as a fault.
    const missingQrKey: PatientRxTranslationKey = rxOrder?.submitted
        ? 'qrCodeDispensed'
        : 'qrCodeNotAvailable';

    // Past its valid-till date a pharmacy may not dispense it (the server refuses too), so the
    // page says so where the QR code would be, and offers no cancelling.
    const expired = isPrescriptionExpired(rxOrder, new Date());

    // Nullable on the wire, and an order can legitimately carry none.
    const prescriptions = rxOrder?.prescriptions ?? [];

    // In digits, so it is shown as one left-to-right run like the other dates below.
    const patientDob = rxOrder
        ? formatDob(rxOrder.patientDob, undefined, { year: 'numeric', month: 'numeric', day: 'numeric' })
        : '';

    if (gate.status === 'checking') {
        return (
            <Card className="w-full max-w-4xl mx-auto" dir={dir} lang={lang}>
                <CardHeader>
                    <CardTitle>{t('loading')}</CardTitle>
                </CardHeader>
            </Card>
        );
    }

    if (gate.status === 'locked') {
        return <AccessLockedCard t={t} dir={dir} lang={lang} />;
    }

    // Nothing about the prescription is rendered — or fetched — until the code
    // is entered. Shipping it behind a hidden element would defeat the gate.
    if (gate.status === 'needs-code' || !rxOrder) {
        return (
            <AccessCodeGate
                t={t}
                dir={dir}
                lang={lang}
                error={gate.status === 'needs-code' ? gate.error : null}
                submitting={submitting}
                networkError={error}
                onSubmit={submitCode}
            />
        );
    }

    return (
        // The menu, the accordion and the dialog follow this page's direction: the patient's
        // language, not the language of whoever is signed in on this browser.
        <DirectionProvider dir={dir}>
        <Card
            dir={dir}
            lang={lang}
            className={cn(
                "w-full max-w-4xl mx-auto relative z-10",
                URDU_LINE_ROOM,
                isAccordionOpen ? "mb-72" : "mb-8 mt-16"
            )}
            backgroundOpacity={0}
            borderSize={1}
            shadowSize="md"
        >
            <CardHeader className="flex flex-row items-center justify-between">
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="default">
                            {t('selectLanguage')} <ChevronDown className="ms-2 h-4 w-4" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                        {offeredLanguagesList().map((option) => (
                            <DropdownMenuItem
                                key={option}
                                onClick={() => setLanguage(option)}
                            >
                                {LANGUAGE_LABEL_KEY[option] ? t(LANGUAGE_LABEL_KEY[option]) : option}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
                <div className="flex items-center space-x-4">
                    <OrgLogo size={80} />
                    <CardTitle>{t('prescriptionDetails')}</CardTitle>
                </div>
            </CardHeader>
            <CardContent className="space-y-6">
                {/* A machine wrote this language's texts (D7): one line says so. */}
                <MachineTranslationLine language={language} />
                {cancelled || describePrescriptionCancellation(rxOrder ?? {}) ? (
                    // Replaces the prescription outright: a cancelled script
                    // must not be presented at a pharmacy, so showing the QR
                    // and the medication list would be actively misleading.
                    <div className="rounded-md border border-destructive/30 bg-destructive/5 p-4 text-center">
                        <p className="font-semibold text-destructive">
                            {t('cancelledTitle')}
                        </p>
                        <p className="mt-1">{t('cancelledBody')}</p>
                    </div>
                ) : rxOrder.rxStatus === 'completed' ? (
                    <div className="text-center bg-accent/10 text-primary p-4 rounded-md border border-primary/20">
                        <p className="font-semibold">{t('rxOrderCompleted')}</p>
                        <p>{t('contactDoctorRefill')}</p>
                    </div>
                ) : (
                    <>
                        {expired ? (
                            <PatientExpiredNotice t={t} />
                        ) : (
                        <div className="flex justify-center">
                            <div className="relative inline-block">
                                <Dialog>
                                    <DialogTrigger asChild>
                                        <Button
                                            variant="outline"
                                            className="absolute -top-4 -right-4 bg-background text-primary hover:bg-primary hover:text-primary-foreground shadow-md rounded-full p-1 z-10"
                                        >
                                            <Expand className="h-4 w-4"/>
                                            <span className="sr-only">{t('expandQrCode')}</span>
                                        </Button>
                                    </DialogTrigger>
                                    {/* Drawn outside the card: it carries the page's direction itself. */}
                                    <DialogContent className="sm:max-w-md" dir={dir} lang={lang}>
                                        <DialogHeader>
                                            <DialogTitle>{t('qrCode')}</DialogTitle>
                                            <DialogDescription>{t('scanQrCode')}</DialogDescription>
                                        </DialogHeader>
                                        <div className="flex items-center justify-center p-6">
                                            {hasPharmacyQrCode(rxOrder) ? (
                                                <Image
                                                    src={rxOrder.pharmacyQrCode as string}
                                                    alt={t('qrCode')}
                                                    width={300}
                                                    height={300}
                                                    className="max-w-full h-auto"
                                                    unoptimized
                                                />
                                            ) : (
                                                <div className="flex items-center justify-center w-[300px] h-[300px] bg-muted text-muted-foreground text-center p-4">
                                                    {t(missingQrKey)}
                                                </div>
                                            )}
                                        </div>
                                    </DialogContent>
                                </Dialog>

                                {hasPharmacyQrCode(rxOrder) ? (
                                    <Image
                                        src={rxOrder.pharmacyQrCode as string}
                                        alt={t('qrCode')}
                                        width={200}
                                        height={200}
                                        className="border rounded-lg shadow-md"
                                        unoptimized
                                    />
                                ) : (
                                    <div className="w-[200px] h-[200px] flex items-center justify-center text-center p-4 bg-muted text-muted-foreground border rounded-lg shadow-md">
                                        {t(missingQrKey)}
                                    </div>
                                )}
                            </div>
                        </div>
                        )}

                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold mb-2">{t('prescriptions')}</h3>
                            {/* The table's width must not widen the card: the page sits in a
                                scroll area that grows with its widest child, and on a phone the
                                card then ran off the screen. The table scrolls inside this box.
                                Its header cells are drawn left-aligned by the shared table; here
                                they line up with the start of their column in both directions. */}
                            <div style={{ contain: 'inline-size' }} className="[&_th]:text-start">
                            <Table
                                data={prescriptions}
                                columns={patientPrescriptionColumns({
                                    medication: t('medication'),
                                    dosage: t('dosage'),
                                    frequency: t('frequency'),
                                    diagnosis: t('diagnosis'),
                                })}
                                backgroundColor="bg-background"
                                textColor="text-foreground"
                                borderColor="border-border"
                                headerBackgroundColor="bg-muted"
                                headerTextColor="text-foreground"
                                hoverBackgroundColor="hover:bg-accent/50"
                                hoverTextColor="hover:text-foreground"
                            />
                            </div>
                        </div>

                        <Accordion
                            type="single"
                            collapsible
                            className="w-full bg-primary text-primary-foreground rounded-2xl px-4"
                            onValueChange={(value) => setIsAccordionOpen(!!value)}
                        >
                            <AccordionItem value="order-details">
                                <AccordionTrigger className="justify-center text-center">
                                    {t('orderDetails')}
                                </AccordionTrigger>
                                <AccordionContent>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div className="space-y-4">
                                            <h4 className="font-semibold text-lg">{t('patientInformation')}</h4>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('name')}</h5>
                                                    <p>{rxOrder.patientName ? <bdi>{rxOrder.patientName}</bdi> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('dateOfBirth')}</h5>
                                                    <p>{patientDob ? <ClinicalValue>{patientDob}</ClinicalValue> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('country')}</h5>
                                                    <p>{rxOrder.patientCountry ? <bdi>{rxOrder.patientCountry}</bdi> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('city')}</h5>
                                                    <p>{rxOrder.patientCity ? <bdi>{rxOrder.patientCity}</bdi> : t('notSpecified')}</p>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="space-y-4">
                                            <h4 className="font-semibold text-lg">{t('doctorInformation')}</h4>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('doctorSpecialty')}</h5>
                                                    <p>{rxOrder.doctorSpecialty ? <bdi>{rxOrder.doctorSpecialty}</bdi> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('prescribingDoctor')}</h5>
                                                    <p>{rxOrder.prescribingDr ? <bdi>{rxOrder.prescribingDr}</bdi> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('prescribedDate')}</h5>
                                                    <p>{rxOrder.prescribedDate ? <ClinicalValue>{new Date(rxOrder.prescribedDate).toLocaleDateString()}</ClinicalValue> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('validTill')}</h5>
                                                    <p>{rxOrder.validTill ? <ClinicalValue>{new Date(rxOrder.validTill).toLocaleDateString()}</ClinicalValue> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('city')}</h5>
                                                    <p>{rxOrder.city ? <bdi>{rxOrder.city}</bdi> : t('notSpecified')}</p>
                                                </div>
                                                <div>
                                                    <h5 className="font-semibold border-b pb-1">{t('rxStatus')}</h5>
                                                    <p>{rxOrder.rxStatus || t('notSpecified')}</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>

                        {!expired && (
                            <PatientCancelSection
                                t={t}
                                language={language}
                                submitting={cancelling}
                                error={cancelError ? t('cancelFailed') : null}
                                onCancel={cancelPrescription}
                            />
                        )}
                    </>
                )}
            </CardContent>
        </Card>
        </DirectionProvider>
    );
};

export default PatientRxView;
