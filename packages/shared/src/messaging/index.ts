export {
  MESSAGING_CHANNELS,
  channelLabels,
  isChannelLine,
  getPatientChannel,
  getChannelDescriptor,
} from './channels';

export { ENGLISH_READER, i18nFor } from './reader';
export type { LineWriter } from './reader';

export { structuredMessagePreview } from './preview';

export { TRANSLATE_TARGET_LANGUAGES, translateRequestBody } from './translate';
export type { TranslateRequestBody, TranslateTargetLanguage } from './translate';

export {
  ALL_CLINICIANS_CHAT_TITLE,
  ALL_STAFF_CHAT_TITLE,
  ALL_TRIAGE_CHAT_TITLE,
  GROUP_CHAT_TITLE_WORDS,
  SYSTEM_GROUP_CHAT_TITLES,
  groupChatTitleWord,
  isAccountGroupChatTitle,
} from './groupChatTitles';

export type {
  MessagingChannel,
  ChannelDescriptor,
  ChannelAddressable,
} from './channels';

export {
  isMessageTranslationItem,
  readMessageTranslationItem,
  updateTranslationsBody,
} from './messageTranslations';
export type {
  MessageTranslationItem,
  ReadMessageTranslationItem,
  UpdateTranslationsAnswer,
  UpdateTranslationsBody,
} from './messageTranslations';
