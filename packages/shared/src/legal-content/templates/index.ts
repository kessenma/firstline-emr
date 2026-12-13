// packages/shared/src/legal-content/templates/index.ts
//
// Boilerplate an admin can start each legal document from. Bump
// LEGAL_TEMPLATE_VERSION when the text changes; drafts record which version
// they started from (legal_documents.template_id).

import type { ConsentCheckbox, LegalDocumentKind, PatientLanguage } from "../../org/types";
import { BASE_LANGUAGE, isPatientDocument } from "../../org/types";
import { PATIENT_TEMPLATES } from "./patient";
import { staffPrivacyTemplate, staffTermsTemplate } from "./staff";

export const LEGAL_TEMPLATE_VERSION = "2026-12b";

export interface LegalTemplate {
  templateId: string;
  markdown: string;
  checkboxes: ConsentCheckbox[];
  /** False for translations no native speaker has checked (all non-English ones). */
  translationChecked: boolean;
}

/** Null when there is no boilerplate for that kind in that language (staff documents are English only). */
export function getLegalTemplate(
  kind: LegalDocumentKind,
  language: PatientLanguage,
): LegalTemplate | null {
  const templateId = `${kind}@${LEGAL_TEMPLATE_VERSION}`;
  if (!isPatientDocument(kind)) {
    if (language !== BASE_LANGUAGE) return null;
    return {
      templateId,
      markdown: kind === "staff_terms" ? staffTermsTemplate : staffPrivacyTemplate,
      checkboxes: [],
      translationChecked: true,
    };
  }
  const t = PATIENT_TEMPLATES[language];
  return {
    templateId,
    markdown: kind === "patient_agreement" ? t.agreement : t.privacy,
    checkboxes: kind === "patient_agreement" ? t.checkboxes.map((c) => ({ ...c })) : [],
    translationChecked: language === BASE_LANGUAGE,
  };
}

export { PATIENT_TEMPLATES } from "./patient";
export { staffPrivacyTemplate, staffTermsTemplate } from "./staff";
