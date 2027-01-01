// apps/web/components/profile/KnownLanguagesField.tsx
// Docs: https://docs.firstline.care/clinicians/getting-started/
// The languages a person speaks, as chips ("Arabic · native") with an add picker and a level per
// language (board voice-tinyasr Q10, Q12). Used by profile settings, signup and admin user
// creation; `KnownLanguagesChips` is the read-only view (profile, staff directory). Old
// free-text values show as they are and stay unless removed.
"use client"

import { X } from "lucide-react"
import { useFormContext } from "react-hook-form"
import {
    LANGUAGE_LEVELS,
    LANGUAGE_LEVEL_LABELS,
    knownLanguage,
    languageChipLabel,
    languagesToAdd,
    type LanguageLevel,
    type LanguageLevels,
} from "@firstline/shared/constants/knownLanguages"
import { Badge } from "@/components/ui/badge"
import { IconButton } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const NO_LEVEL = "none"

/** The name in its own language, right to left where it is written so. */
function NativeName({ name }: { name: string }) {
    const known = knownLanguage(name)
    if (!known || known.nativeName === known.name) return null
    return (
        <span dir={known.rtl ? "rtl" : "ltr"} lang={known.code} className="text-muted-foreground">
            {known.nativeName}
        </span>
    )
}

export function KnownLanguagesChips({
    languages,
    levels,
    empty = "Not selected",
}: {
    languages: readonly string[] | null | undefined
    levels?: LanguageLevels | null
    empty?: string
}) {
    if (!languages || languages.length === 0) {
        return <span className="text-muted-foreground">{empty}</span>
    }
    return (
        <ul className="flex flex-wrap gap-2" aria-label="Languages">
            {languages.map((name) => (
                <li key={name}>
                    <Badge variant="outline" className="gap-1">
                        {languageChipLabel(name, levels?.[name])}
                    </Badge>
                </li>
            ))}
        </ul>
    )
}

export interface KnownLanguagesFieldProps {
    label: string
    languages: string[]
    levels: LanguageLevels | null | undefined
    onChange: (languages: string[], levels: LanguageLevels | null) => void
    disabled?: boolean
    error?: string
    id?: string
}

export function KnownLanguagesField({
    label,
    languages,
    levels,
    onChange,
    disabled = false,
    error,
    id = "known-languages",
}: KnownLanguagesFieldProps) {
    const current = levels ?? {}
    const toAdd = languagesToAdd(languages)

    const withLevel = (name: string, level: LanguageLevel | null): LanguageLevels | null => {
        const next: LanguageLevels = { ...current }
        if (level) next[name] = level
        else delete next[name]
        return Object.keys(next).length > 0 ? next : null
    }

    const add = (name: string) => {
        if (!name || languages.includes(name)) return
        onChange([...languages, name], levels ?? null)
    }
    const remove = (name: string) => {
        onChange(languages.filter((l) => l !== name), withLevel(name, null))
    }
    const setLevel = (name: string, value: string) => {
        onChange(languages, withLevel(name, value === NO_LEVEL ? null : (value as LanguageLevel)))
    }

    return (
        <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-add`}>{label}</Label>
            {languages.length > 0 && (
                <ul className="flex flex-col gap-2" aria-label={label}>
                    {languages.map((name) => (
                        <li key={name} className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2">
                            <span className="flex flex-col">
                                <span className="font-medium">{languageChipLabel(name, current[name])}</span>
                                <NativeName name={name} />
                            </span>
                            <span className="ml-auto flex items-center gap-1">
                                {knownLanguage(name) && (
                                    <Select
                                        value={current[name] ?? NO_LEVEL}
                                        onValueChange={(v) => setLevel(name, v)}
                                        disabled={disabled}
                                    >
                                        <SelectTrigger className="w-32" aria-label={`Level of ${name}`}>
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value={NO_LEVEL}>No level</SelectItem>
                                            {LANGUAGE_LEVELS.map((level) => (
                                                <SelectItem key={level} value={level}>
                                                    {LANGUAGE_LEVEL_LABELS[level]}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                                <IconButton
                                    label={`Remove ${name}`}
                                    icon={<X />}
                                    size="icon-sm"
                                    onClick={() => remove(name)}
                                    disabled={disabled}
                                    type="button"
                                />
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {toAdd.length > 0 && (
                <Select value="" onValueChange={add} disabled={disabled}>
                    <SelectTrigger id={`${id}-add`} className="w-full sm:w-72">
                        <SelectValue placeholder="Add a language" />
                    </SelectTrigger>
                    <SelectContent>
                        {toAdd.map((l) => (
                            <SelectItem key={l.code} value={l.name}>
                                <span className="flex items-center gap-2">
                                    {l.name}
                                    <NativeName name={l.name} />
                                </span>
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            )}
            {error && <p className="text-caption text-destructive">{error}</p>}
        </div>
    )
}

/**
 * The field inside a react-hook-form form: `languages` (string[]) and `languageLevels` (object or
 * null) are the form's two values (signup, admin user creation).
 */
export function KnownLanguagesFormField({ label, id }: { label: string; id?: string }) {
    const { watch, setValue, formState } = useFormContext<{
        languages?: string[]
        languageLevels?: LanguageLevels | null
    }>()
    const error = formState.errors.languages?.message
    return (
        <KnownLanguagesField
            id={id}
            label={label}
            languages={watch("languages") ?? []}
            levels={watch("languageLevels") ?? null}
            onChange={(languages, levels) => {
                setValue("languages", languages, { shouldDirty: true, shouldValidate: true })
                setValue("languageLevels", levels, { shouldDirty: true })
            }}
            error={typeof error === "string" ? error : undefined}
        />
    )
}
