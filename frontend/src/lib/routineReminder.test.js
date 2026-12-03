import test from "node:test";
import assert from "node:assert/strict";
import { getRoutineReminderMessage, normalizeRoutineReminder } from "./routineReminder.js";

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
