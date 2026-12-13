// apps/web/components/telegram-patient/container/intake-form/view/form-ui/CurrentMedicationsField.tsx
"use client";

import { Label } from "@/components/ui/label";
import { RadioCard } from "@/components/ui/radio-card";
import { ListEntriesInput } from "@/components/create-patient/ListEntriesInput";
import {
  translations,
  languageEnumToString,
} from "../../patient-form-translations";
import type { UseFormReturn } from "react-hook-form";

interface CurrentMedicationsFieldProps {
  form: UseFormReturn<any>;
  language: string;
}

/** "Are you currently taking any medications?" Yes opens a list, one entry per medicine. */
export function CurrentMedicationsField({
  form,
  language,
}: CurrentMedicationsFieldProps) {
  const safeLanguage = languageEnumToString(language);
  const [yesLabel, noLabel] = translations.currentMedications.options[safeLanguage];
  const answer: string = form.watch("medicationAnswer") || "";
  const items: string[] = form.watch("medicationItems") || [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label className="text-muted-foreground text-sm">
          {translations.currentMedications.label[safeLanguage]}
        </Label>
        <RadioCard.Root
          value={answer}
          onValueChange={(value) => form.setValue("medicationAnswer", value)}
          className="flex gap-3"
        >
          {[
            { value: "yes", label: yesLabel },
            { value: "no", label: noLabel },
          ].map((option) => (
            <RadioCard.Item key={option.value} value={option.value} className="flex-1">
              <div className="text-center font-medium text-sm">{option.label}</div>
            </RadioCard.Item>
          ))}
        </RadioCard.Root>
      </div>

      {answer === "yes" && (
        <ListEntriesInput
          name="medication"
          values={items}
          onChange={(next) => form.setValue("medicationItems", next)}
          placeholder={translations.currentMedications.itemPlaceholder[safeLanguage]}
          addLabel={translations.currentMedications.addAnother[safeLanguage]}
          removeLabel={translations.removeEntry[safeLanguage]}
          inputClassName="rounded-md border-border focus:ring-0 shadow-xl"
        />
      )}
    </div>
  );
}
