// packages/shared/src/legal-content/templates/staff.ts
//
// Boilerplate for the staff documents, English only. Written from the built-in
// documents (privacy-policy.ts, terms-of-service.ts) with the organization's
// details as placeholders and no particular country's law in mind. A starting
// point for each organization to have reviewed, not legal advice.
//
// The MedGemma sections carry what Google's Health AI Developer Foundations terms ask of anyone
// who passes the model on (section 3.1: the section 3.2 use restrictions as an enforceable
// provision, users told of them, the notice word for word), for organizations whose phones may
// run it (docs/features/medgemma/on-device-d1.md, OD14). The words come from medgemma/onDevice.ts.

import { HAI_DEF_NOTICE, HAI_DEF_PROHIBITED_USE_URL, HAI_DEF_TERMS_URL, HAI_DEF_USE_RESTRICTIONS } from "../../medgemma/onDevice";

const haiDefRestrictions = HAI_DEF_USE_RESTRICTIONS.map((r) => "- " + r).join("\n");

export const staffTermsTemplate = `# {{org.name}} Terms of Service

Welcome. By accessing or using this platform, run by {{org.legal_name}}, you agree to these Terms of Service. If you do not agree, please do not use it.

## 1. Acceptance of terms

By using the platform, you confirm that you have read, understood and agree to these terms.

## 2. The service

The platform gives healthcare workers approved by {{org.name}} tools to manage patient care and communication. It may only be used for that purpose and under these terms.

## 3. Your obligations

- Give accurate, current and complete information when you register and while you use the platform.
- Keep your account secure, including your password, passkeys and two-factor codes.
- Only open patient records you need for your work, and keep what you see confidential.
- Do not misuse the platform: no abusive behaviour, no unauthorized access, and nothing that harms its security or integrity.
- Breaking these obligations may lead to your access being suspended or ended.

## 4. Clinical responsibility

The platform is a record-keeping and communication tool. It does not give medical advice. Clinical decisions and patient care remain the responsibility of the clinicians involved.

## 5. Intellectual property

The platform's software is open source under its own license. Content that {{org.name}} provides through it may not be copied or shared outside your work without permission.

## 6. Limitation of liability

The platform is provided "as is" and "as available". As far as the law allows, {{org.name}} is not liable for errors, interruptions or losses resulting from its use.

## 7. Termination

{{org.name}} may suspend or end access for anyone who breaks these terms. You may close your account at any time by contacting {{org.email}}.

## 8. Changes to these terms

These terms may be updated. The new version will be shown here with a new date, and you may be asked to agree to it again.

## 9. Governing law

These terms are governed by the laws that apply where {{org.legal_name}} is established.

## 10. Contact

{{org.legal_name}}
{{org.address}}
{{org.email}}

## Code lists: ICD-10-CM (CDC/NCHS), LOINC (Regenstrief), RxNorm (NLM)

This material contains content from LOINC (http://loinc.org). LOINC is copyright © Regenstrief Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC) Committee and is available at no cost under the license at http://loinc.org/license. LOINC® is a registered United States trademark of Regenstrief Institute, Inc.

This product uses publicly available data courtesy of the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.

## MedGemma (Health AI Developer Foundations)

{{org.name}} may let the platform use MedGemma, a medical AI model from Google, on its own server or on staff phones. MedGemma only suggests: a person always decides. It is provided under and subject to Google's Health AI Developer Foundations Terms of Use (${HAI_DEF_TERMS_URL}), and its use is subject to the use restrictions in their section 3.2. By using MedGemma through the platform, or keeping a copy of it on your phone, you agree to them:

${haiDefRestrictions}

The restricted uses are listed in Google's prohibited use policy (${HAI_DEF_PROHIBITED_USE_URL}). A phone that downloads the model also receives these terms and a notice file:

> ${HAI_DEF_NOTICE}
`;

export const staffPrivacyTemplate = `# {{org.name}} Privacy Policy for Staff

This policy explains how {{org.legal_name}} collects, uses and protects information about the staff who use this platform.

## 1. Information we collect

- **Account details:** name, email address, phone number, role and specialty.
- **Professional details:** licenses and documents you upload for approval.
- **Security information:** passkeys, two-factor settings and sign-in records.
- **Usage information:** actions you take in the platform, IP addresses and device information, kept to secure the service and to keep a record of patient care.

## 2. How we use it

- To create and manage your account and check your qualifications.
- To let you work with patients and colleagues, and to keep an accurate record of care.
- To send you notifications and important messages about the service.
- To keep the platform secure and working.

## 3. Sharing

We do not sell your information. It is shared only with people at {{org.name}} who need it, with service providers that help run the platform, or when the law requires it.

## 4. Where it is kept

Your information is stored on servers controlled by {{org.name}}. Access is limited to people who need it.

## 5. How long we keep it

We keep your information for as long as you have an account and afterwards for as long as needed to keep an accurate record of patient care or as the law requires.

## 6. Your rights

- **Access:** ask for a copy of the information we hold about you.
- **Correction:** ask us to correct information that is wrong or incomplete.
- **Deletion:** ask us to delete your information, unless we must keep it for patient records or by law.

## 7. MedGemma on your phone

If {{org.name}} lets phones run MedGemma, a medical AI model, and you turn it on, the model runs on your phone: the patient details it reads (the intake form, never names or contact details) stay on the phone, and only its suggestion reaches {{org.name}}'s servers. The model file (about 5.7 GB) is downloaded once and kept in the app's own storage until you remove it. It comes with Google's Health AI Developer Foundations Terms of Use (${HAI_DEF_TERMS_URL}).

## 8. Changes to this policy

We may update this policy. The new version will be shown here with a new date.

## 9. Contact

{{org.legal_name}}
{{org.address}}
{{org.email}}
`;
