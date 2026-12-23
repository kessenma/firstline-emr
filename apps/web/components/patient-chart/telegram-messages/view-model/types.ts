// apps/web/components/patient-chart/telegram-messages/view-model/types.ts
export interface TelegramMessage {
    _id: string
    telegramChatId?: string
    originalMessage?: string
    text: string
    sender: string
    timestamp: Date
    isSelf: boolean
    type: string
    mediaUrl?: string
    encryptedMedia?: string
    encryptionKey?: string
    signedUrl?: string
    format?: string
    translatedText?: string
    isTranslated?: boolean
    showTranslated?: boolean
    /** On a demo only: a photo or voice note kept in this page, never sent (plan D10). */
    demoLocal?: boolean
    /** The stored message's id (`telegram_messages.id`), when the list entry has one. */
    storedId?: string
}
