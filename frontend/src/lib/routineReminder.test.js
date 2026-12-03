import test from "node:test";
import assert from "node:assert/strict";
import { getRoutineReminderMessage, normalizeRoutineReminder, getRoutineReminderMessages, normalizeRoutineReminders } from "./routineReminder.js";

const at = (hour, minute) => new Date(2026, 11, 3, hour, minute);
const settings = { enabled: true, message: "  My reminder  " };

test("off, blank, and unset reminders are silent", () => {
  for (const fixture of [undefined, { ...settings, enabled: false }, { ...settings, message: "   " }]) {
    assert.equal(getRoutineReminderMessage(fixture, "brush", at(20, 0)), "");
  }
});

test("every-time mode reminds only when brushing is completed", () => {
  assert.equal(getRoutineReminderMessage(settings, "brush", at(7, 0)), "My reminder");
  assert.equal(getRoutineReminderMessage(settings, "floss", at(20, 0)), "");
  assert.equal(getRoutineReminderMessage(settings, "brush", undefined), "");
});

test("evening cutoff uses local completion time and does not trigger before cutoff", () => {
  const evening = { ...settings, frequency: "evening", eveningStart: "19:30" };
  assert.equal(getRoutineReminderMessage(evening, "brush", at(19, 29)), "");
  assert.equal(getRoutineReminderMessage(evening, "brush", at(19, 30)), "My reminder");
  assert.equal(getRoutineReminderMessage(evening, "brush", at(0, 30)), "");
  assert.equal(normalizeRoutineReminder({ eveningStart: "25:00" }).eveningStart, "18:00");
});

test("morning cutoff and multiple matching reminders use local completion time", () => {
  const reminders = [
    { enabled: true, message: "Retainer" },
    { enabled: true, message: "Morning", frequency: "morning", morningEnd: "10:30" },
    { enabled: true, message: "Evening", frequency: "evening" },
    { enabled: false, message: "Disabled" },
    { enabled: true, message: "  " },
    { enabled: true, message: "Over limit" }
  ];
  assert.deepEqual(getRoutineReminderMessages(reminders, "brush", at(10, 29)), ["Retainer", "Morning"]);
  assert.deepEqual(getRoutineReminderMessages(reminders, "brush", at(10, 30)), ["Retainer"]);
  assert.deepEqual(getRoutineReminderMessages(reminders, "brush", at(18, 0)), ["Retainer", "Evening"]);
  assert.deepEqual(getRoutineReminderMessages(reminders, "floss", at(18, 0)), []);
  assert.deepEqual(getRoutineReminderMessages(reminders, "brush", undefined), []);
  assert.equal(normalizeRoutineReminders(reminders).length, 5);
});
test("legacy single reminders migrate without losing their settings", () => {
  const legacy = { enabled: true, message: "Night guard", frequency: "evening", eveningStart: "20:30" };
  assert.deepEqual(normalizeRoutineReminders(legacy), [{ ...legacy, morningEnd: "12:00" }]);
  assert.deepEqual(getRoutineReminderMessages(legacy, "brush", at(20, 30)), ["Night guard"]);
  assert.deepEqual(normalizeRoutineReminders(undefined), []);
  assert.equal(normalizeRoutineReminder({ morningEnd: "25:00" }).morningEnd, "12:00");
});
