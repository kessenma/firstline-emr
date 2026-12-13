// apps/web/components/telegram-patient/container/intake-form/view/form-ui/AllergiesField.tsx
"use client";

import { Label } from "@/components/ui/label";
import { RadioCard } from "@/components/ui/radio-card";
import { ListEntriesInput } from "@/components/create-patient/ListEntriesInput";
import {
  translations,
  languageEnumToString,
} from "../../patient-form-translations";
import type { UseFormReturn } from "react-hook-form";

interface AllergiesFieldProps {
  form: UseFormReturn<any>;
  language: string;
}

/**
 * "Do you have any allergies?" Yes opens a list with one entry per allergy; "No allergies"
 * is sent as the no-known-allergies answer (a coded row on the server, not an allergy).
 */
export function AllergiesField({ form, language }: AllergiesFieldProps) {
  const safeLanguage = languageEnumToString(language);
  const [yesLabel, noneLabel] = translations.allergies.options[safeLanguage];
  const answer: string = form.watch("allergyAnswer") || "";
  const items: string[] = form.watch("allergyItems") || [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label className="text-muted-foreground text-sm">
          {translations.allergies.label[safeLanguage]}
        </Label>
        <RadioCard.Root
          value={answer}
          onValueChange={(value) => form.setValue("allergyAnswer", value)}
          className="flex gap-3"
        >
          {[
            { value: "yes", label: yesLabel },
            { value: "none", label: noneLabel },
          ].map((option) => (
            <RadioCard.Item key={option.value} value={option.value} className="flex-1">
              <div className="text-center font-medium text-sm">{option.label}</div>
            </RadioCard.Item>
          ))}
        </RadioCard.Root>
      </div>

      {answer === "yes" && (
        <ListEntriesInput
          name="allergy"
          values={items}
          onChange={(next) => form.setValue("allergyItems", next)}
          placeholder={translations.allergies.itemPlaceholder[safeLanguage]}
          addLabel={translations.allergies.addAnother[safeLanguage]}
          removeLabel={translations.removeEntry[safeLanguage]}
          inputClassName="rounded-md border-border focus:ring-0 shadow-xl"
        />
      )}
    </div>
  );
}
