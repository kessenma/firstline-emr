import React from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Checkbox } from '@/components/ui/checkbox';
import {
  ADDITIONAL_FIELD_KEYS,
  EXPORT_SECTION_KEYS,
  EXPORT_SECTION_LABELS,
  PATIENT_DETAIL_FIELD_KEYS,
  labelForExportField,
} from './exportOptions';
import { shown } from '@/lib/i18n/labels';

type Props = {
  selectedSections: string[];
  selectedFields: string[];
  toggleSectionSelect: (key: string) => void;
  toggleFieldSelect: (key: string) => void;
};

export const AdvancedExportOptions: React.FC<Props> = ({ selectedSections, selectedFields, toggleSectionSelect, toggleFieldSelect }) => {
  return (
    <div className="mt-2">
      <Accordion type="multiple">
        <AccordionItem value="sections">
          <AccordionTrigger>Sections to include</AccordionTrigger>
          <AccordionContent>
            <div className="grid grid-cols-2 gap-2">
              {EXPORT_SECTION_KEYS.map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={selectedSections.includes(key)} onCheckedChange={() => toggleSectionSelect(key)} />
                  <span>{shown(EXPORT_SECTION_LABELS[key])}</span>
                </label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="patient-fields">
          <AccordionTrigger>Patient detail fields</AccordionTrigger>
          <AccordionContent>
            <div className="grid grid-cols-2 gap-2">
              {PATIENT_DETAIL_FIELD_KEYS.map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={selectedFields.includes(key)} onCheckedChange={() => toggleFieldSelect(key)} />
                  <span>{shown(labelForExportField(key))}</span>
                </label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="additional-fields">
          <AccordionTrigger>Additional detail fields</AccordionTrigger>
          <AccordionContent>
            <div className="grid grid-cols-2 gap-2">
              {ADDITIONAL_FIELD_KEYS.map((key) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={selectedFields.includes(key)} onCheckedChange={() => toggleFieldSelect(key)} />
                  <span>{shown(labelForExportField(key))}</span>
                </label>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
};

export default AdvancedExportOptions;
