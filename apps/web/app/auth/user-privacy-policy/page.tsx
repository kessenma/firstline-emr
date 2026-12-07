// app/auth/user-privacy-policy/page.tsx
//
// The organization's published privacy policy for staff
// (Legal Documents in the admin dashboard), or the built-in text.

import React from 'react';
import LegalDocumentView from '@/components/legal/LegalDocumentView';
import { getPublishedLegalDocument } from '@/lib/org/legal';

// Force dynamic rendering - prevents static generation at build time
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function PrivacyPolicyPage() {
    const doc = await getPublishedLegalDocument('staff_privacy');
    return <LegalDocumentView document={doc.content} />;
}
