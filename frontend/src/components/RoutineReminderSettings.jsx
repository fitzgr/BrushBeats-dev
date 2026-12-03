import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { MAX_REMINDER_LENGTH } from "../lib/routineReminder";

export default function RoutineReminderSettings({ settings, onChange, startOpen, storageEnabled }) {
  const { t } = useTranslation();
  const summaryRef = useRef(null);
  useEffect(() => {
    if (startOpen) summaryRef.current?.focus();
  }, [startOpen]);

  return (
    <details className="routine-reminder-settings" open={startOpen || undefined}>
      <summary ref={summaryRef}>{t("settings.routineReminder.title", { defaultValue: "After-routine reminder" })}</summary>
      <div className="routine-reminder-settings-fields">
        <label>
          <input type="checkbox" checked={settings.enabled} onChange={(event) => onChange({ enabled: event.target.checked })} />
          {t("settings.routineReminder.enabled", { defaultValue: "Show a reminder after brushing" })}
        </label>
        {settings.enabled && (
          <>
            <label>
              <span>{t("settings.routineReminder.message", { defaultValue: "Reminder message" })}</span>
              <input type="text" maxLength={MAX_REMINDER_LENGTH} value={settings.message} onChange={(event) => onChange({ message: event.target.value })} />
            </label>
            <label>
              <span>{t("settings.routineReminder.frequency", { defaultValue: "When to show it" })}</span>
              <select value={settings.frequency} onChange={(event) => onChange({ frequency: event.target.value })}>
                <option value="always">{t("settings.routineReminder.always", { defaultValue: "Every time" })}</option>
                <option value="evening">{t("settings.routineReminder.evening", { defaultValue: "Evenings only" })}</option>
              </select>
            </label>
            {settings.frequency === "evening" && (
              <label>
                <span>{t("settings.routineReminder.cutoff", { defaultValue: "Evening starts at" })}</span>
                <input type="time" value={settings.eveningStart} onChange={(event) => onChange({ eveningStart: event.target.value })} />
              </label>
            )}
            <p className="form-note">{t("settings.routineReminder.note", { defaultValue: "The reminder appears in BrushBeats when you finish brushing. It does not send a notification at a set time." })}</p>
            {!storageEnabled && <p className="form-note">{t("settings.routineReminder.storageOff", { defaultValue: "Session storage is off. This reminder will last until you reload or close the page." })}</p>}
          </>
        )}
      </div>
    </details>
  );
}
