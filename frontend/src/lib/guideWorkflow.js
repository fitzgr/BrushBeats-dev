// Only a naturally completed flossing run advances the workflow.
// Brushing remains on its own completion screen for the reminder.
export function getNextGuideStepAfterCompletion(activity, currentStep) {
  return activity === "floss" && currentStep === "floss" ? "brush" : null;
}
