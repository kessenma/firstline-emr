// Docs: https://docs.firstline.care/patients/for-pharmacists/
// app/rx-order/pharmacy/[uuid]/page.tsx
// The pharmacist's page of one prescription (link and code, no account). It answers only in the
// `link` pharmacist mode (lib/rx/pharmacyMode.ts, org-modules plan D15), today's only mode.
'use client';;
import { use } from "react";
import { notFound } from "next/navigation";

import PharmacyView from '@/components/rxQrCode/PharmacyView';
import { pharmacyLinkOpen } from "@/lib/rx/pharmacyMode";

export default function PharmacistRxViewPage(props: { params: Promise<{ uuid: string }> }) {
    const params = use(props.params);
    if (!pharmacyLinkOpen()) notFound();
    return <PharmacyView uuid={params.uuid} />;
}
