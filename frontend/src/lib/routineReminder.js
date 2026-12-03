export const DEFAULT_ROUTINE_REMINDER = Object.freeze({
  enabled: false,
  message: "",
  frequency: "always",
  eveningStart: "18:00"
});

const VALID_LOCAL_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const MAX_REMINDER_LENGTH = 160;

export function normalizeRoutineReminder(settings) {
  return {
    enabled: settings?.enabled === true,
    message: typeof settings?.message === "string" ? settings.message.slice(0, MAX_REMINDER_LENGTH) : "",
    frequency: settings?.frequency === "evening" ? "evening" : "always",
    eveningStart: VALID_LOCAL_TIME.test(settings?.eveningStart) ? settings.eveningStart : DEFAULT_ROUTINE_REMINDER.eveningStart
  };
}

export function getRoutineReminderMessage(settings, activity, completedAt) {
  const reminder = normalizeRoutineReminder(settings);
  if (activity !== "brush" || !reminder.enabled || !reminder.message.trim() || !(completedAt instanceof Date) || Number.isNaN(completedAt.getTime())) return "";
  if (reminder.frequency === "evening") {
    const [hour, minute] = reminder.eveningStart.split(":").map(Number);
    if (completedAt.getHours() * 60 + completedAt.getMinutes() < hour * 60 + minute) return "";
  }
  return reminder.message.trim();
}
