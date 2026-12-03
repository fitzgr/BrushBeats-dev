export const DEFAULT_ROUTINE_REMINDER = Object.freeze({
  enabled: false,
  message: "",
  frequency: "always",
  morningEnd: "12:00",
  eveningStart: "18:00"
});

const VALID_LOCAL_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const MAX_REMINDER_LENGTH = 160;
export const MAX_ROUTINE_REMINDERS = 5;

export function normalizeRoutineReminder(settings) {
  return {
    enabled: settings?.enabled === true,
    message: typeof settings?.message === "string" ? settings.message.slice(0, MAX_REMINDER_LENGTH) : "",
    frequency: ["morning", "evening"].includes(settings?.frequency) ? settings.frequency : "always",
    morningEnd: VALID_LOCAL_TIME.test(settings?.morningEnd) ? settings.morningEnd : DEFAULT_ROUTINE_REMINDER.morningEnd,
    eveningStart: VALID_LOCAL_TIME.test(settings?.eveningStart) ? settings.eveningStart : DEFAULT_ROUTINE_REMINDER.eveningStart
  };
}

export function normalizeRoutineReminders(settings) {
  const items = Array.isArray(settings) ? settings : settings && typeof settings === "object" ? [settings] : [];
  return items.slice(0, MAX_ROUTINE_REMINDERS).map(normalizeRoutineReminder);
}

export function getRoutineReminderMessage(settings, activity, completedAt) {
  const reminder = normalizeRoutineReminder(settings);
  if (activity !== "brush" || !reminder.enabled || !reminder.message.trim() || !(completedAt instanceof Date) || Number.isNaN(completedAt.getTime())) return "";
  const minutes = completedAt.getHours() * 60 + completedAt.getMinutes();
  const toMinutes = (value) => {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
  };
  if (reminder.frequency === "morning" && minutes >= toMinutes(reminder.morningEnd)) return "";
  if (reminder.frequency === "evening" && minutes < toMinutes(reminder.eveningStart)) return "";
  return reminder.message.trim();
}

export function getRoutineReminderMessages(settings, activity, completedAt) {
  return normalizeRoutineReminders(settings)
    .map((reminder) => getRoutineReminderMessage(reminder, activity, completedAt))
    .filter(Boolean);
}
