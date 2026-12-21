// apps/web/components/patient-portal-prototype/screens.ts
//
// Every screen of the prototype, in the order of the brief. The index page
// lists them; the screenshot numbering follows the same order.

export type PrototypeScreen = {
  n: number
  path: string
  title: string
  note: string
  side: "patient" | "telegram" | "staff"
}

export const SCREENS: PrototypeScreen[] = [
  { n: 1, path: "signin/from-telegram", title: "Sign in from Telegram", note: "One tap on the one-time link", side: "patient" },
  { n: 2, path: "signin/other-device", title: "Sign in on another device", note: "Number, QR code, waiting for Telegram", side: "patient" },
  { n: 3, path: "telegram/approve", title: "Telegram: approve a new device", note: "Mock of the bot chat", side: "telegram" },
  { n: 4, path: "telegram/notice", title: "Telegram: the doorbell", note: "Mock of the bot chat, no content", side: "telegram" },
  { n: 5, path: "home-a", title: "Home, variant A", note: "Cards first", side: "patient" },
  { n: 6, path: "home-b", title: "Home, variant B", note: "Chat first, pending items as chips", side: "patient" },
  { n: 7, path: "messages", title: "Messages", note: "Conversation with the care team", side: "patient" },
  { n: 8, path: "messages-ar", title: "Messages in Arabic", note: "Right to left", side: "patient" },
  { n: 9, path: "documents", title: "Documents", note: "Prescriptions, care plan, form, visit summary", side: "patient" },
  { n: 10, path: "me", title: "Me", note: "Details, notifications, devices, who reads", side: "patient" },
  { n: 11, path: "states", title: "Other states", note: "Expired link, signed out, Telegram mission, guardian", side: "patient" },
  { n: 12, path: "staff/mission-settings", title: "Staff: mission settings", note: "How this mission talks with patients", side: "staff" },
  { n: 13, path: "staff/chart-messages", title: "Staff: chart messages", note: "Message panel for a portal patient", side: "staff" },
]
