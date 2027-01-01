// apps/mobile/src/screens/user-profile/components/LanguagePickerSheet.tsx
// Bottom sheet for choosing the languages a person speaks: the listed languages
// (@firstline/shared/constants/knownLanguages, German and Dari included) with each name in its
// own language under it. A value already held that isn't listed (old free text) stays in the
// list, ticked, so it is kept unless the person unticks it (utils/knownLanguages.ts).

import React, { useMemo } from 'react';
import { MultiSelectSheet, MultiSelectOption } from '../../../components/form';
import { languagePickerOptions } from '../../../utils/knownLanguages';

interface LanguagePickerSheetProps {
  visible: boolean;
  onClose: () => void;
  selectedLanguages: string[];
  onSelectionChange: (languages: string[]) => void;
  /** At least this many must stay ticked (Profile: 1; signup and admin: 0). */
  minSelections?: number;
}

export const LanguagePickerSheet: React.FC<LanguagePickerSheetProps> = ({
  visible,
  onClose,
  selectedLanguages,
  onSelectionChange,
  minSelections = 1,
}) => {
  const options: MultiSelectOption[] = useMemo(
    () => languagePickerOptions(selectedLanguages),
    [selectedLanguages],
  );

  return (
    <MultiSelectSheet
      visible={visible}
      onClose={onClose}
      title="Languages you speak"
      options={options}
      selectedValues={selectedLanguages}
      onSelectionChange={onSelectionChange}
      searchable={true}
      minSelections={minSelections}
      snapPoint={70}
    />
  );
};

export default LanguagePickerSheet;
