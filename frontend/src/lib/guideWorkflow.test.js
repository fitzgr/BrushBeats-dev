import test from "node:test";
import assert from "node:assert/strict";
import { getNextGuideStepAfterCompletion } from "./guideWorkflow.js";

test("finished flossing advances to the brushing step", () => {
  assert.equal(getNextGuideStepAfterCompletion("floss", "floss"), "brush");
});

test("finished brushing stays on its completion screen", () => {
  assert.equal(getNextGuideStepAfterCompletion("brush", "brush"), null);
});

test("a late flossing completion does not override manual navigation", () => {
  for (const step of ["teeth", "music", "brush"]) {
    assert.equal(getNextGuideStepAfterCompletion("floss", step), null);
  }
});
