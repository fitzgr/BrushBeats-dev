import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_ROUTINE_REMINDER, MAX_REMINDER_LENGTH, MAX_ROUTINE_REMINDERS } from "../lib/routineReminder";

export default function RoutineReminderSettings({ settings, onChange, startOpen, storageEnabled }) {
  const { t } = useTranslation();
  const summaryRef = useRef(null);
  useEffect(() => {
    if (startOpen) summaryRef.current?.focus();
  }, [startOpen]);

  const update = (index, patch) => onChange(settings.map((item, i) => i === index ? { ...item, ...patch } : item));

  return (
    <details className="routine-reminder-settings" open={startOpen || undefined}>
      <summary ref={summaryRef}>{t("settings.routineReminder.title", { defaultValue: "After-routine reminders" })}</summary>
      <div className="routine-reminder-settings-fields">
        {settings.map((reminder, index) => (
          <fieldset key={index} className="routine-reminder-settings-fields">
            <legend>{t("settings.routineReminder.number", { defaultValue: "Reminder {{number}}", number: index + 1 })}</legend>
            <label>
              <input type="checkbox" checked={reminder.enabled} onChange={(event) => update(index, { enabled: event.target.checked })} />
              {t("settings.routineReminder.enabled", { defaultValue: "Show after brushing" })}
            </label>
            <label>
              <span>{t("settings.routineReminder.message", { defaultValue: "Reminder message" })}</span>
              <input type="text" maxLength={MAX_REMINDER_LENGTH} value={reminder.message} onChange={(event) => update(index, { message: event.target.value })} />
            </label>
            <label>
              <span>{t("settings.routineReminder.frequency", { defaultValue: "When to show it" })}</span>
              <select value={reminder.frequency} onChange={(event) => update(index, { frequency: event.target.value })}>
                <option value="always">{t("settings.routineReminder.always", { defaultValue: "Every time" })}</option>
                <option value="morning">{t("settings.routineReminder.morning", { defaultValue: "Mornings only" })}</option>
                <option value="evening">{t("settings.routineReminder.evening", { defaultValue: "Evenings only" })}</option>
              </select>
            </label>
            {reminder.frequency === "morning" && (
              <label>
                <span>{t("settings.routineReminder.morningEnd", { defaultValue: "Morning ends at" })}</span>
                <input type="time" value={reminder.morningEnd} onChange={(event) => update(index, { morningEnd: event.target.value })} />
              </label>
            )}
            {reminder.frequency === "evening" && (
              <label>
                <span>{t("settings.routineReminder.cutoff", { defaultValue: "Evening starts at" })}</span>
                <input type="time" value={reminder.eveningStart} onChange={(event) => update(index, { eveningStart: event.target.value })} />
              </label>
            )}
            <button type="button" className="action-btn secondary" onClick={() => onChange(settings.filter((_, i) => i !== index))}>
              {t("settings.routineReminder.remove", { defaultValue: "Remove reminder" })}
            </button>
          </fieldset>
        ))}
        {settings.length < MAX_ROUTINE_REMINDERS && (
          <button type="button" className="action-btn secondary" onClick={() => onChange([...settings, { ...DEFAULT_ROUTINE_REMINDER, enabled: true }])}>
            {t("settings.routineReminder.add", { defaultValue: "Add reminder" })}
          </button>
        )}
        <p className="form-note">{t("settings.routineReminder.note", { defaultValue: "Up to five reminders appear together when you finish brushing. These are not scheduled notifications." })}</p>
        {!storageEnabled && <p className="form-note">{t("settings.routineReminder.storageOff", { defaultValue: "Session storage is off. These reminders will last until you reload or close the page." })}</p>}
      </div>
    </details>
  );
}
