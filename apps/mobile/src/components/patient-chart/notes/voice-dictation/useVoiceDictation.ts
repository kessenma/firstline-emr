// The fields a dictation fills. Guided (useFieldDictation) and Hands-Free (useHandsFreeDictation)
// each fill them from the transcript; nothing rewrites or splits the text afterwards (the on-phone
// Llama model that did Smart extraction and proofreading was removed, see
// docs/features/voice-tinyasr-plan.md, "Removed: on-phone Llama").

export interface DictationResult {
  procedureName?: string;
  diagnosis?: string;
  notes?: string;
  plan?: string;
}
