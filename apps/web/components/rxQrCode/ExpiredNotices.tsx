// apps/web/components/rxQrCode/ExpiredNotices.tsx
//
// What the patient's and the pharmacy's prescription pages show once the valid-till date has
// passed (Q17). The server refuses to let a pharmacy mark such a prescription dispensed
// (lib/rx/pharmacyWrite.ts); these notices say so before anyone tries.

import React from 'react';
import { Clock } from 'lucide-react';
import {
    PRESCRIPTION_EXPIRED_MESSAGE,
    type PatientRxTranslationKey,
} from '@firstline/shared/medications';

const BOX = 'rounded-md border border-destructive/30 bg-destructive/5 p-4 text-center';

/**
 * For the patient, in their language. The title is English everywhere until a translation is
 * confirmed (PATIENT_RX_KEYS_TO_TRANSLATE), so it takes its direction from its own text: an
 * English sentence in an Arabic page keeps its full stop at its end.
 */
export function PatientExpiredNotice({ t }: { t: (key: PatientRxTranslationKey) => string }) {
    return (
        <div role="status" className={BOX}>
            <p dir="auto" className="font-semibold text-red-700 dark:text-red-400">
                {t('expiredTitle')}
            </p>
            <p className="mt-1">{t('cancelledBody')}</p>
        </div>
    );
}

/** For the pharmacist (the pharmacy page is English). */
export function PharmacyExpiredNotice({ validTillText }: { validTillText: string }) {
    return (
        <div role="status" className={BOX}>
            <p className="flex items-center justify-center gap-2 font-semibold text-red-700 dark:text-red-400">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                {`Expired (valid till ${validTillText})`}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{PRESCRIPTION_EXPIRED_MESSAGE}</p>
        </div>
    );
}
