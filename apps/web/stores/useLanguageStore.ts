// apps/web/stores/useLanguageStore.ts
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LanguageString } from "@/components/telegram-patient/container/intake-form/patient-form-translations"
import { isDraftPatientLanguageOff } from "@firstline/shared/constants/patientDraftLanguages"

interface LanguageState {
    language: LanguageString
    setLanguage: (language: LanguageString) => void
}

/** The choice as the browser stores it. Pages read it through `useLanguageStore()` below. */
const useStoredLanguage = create<LanguageState>()(
    persist(
        (set) => ({
            language: "English" as LanguageString,
            setLanguage: (language: LanguageString) => set({ language }),
        }),
        {
            name: 'language-storage',
        }
    )
)

/**
 * The patient pages' language on this browser.
 *
 * The choice is kept in the browser's storage, so it can outlive the server setting that
 * allowed it: a draft language (German) picked while PATIENT_DRAFT_LANGUAGES listed it is
 * read as English once the setting is gone. The stored choice is left alone and counts
 * again when the language is switched back on.
 */
export function useLanguageStore(): LanguageState {
    return readStoredLanguage(useStoredLanguage())
}

/** What a page gets from the stored state. The same object, unless a draft language is off. */
export function readStoredLanguage(state: LanguageState): LanguageState {
    return isDraftPatientLanguageOff(state.language) ? { ...state, language: "English" } : state
}
