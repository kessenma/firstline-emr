// apps/web/components/adminDashboard/sections/notifications/centralNotificationCategories.ts
// The Category filter of Central Notifications. Every value is "all" or one of the
// notifications table's own types (db/schema/notifications.ts notification_type); the route
// refuses anything else with 400. Announcements and reminders are admin notices, kept in
// another table (admin_notifications), so they are not offered here.
export const CENTRAL_NOTIFICATION_CATEGORIES: { value: string; label: string }[] = [
  { value: "all", label: "All Categories" },
  { value: "message", label: "Message" },
  { value: "alert", label: "Alert" },
];
