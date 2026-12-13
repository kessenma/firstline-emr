"use client";

// Past surgical history as an "add another" list. Each entry becomes a list row of kind
// `surgery`: send pshxListItems(values) as `listItems` on POST /api/patient, or with
// postListItems() for an existing patient. Nothing writes the old `pshx` text column
// (OpenEMR plan, P1-C).

import { FormField } from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { ListEntriesInput } from "@/components/create-patient/ListEntriesInput";
import { formListItems } from "@/components/create-patient/listItemPayload";
import type { ListItemInput } from "@firstline/shared/clinical";

export function PSHxSelect({
  form,
  fieldName,
  fieldLabel,
  fieldCompact = "Surgery",
}: {
  form: any;
  fieldName: string;
  fieldLabel: string;
  fieldCompact?: string;
  /** Kept so existing callers compile; not used. */
  PopOverComponent?: any;
}) {
  return (
    <FormField
      control={form.control}
      name={fieldName}
      render={({ field }) => (
        <div className="flex flex-col gap-2">
          <Label>{fieldLabel}</Label>
          <ListEntriesInput
            name={fieldName}
            values={Array.isArray(field.value) ? field.value : []}
            onChange={(next) => form.setValue(fieldName, next, { shouldDirty: true })}
            placeholder={fieldCompact}
            addLabel="Add another surgery"
            removeLabel="Remove"
          />
        </div>
      )}
    />
  );
}

/** The list rows a PSHx field's value becomes. */
export function pshxListItems(values: readonly string[] | undefined): ListItemInput[] {
  return formListItems({ surgeries: values ? [...values] : [] });
}
