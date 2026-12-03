import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getBrushTechniqueTips } from "../lib/reinforcementMessages";
import { buildSegments, buildFlossingSegments, buildBrushingSessionTimeline, getActiveTimelineEntry } from "../lib/brushingTimeline";
import { getActiveToothPulseMs } from "../lib/brushingPulse";
import { buildFocusSurfaceModeMapFromSelector } from "../lib/focusModes";
import { getToothSurfaceVisualState } from "../lib/brushingSurfaceState";

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

function getToothArcWeight(type) {
  switch (type) {
    case "molar":
      return 1.26;
    case "premolar":
      return 1.14;
    case "canine":
      return 0.9;
    case "incisor":
    default:
      return 0.88;
  }
}

function getToothRadialOffset(type) {
  switch (type) {
    case "molar":
      return 3.2;
    case "premolar":
      return 1.6;
    default:
      return 0;
  }
}

function createJawToothLayout({ chart, jaw, child = false, mapCenter = { x: 180, y: 214 } }) {
  const count = chart.length;
  const profile = child
    ? jaw === "top"
      ? { cx: 180, cy: 198, rx: 136, ry: 132, startDeg: 188, endDeg: 352, edgeScale: 1.06, centerScale: 1.15 }
      : { cx: 180, cy: 230, rx: 136, ry: 132, startDeg: 172, endDeg: 8, edgeScale: 1.06, centerScale: 1.15 }
    : jaw === "top"
      ? { cx: 180, cy: 198, rx: 146, ry: 142, startDeg: 188, endDeg: 352, edgeScale: 1.04, centerScale: 1.13 }
      : { cx: 180, cy: 230, rx: 146, ry: 142, startDeg: 172, endDeg: 8, edgeScale: 1.04, centerScale: 1.13 };

  const density = clampNumber(count / (child ? 10 : 16), 0.25, 1);
  const densityScale = 1.1 - density * 0.02;

  const weights = chart.map((tooth) => getToothArcWeight(tooth?.type));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let cursor = 0;

  return weights.map((weight, index) => {
    const centerRatio = (cursor + weight / 2) / totalWeight;
    cursor += weight;
    const angleDeg = profile.startDeg + (profile.endDeg - profile.startDeg) * centerRatio;
    const angle = toRadians(angleDeg);
    const toothType = chart[index]?.type;
    const radialOffset = getToothRadialOffset(toothType);
    const baseX = profile.cx + profile.rx * Math.cos(angle);
    const baseY = profile.cy + profile.ry * Math.sin(angle);
    const outX = baseX - mapCenter.x;
    const outY = baseY - mapCenter.y;
    const outDistance = Math.hypot(outX, outY) || 1;
    const x = baseX + (outX / outDistance) * radialOffset;
    const y = baseY + (outY / outDistance) * radialOffset;
    const ratio = count <= 1 ? 1 : Math.abs((index / (count - 1)) * 2 - 1);
    const centerWeight = 1 - ratio;
    const layoutScale = (profile.edgeScale + (profile.centerScale - profile.edgeScale) * centerWeight) * densityScale;
    const directionToCenter = Math.atan2(mapCenter.y - y, mapCenter.x - x) * (180 / Math.PI);

    return {
      index,
      x,
      y,
      angleDeg,
      rotationDeg: directionToCenter + 90,
      layoutScale
    };
  });
}

const TOOTH_SHAPES = {
  molar: {
    path: "M0 -28 C16 -29 27 -20 29 -7 C30 11 22 25 11 32 C4 35 -4 35 -11 32 C-22 25 -30 11 -29 -7 C-27 -20 -16 -29 0 -28 Z",
    grooves: [
      { type: "path", d: "M-14 -5 C-9 -14 9 -14 14 -5" },
      { type: "path", d: "M-11 10 C-6 2 6 2 11 10" },
      { type: "path", d: "M-4 -12 C-1 -4 -1 5 -4 14" },
      { type: "path", d: "M7 -11 C4 -3 4 6 7 14" }
    ],
    grooveStroke: "#d7ccbd",
    scale: 0.465
  },
  premolar: {
    path: "M0 -25 C13 -25 22 -18 23 -5 C23 11 15 24 7 30 C2 32 -2 32 -7 30 C-15 24 -23 11 -23 -5 C-22 -18 -13 -25 0 -25 Z",
    grooves: [
      { type: "path", d: "M-10 -4 C-6 -12 6 -12 10 -4" },
      { type: "path", d: "M-1 -11 C-3 -2 -2 7 1 15" }
    ],
    grooveStroke: "#d9cebf",
    scale: 0.445
  },
  canine: {
    path: "M0 -27 C10 -27 17 -20 18 -7 C18 10 10 24 3 31 C1 33 -1 33 -3 31 C-10 24 -18 10 -18 -7 C-17 -20 -10 -27 0 -27 Z",
    grooves: [
      { type: "path", d: "M0 -20 C-1 -9 -1 4 0 15" },
      { type: "path", d: "M-5 -8 C-2 -12 2 -12 5 -8" }
    ],
    grooveStroke: "#e6ddd0",
    scale: 0.455
  },
  incisor: {
    path: "M0 -24 C12 -24 20 -17 20 -4 C20 10 13 21 5 28 C2 30 -2 30 -5 28 C-13 21 -20 10 -20 -4 C-20 -17 -12 -24 0 -24 Z",
    grooves: [
      { type: "path", d: "M-8 -12 C-4 -18 4 -18 8 -12" },
      { type: "path", d: "M0 -14 C-1 -7 -1 3 0 12" }
    ],
    grooveStroke: "#e6ddd0",
    scale: 0.45
  }
};

const ADULT_TOP_TOOTH_CHART = [
  { number: 1, nameKey: "thirdMolar", type: "molar" },
  { number: 2, nameKey: "secondMolar", type: "molar" },
  { number: 3, nameKey: "firstMolar", type: "molar" },
  { number: 4, nameKey: "secondBicuspid", type: "premolar" },
  { number: 5, nameKey: "firstBicuspid", type: "premolar" },
  { number: 6, nameKey: "cuspid", type: "canine" },
  { number: 7, nameKey: "lateralIncisor", type: "incisor" },
  { number: 8, nameKey: "centralIncisor", type: "incisor" },
  { number: 9, nameKey: "centralIncisor", type: "incisor" },
  { number: 10, nameKey: "lateralIncisor", type: "incisor" },
  { number: 11, nameKey: "cuspid", type: "canine" },
  { number: 12, nameKey: "firstBicuspid", type: "premolar" },
  { number: 13, nameKey: "secondBicuspid", type: "premolar" },
  { number: 14, nameKey: "firstMolar", type: "molar" },
  { number: 15, nameKey: "secondMolar", type: "molar" },
  { number: 16, nameKey: "thirdMolar", type: "molar" }
];

const ADULT_BOTTOM_TOOTH_CHART = [
  { number: 32, nameKey: "thirdMolar", type: "molar" },
  { number: 31, nameKey: "secondMolar", type: "molar" },
  { number: 30, nameKey: "firstMolar", type: "molar" },
  { number: 29, nameKey: "secondBicuspid", type: "premolar" },
  { number: 28, nameKey: "firstBicuspid", type: "premolar" },
  { number: 27, nameKey: "cuspid", type: "canine" },
  { number: 26, nameKey: "lateralIncisor", type: "incisor" },
  { number: 25, nameKey: "centralIncisor", type: "incisor" },
  { number: 24, nameKey: "centralIncisor", type: "incisor" },
  { number: 23, nameKey: "lateralIncisor", type: "incisor" },
  { number: 22, nameKey: "cuspid", type: "canine" },
  { number: 21, nameKey: "firstBicuspid", type: "premolar" },
  { number: 20, nameKey: "secondBicuspid", type: "premolar" },
  { number: 19, nameKey: "firstMolar", type: "molar" },
  { number: 18, nameKey: "secondMolar", type: "molar" },
  { number: 17, nameKey: "thirdMolar", type: "molar" }
];

const CHILD_TOP_TOOTH_CHART = [
  { number: "A", nameKey: "secondMolar", type: "molar" },
  { number: "B", nameKey: "firstMolar", type: "molar" },
  { number: "C", nameKey: "cuspid", type: "canine" },
  { number: "D", nameKey: "lateralIncisor", type: "incisor" },
  { number: "E", nameKey: "centralIncisor", type: "incisor" },
  { number: "F", nameKey: "centralIncisor", type: "incisor" },
  { number: "G", nameKey: "lateralIncisor", type: "incisor" },
  { number: "H", nameKey: "cuspid", type: "canine" },
  { number: "I", nameKey: "firstMolar", type: "molar" },
  { number: "J", nameKey: "secondMolar", type: "molar" }
];

const CHILD_BOTTOM_TOOTH_CHART = [
  { number: "T", nameKey: "secondMolar", type: "molar" },
  { number: "S", nameKey: "firstMolar", type: "molar" },
  { number: "R", nameKey: "cuspid", type: "canine" },
  { number: "Q", nameKey: "lateralIncisor", type: "incisor" },
  { number: "P", nameKey: "centralIncisor", type: "incisor" },
  { number: "O", nameKey: "centralIncisor", type: "incisor" },
  { number: "N", nameKey: "lateralIncisor", type: "incisor" },
  { number: "M", nameKey: "cuspid", type: "canine" },
  { number: "L", nameKey: "firstMolar", type: "molar" },
  { number: "K", nameKey: "secondMolar", type: "molar" }
];
const SEGMENT_LABEL_KEYS = {
  "Front Top Left": "brushing.segments.frontTopLeft",
  "Front Top Right": "brushing.segments.frontTopRight",
  "Back Top Right": "brushing.segments.backTopRight",
  "Back Top Left": "brushing.segments.backTopLeft",
  "Front Bottom Left": "brushing.segments.frontBottomLeft",
  "Front Bottom Right": "brushing.segments.frontBottomRight",
  "Back Bottom Right": "brushing.segments.backBottomRight",
  "Back Bottom Left": "brushing.segments.backBottomLeft"
};

const AGE_HYGIENE_COACHING = {
  manual: {
    infant: [
      { do: "Do: Use tiny gentle circles with caregiver help.", avoid: "Avoid: Hard scrubbing on gums." },
      { do: "Do: Brush the gumline softly.", avoid: "Avoid: Skipping the back teeth." },
      { do: "Do: Keep the brush angled at 45 degrees.", avoid: "Avoid: Sharing toothbrushes." }
    ],
    toddler: [
      { do: "Do: Count slow circles on each tooth.", avoid: "Avoid: Biting or chewing the brush." },
      { do: "Do: Clean front and back surfaces.", avoid: "Avoid: Rushing only the front teeth." },
      { do: "Do: Spit and rinse after brushing.", avoid: "Avoid: Swallowing toothpaste foam." }
    ],
    primary: [
      { do: "Do: Use a pea-size toothpaste amount.", avoid: "Avoid: Fast side-to-side scrubbing." },
      { do: "Do: Follow the full top and bottom route.", avoid: "Avoid: Missing the inner surfaces." },
      { do: "Do: Brush your tongue at the end.", avoid: "Avoid: Pressing too hard on enamel." }
    ],
    mixed: [
      { do: "Do: Keep gentle pressure at the gumline.", avoid: "Avoid: Scrubbing with a flat angle." },
      { do: "Do: Track each surface before moving on.", avoid: "Avoid: Skipping erupting molars." },
      { do: "Do: Replace your brush every 3 months.", avoid: "Avoid: Using frayed bristles." }
    ],
    adult: [
      { do: "Do: Keep short, controlled circles.", avoid: "Avoid: Over-brushing one hot spot." },
      { do: "Do: Finish both inner and outer rows.", avoid: "Avoid: Ignoring back molars." },
      { do: "Do: Let bristles do the work gently.", avoid: "Avoid: Heavy pressure near gums." }
    ]
  },
  electric: {
    infant: [
      { do: "Do: Place and pause on each surface.", avoid: "Avoid: Dragging the head across gums." },
      { do: "Do: Lift then place at each next tooth.", avoid: "Avoid: Sliding tooth-to-tooth quickly." },
      { do: "Do: Keep very light pressure.", avoid: "Avoid: Pressing hard with the motor on." }
    ],
    toddler: [
      { do: "Do: Let the brush do the motion for you.", avoid: "Avoid: Scrubbing like a manual brush." },
      { do: "Do: Lift and place between each tooth.", avoid: "Avoid: Sliding over contact points." },
      { do: "Do: Pause 1 to 2 seconds per surface.", avoid: "Avoid: Rushing past inner surfaces." }
    ],
    primary: [
      { do: "Do: Hold the head still, then move on.", avoid: "Avoid: Side-to-side wrist scrubbing." },
      { do: "Do: Lift before each position switch.", avoid: "Avoid: Sweeping continuously across rows." },
      { do: "Do: Keep the gumline angle steady.", avoid: "Avoid: Pressing until bristles flatten." }
    ],
    mixed: [
      { do: "Do: Guide slowly tooth-by-tooth.", avoid: "Avoid: Sliding over several teeth at once." },
      { do: "Do: Lift and reseat at each contact point.", avoid: "Avoid: Continuous dragging across enamel." },
      { do: "Do: Use timer beats for each area.", avoid: "Avoid: Overworking only front teeth." }
    ],
    adult: [
      { do: "Do: Place, pause, lift, then reposition.", avoid: "Avoid: Scrub-sliding across the arch." },
      { do: "Do: Keep gentle pressure at 45 degrees.", avoid: "Avoid: Pressing hard into the gumline." },
      { do: "Do: Treat each surface as a separate pass.", avoid: "Avoid: One-pass sweeping over all surfaces." }
    ]
  }
};

function getLabelSide(label) {
  if (!label) {
    return null;
  }

  return label.includes("Left") ? "left" : label.includes("Right") ? "right" : null;
}

function getLabelJaw(label) {
  if (!label) {
    return null;
  }

  return label.includes("Top") ? "top" : label.includes("Bottom") ? "bottom" : null;
}

function getSegmentLabel(t, label) {
  return t(SEGMENT_LABEL_KEYS[label] || label);
}

function formatMinutes(totalSeconds) {
  const safeSeconds = Math.max(0, Math.round(Number(totalSeconds || 120)));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;

  if (seconds === 0) {
    return String(minutes);
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function selectVisibleToothChart(chart, count) {
  const safeCount = Math.max(0, Math.min(chart.length, count));
  const start = Math.floor((chart.length - safeCount) / 2);
  return chart.slice(start, start + safeCount);
}

function getToothLabel(t, tooth) {
  if (!tooth) {
    return "";
  }

  return t("brushing.toothChart.label", {
    number: tooth.number,
    name: t(`brushing.toothChart.names.${tooth.nameKey}`)
  });
}

function clampNumber(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function splitMessageIntoLines(message, maxLineLength = 24, maxLines = 3) {
  const words = String(message || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) {
    return [];
  }

  const lines = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;

    if (next.length <= maxLineLength) {
      current = next;
      continue;
    }

    if (current) {
      lines.push(current);
      current = word;
    } else {
      lines.push(word.slice(0, maxLineLength));
      current = word.slice(maxLineLength);
    }

    if (lines.length >= maxLines) {
      break;
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  }

  return lines.slice(0, maxLines);
}

function formatTenths(seconds) {
  return Math.max(0, seconds).toFixed(1);
}

const ROW_CELEBRATION_DURATION_MS = 3800;
const TOTAL_BRUSH_ROWS = 4;
const HYGIENIST_FOCUS_WEIGHT = 1.5;
const HYGIENIST_FOCUS_COLOR = "#F4A261";
const HYGIENIST_SURFACE_MODES = ["none", "front", "back", "both"];
function buildFocusToothKey(jaw, mapIndex) {
  return `${jaw}:${mapIndex}`;
}

function normalizeHygienistSurfaceMode(mode) {
  return HYGIENIST_SURFACE_MODES.includes(mode) ? mode : "none";
}

function doesModeCoverSurface(mode, surface) {
  const normalizedMode = normalizeHygienistSurfaceMode(mode);
  return normalizedMode === "both" || normalizedMode === surface;
}

function getHygienistModeLabel(mode) {
  const normalizedMode = normalizeHygienistSurfaceMode(mode);
  if (normalizedMode === "front") {
    return "Outside";
  }

  if (normalizedMode === "back") {
    return "Inside";
  }

  if (normalizedMode === "both") {
    return "Both";
  }

  return "";
}

function getRowNumberFromLabel(label) {
  if (!label) {
    return null;
  }

  if (label.includes("Front Top")) {
    return 1;
  }

  if (label.includes("Back Top")) {
    return 2;
  }

  if (label.includes("Front Bottom")) {
    return 3;
  }

  if (label.includes("Back Bottom")) {
    return 4;
  }

  return null;
}

function getRowSurfaceTarget(rowNumber) {
  if (rowNumber === 1) {
    return { jaw: "top", surface: "front" };
  }

  if (rowNumber === 2) {
    return { jaw: "top", surface: "back" };
  }

  if (rowNumber === 3) {
    return { jaw: "bottom", surface: "front" };
  }

  if (rowNumber === 4) {
    return { jaw: "bottom", surface: "back" };
  }

  return null;
}

function getRippleDirectionFromLabel(label) {
  if (!label) {
    return "ltr";
  }

  return label.includes("Left") ? "rtl" : "ltr";
}

function getRowRippleDelayMs(x, direction) {
  const normalizedX = clampNumber((Number(x) - 32) / 296, 0, 1);
  const sweepProgress = direction === "rtl" ? 1 - normalizedX : normalizedX;
  return Math.round(sweepProgress * 760);
}

function detectLowPerformanceCelebrationMode() {
  if (typeof navigator === "undefined") {
    return false;
  }

  const cores = Number(navigator.hardwareConcurrency || 0);
  const memory = Number(navigator.deviceMemory || 0);
  return (Number.isFinite(cores) && cores > 0 && cores <= 4) || (Number.isFinite(memory) && memory > 0 && memory <= 2);
}

function drawCascadeTooth(ctx, x, y, size, alpha) {
  const scale = size / 18;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.bezierCurveTo(6, -9, 9, -4, 8, 1);
  ctx.bezierCurveTo(8, 6, 4, 9, 2, 9);
  ctx.bezierCurveTo(1, 9, 0, 7, 0, 5);
  ctx.bezierCurveTo(0, 7, -1, 9, -2, 9);
  ctx.bezierCurveTo(-4, 9, -8, 6, -8, 1);
  ctx.bezierCurveTo(-9, -4, -6, -9, 0, -9);
  ctx.closePath();
  ctx.fillStyle = `rgba(197, 224, 255, ${alpha})`;
  ctx.strokeStyle = `rgba(90, 151, 232, ${Math.min(0.52, alpha * 1.1)})`;
  ctx.lineWidth = 1.3;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function RowCelebrationCascade({ celebration, reducedMotion, lowPerformanceMode }) {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);

  useEffect(() => {
    return () => {
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    if (frameRef.current) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }

    const width = Math.max(1, canvas.clientWidth || 360);
    const height = Math.max(1, canvas.clientHeight || 420);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);

    if (!celebration || reducedMotion) {
      return;
    }

    const particleCount = lowPerformanceMode ? 7 : 12;
    const particles = Array.from({ length: particleCount }, () => {
      const size = 8 + Math.random() * 6;
      const speed = lowPerformanceMode ? 0.06 + Math.random() * 0.05 : 0.08 + Math.random() * 0.08;
      return {
        x: width * (0.08 + Math.random() * 0.84),
        yStart: -size - Math.random() * height * 0.2,
        drift: (Math.random() - 0.5) * 14,
        sway: 8 + Math.random() * 10,
        swaySpeed: 0.003 + Math.random() * 0.004,
        speed,
        size,
        alpha: 0.14 + Math.random() * 0.18
      };
    });

    const startTime = performance.now();
    const durationMs = Number(celebration.durationMs || ROW_CELEBRATION_DURATION_MS);

    const paintFrame = (timestamp) => {
      const elapsedMs = timestamp - startTime;
      const progress = clampNumber(elapsedMs / durationMs, 0, 1);
      context.clearRect(0, 0, width, height);

      for (const particle of particles) {
        const travelY = particle.yStart + particle.speed * elapsedMs;
        const waveX = Math.sin(elapsedMs * particle.swaySpeed + particle.x * 0.02) * particle.sway;
        const x = particle.x + particle.drift * progress + waveX;
        const y = travelY;
        const fadeProgress = clampNumber(progress * 1.18, 0, 1);
        const lowerFade = clampNumber((y - height * 0.55) / (height * 0.5), 0, 1);
        const alpha = particle.alpha * (1 - fadeProgress) * (1 - lowerFade * 0.9);

        if (alpha > 0.015 && y < height * 1.02) {
          drawCascadeTooth(context, x, y, particle.size, alpha);
        }
      }

      if (elapsedMs < durationMs) {
        frameRef.current = window.requestAnimationFrame(paintFrame);
      } else {
        context.clearRect(0, 0, width, height);
      }
    };

    frameRef.current = window.requestAnimationFrame(paintFrame);

    return () => {
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
      context.clearRect(0, 0, width, height);
    };
  }, [celebration, reducedMotion, lowPerformanceMode]);

  return <canvas className={`row-celebration-cascade${celebration ? " active" : ""}`} ref={canvasRef} aria-hidden="true" />;
}

function BrushingGuide({ timer, brushingPhase, values, bpmData, selectedBpm, isMobile, brushingMusicElapsedSeconds, startCountdownRemainingMs = 0, rotatingStartCueMs = 1000, sessionStartSegmentKey = null, brushingHand, showStartingHandCue = false, brushType = "manual", hideIntro = false, onCueChange, completionMessage = "", brushControlCue, primaryBrushActionLabel, onPrimaryBrushAction, onRestartBrushing, rotatingStartEnabled = false, onRotatingStartEnabledChange, onRotatingStartInfoClick, extendEnabled = false, onExtendEnabledChange, onExtendInfoClick, brainChallengeEnabled = false, onBrainChallengeEnabledChange, onBrainChallengeInfoClick, sessionTotalSeconds, ageUiProfile, embedded = false, isFlossing = false, flossSecondsPerEdge = 3, enableHygienistFocus = false, hygienistFocusModes = null, onHygienistFocusModesChange = null }) {
  const resetHoldTimerRef = useRef(null);
  const resetHoldTriggeredRef = useRef(false);
  const RESET_HOLD_MS = 700;
  const { t } = useTranslation();
  const baseSeconds = Number(bpmData?.totalBrushingSeconds || 120);
  const totalSeconds = Number(sessionTotalSeconds || baseSeconds);
  const topTeeth = Number(values?.top ?? 16);
  const bottomTeeth = Number(values?.bottom ?? 16);
  const mapCenter = { x: 180, y: 214 };
  const useChildToothChart = topTeeth <= 10 && bottomTeeth <= 10 && topTeeth + bottomTeeth <= 20;
  const topToothChart = selectVisibleToothChart(useChildToothChart ? CHILD_TOP_TOOTH_CHART : ADULT_TOP_TOOTH_CHART, topTeeth);
  const bottomToothChart = selectVisibleToothChart(useChildToothChart ? CHILD_BOTTOM_TOOTH_CHART : ADULT_BOTTOM_TOOTH_CHART, bottomTeeth);
  const totalTeeth = topTeeth + bottomTeeth;
  const expectedToothActions = totalTeeth * 2;
  const hasAlignedBpmSnapshot = Number(bpmData?.totalTeeth) === totalTeeth && Number.isFinite(Number(bpmData?.secondsPerTooth));
  const fallbackSecondsPerTooth = totalSeconds / Math.max(1, expectedToothActions);
  const toothDurationSeconds = isFlossing ? flossSecondsPerEdge : hasAlignedBpmSnapshot ? Number(bpmData.secondsPerTooth) : fallbackSecondsPerTooth;
  const timingSourceLabel = isFlossing ? "floss-edge-setting" : hasAlignedBpmSnapshot ? "snapshot" : "live-fallback";
  const fallbackBpm = bpmData?.searchBpm || bpmData?.musicBpm || bpmData?.baseBpm || bpmData?.rawBpm;
  const guideBpm = Number(selectedBpm) > 0 ? Number(selectedBpm) : Number(fallbackBpm);
  const showTimingDebug = import.meta.env.DEV;
  const [showCompletionFlash, setShowCompletionFlash] = useState(false);
  const [rowCelebration, setRowCelebration] = useState(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [focusEditorTooth, setFocusEditorTooth] = useState(null);
  const [pendingFocusMode, setPendingFocusMode] = useState("none");
  const completionTonePlayedRef = useRef(false);
  const audioContextRef = useRef(null);
  const celebrationTimerRef = useRef(0);
  const lastCelebratedTransitionRef = useRef("");
  const transitionBufferSeconds = Number(bpmData?.transitionBufferSeconds || 1);
  const segments = useMemo(() => {
    const brushingSegments = buildSegments(topTeeth, bottomTeeth, sessionStartSegmentKey, { brushingHand, brushType });
    return isFlossing ? buildFlossingSegments(brushingSegments) : brushingSegments;
  }, [bottomTeeth, brushType, brushingHand, isFlossing, sessionStartSegmentKey, topTeeth]);
  // A tooth receives extra care only when it was explicitly selected.
  // Do not recreate an individual's former hygienist recommendations.
  const focusSurfaceModes = useMemo(
    () => enableHygienistFocus ? buildFocusSurfaceModeMapFromSelector(hygienistFocusModes) : new Map(),
    [enableHygienistFocus, hygienistFocusModes]
  );
  const focusToothSet = useMemo(() => new Set(focusSurfaceModes.keys()), [focusSurfaceModes]);
  const timeline = useMemo(
    () => buildBrushingSessionTimeline({
      segments,
      secondsPerTooth: toothDurationSeconds,
      transitionBufferSeconds,
      baseDurationSeconds: baseSeconds,
      beatsPerMinute: guideBpm,
      focusModes: focusSurfaceModes,
      extendEnabled: extendEnabled && enableHygienistFocus,
      focusWeight: HYGIENIST_FOCUS_WEIGHT,
      flossing: isFlossing
    }),
    [baseSeconds, enableHygienistFocus, extendEnabled, focusSurfaceModes, guideBpm, isFlossing, segments, toothDurationSeconds, transitionBufferSeconds]
  );
  const toothEntries = timeline.filter((entry) => entry.type === "tooth");
  const isPaused = brushingPhase === "paused";
  const hasActiveBrushTimeline = brushingPhase === "running" || isPaused || timer.running;
  const elapsedSeconds = brushingPhase === "complete"
    ? totalSeconds
    : hasActiveBrushTimeline
      ? Math.min(totalSeconds, Math.max(0, Number(brushingMusicElapsedSeconds) || 0))
      : 0;
  const completedToothEntries = toothEntries.filter((entry) => entry.endsAt <= elapsedSeconds).length;
  // Begin the second visual brushing pass with its three-second starting cue.
  const extendPassStart = timeline.find((entry) => entry.pass === "extend")?.startsAt;
  const extendPassStarted = hasActiveBrushTimeline && extendPassStart !== undefined && elapsedSeconds >= extendPassStart;
  const activeEntry = hasActiveBrushTimeline ? getActiveTimelineEntry(timeline, elapsedSeconds) : null;
  const activeToothEntry = activeEntry?.type === "tooth" ? activeEntry : null;
  const isExtendPass = activeToothEntry?.pass === "extend";
  const isExtendMove = activeEntry?.type === "transition" && activeEntry.pass === "extend";
  const focusStartCue = isExtendMove && activeEntry.transitionCue === "extendStart";
  const focusJawCue = isExtendMove && activeEntry.transitionCue === "extendJaw";
  const showExtendPositionCue = focusStartCue || focusJawCue;
  // Show seconds only for the initial Extra Care positioning, never for later brush moves.
  const focusCueSeconds = focusStartCue ? Math.max(1, Math.ceil(activeEntry.endsAt - elapsedSeconds)) : 0;
  const activeToothPulseMs = getActiveToothPulseMs(guideBpm) * (activeToothEntry?.weight || 1);
  const activeToothProgress = activeToothEntry
    ? clampNumber((elapsedSeconds - activeToothEntry.startsAt) / Math.max(0.001, activeToothEntry.endsAt - activeToothEntry.startsAt), 0, 1)
    : 0;
  const progress = brushingPhase === "complete"
    ? 100
    : toothEntries.length > 0
      ? Math.min(100, ((completedToothEntries + activeToothProgress) / toothEntries.length) * 100)
      : 0;
  const orientationLabel = activeEntry?.type === "transition" ? activeEntry.toLabel : activeToothEntry?.label;
  const activeSide = getLabelSide(orientationLabel);
  const activeJaw = getLabelJaw(orientationLabel);
  const nextMoveSeconds = activeEntry ? Math.max(1, Math.ceil(activeEntry.endsAt - elapsedSeconds)) : null;
  const agePhase = useMemo(() => {
    const total = topTeeth + bottomTeeth;
    if (total <= 4) return "infant";
    if (total <= 12) return "toddler";
    if (total <= 20) return "primary";
    if (total <= 28) return "mixed";
    return "adult";
  }, [topTeeth, bottomTeeth]);
  const tips = useMemo(() => getBrushTechniqueTips(brushType, ageUiProfile?.phase || agePhase), [agePhase, ageUiProfile?.phase, brushType]);
  const tipIndex = Math.floor(Math.max(0, elapsedSeconds) / 18) % Math.max(1, tips.length);
  const activeTip = brushingPhase === "running" ? (tips[tipIndex] || "") : "";
  const lowPerformanceCelebrationMode = useMemo(() => detectLowPerformanceCelebrationMode(), []);
  const celebrationSurfaceTarget = useMemo(() => getRowSurfaceTarget(rowCelebration?.rowNumber), [rowCelebration?.rowNumber]);

  const triggerRowCompletionCelebration = useCallback((rowNumber, options = {}) => {
    const safeRow = Number(rowNumber);
    if (!Number.isFinite(safeRow) || safeRow < 1 || safeRow >= TOTAL_BRUSH_ROWS || reducedMotion) {
      return;
    }

    const direction = options.direction === "rtl" ? "rtl" : "ltr";
    const celebrationId = `${safeRow}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setRowCelebration({
      id: celebrationId,
      rowNumber: safeRow,
      direction,
      durationMs: ROW_CELEBRATION_DURATION_MS,
      theme: options.theme || "classic"
    });

    if (celebrationTimerRef.current) {
      window.clearTimeout(celebrationTimerRef.current);
    }

    celebrationTimerRef.current = window.setTimeout(() => {
      setRowCelebration((current) => (current?.id === celebrationId ? null : current));
    }, ROW_CELEBRATION_DURATION_MS);
  }, [reducedMotion]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const applyMotionPreference = () => {
      setReducedMotion(Boolean(mediaQuery.matches));
    };

    applyMotionPreference();
    mediaQuery.addEventListener("change", applyMotionPreference);

    return () => {
      mediaQuery.removeEventListener("change", applyMotionPreference);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioContextRef.current && typeof audioContextRef.current.close === "function") {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (brushingPhase === "idle" || brushingPhase === "countdown" || brushingPhase === "awaitingPlayback") {
      lastCelebratedTransitionRef.current = "";
      setRowCelebration(null);
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    }
  }, [brushingPhase]);

  useEffect(() => {
    if (reducedMotion || activeEntry?.type !== "transition" || activeEntry.pass === "extend") {
      return;
    }

    const transitionKey = String(activeEntry.key || `${activeEntry.fromLabel}-${activeEntry.toLabel}-${activeEntry.startsAt}-${activeEntry.endsAt}`);
    if (lastCelebratedTransitionRef.current === transitionKey) {
      return;
    }

    lastCelebratedTransitionRef.current = transitionKey;
    const completedRow = getRowNumberFromLabel(activeEntry.fromLabel);
    const nextRow = getRowNumberFromLabel(activeEntry.toLabel);
    if (!completedRow || !nextRow || completedRow === nextRow || completedRow >= TOTAL_BRUSH_ROWS) {
      return;
    }

    triggerRowCompletionCelebration(completedRow, {
      direction: getRippleDirectionFromLabel(activeEntry.fromLabel)
    });
  }, [activeEntry, reducedMotion, triggerRowCompletionCelebration]);

  useEffect(() => {
    if (brushingPhase !== "complete") {
      setShowCompletionFlash(false);
      completionTonePlayedRef.current = false;
      return;
    }

    setShowCompletionFlash(true);

    if (!completionTonePlayedRef.current && typeof window !== "undefined") {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;

      if (AudioContextClass) {
        try {
          const audioContext = audioContextRef.current || new AudioContextClass();
          audioContextRef.current = audioContext;

          const startTone = () => {
            const now = audioContext.currentTime;
            const pulseSpacingSeconds = 0.26;
            const pulseDurationSeconds = 0.2;
            const pulseFrequencies = [1174.66, 1318.51, 1567.98];

            pulseFrequencies.forEach((frequency, index) => {
              const pulseStart = now + index * pulseSpacingSeconds;
              const oscillator = audioContext.createOscillator();
              const gainNode = audioContext.createGain();

              oscillator.type = "square";
              oscillator.frequency.setValueAtTime(frequency, pulseStart);

              gainNode.gain.setValueAtTime(0.0001, pulseStart);
              gainNode.gain.exponentialRampToValueAtTime(0.48, pulseStart + 0.02);
              gainNode.gain.exponentialRampToValueAtTime(0.24, pulseStart + 0.11);
              gainNode.gain.exponentialRampToValueAtTime(0.0001, pulseStart + pulseDurationSeconds);

              oscillator.connect(gainNode);
              gainNode.connect(audioContext.destination);
              oscillator.start(pulseStart);
              oscillator.stop(pulseStart + pulseDurationSeconds + 0.02);
            });
          };

          if (audioContext.state === "suspended") {
            audioContext.resume().then(startTone).catch(() => {});
          } else {
            startTone();
          }

          completionTonePlayedRef.current = true;
        } catch {
          completionTonePlayedRef.current = true;
        }
      }
    }

    const completionFlashTimer = window.setTimeout(() => {
      setShowCompletionFlash(false);
    }, 2400);

    return () => {
      window.clearTimeout(completionFlashTimer);
    };
  }, [brushingPhase]);

  useEffect(() => {
    if (!onCueChange) {
      return;
    }

    if (brushingPhase === "countdown") {
      onCueChange({
        kind: "countdown",
        title: t("brushing.cue.countdownTitle"),
        detail: t("brushing.cue.countdownDetail", { seconds: formatTenths(startCountdownRemainingMs / 1000) })
      });
      return;
    }

    if (brushingPhase === "complete") {
      onCueChange({
        kind: "complete",
        title: t("brushing.cue.completeTitle"),
        detail: ""
      });
      return;
    }

    if (brushingPhase === "paused") {
      onCueChange({
        kind: "paused",
        title: t("brushing.cue.pausedTitle"),
        detail: t("brushing.cue.pausedDetail")
      });
      return;
    }

    if (brushingPhase === "awaitingPlayback") {
      onCueChange({
        kind: "awaitingPlayback",
        title: t("brushing.cue.awaitingPlaybackTitle"),
        detail: t("brushing.cue.awaitingPlaybackDetail")
      });
      return;
    }

    if (!timer.running) {
      onCueChange({
        kind: "ready",
        title: t("brushing.cue.readyTitle"),
        detail: t("brushing.cue.readyDetail", { hand: t(`common.hands.${brushingHand}`) })
      });
      return;
    }

    if (activeEntry?.type === "transition") {
      if (isFlossing) {
        onCueChange({
          kind: "transition",
          title: activeEntry.fromLabel.includes("Top") !== activeEntry.toLabel.includes("Top") ? "Switch jaws" : "Reposition floss",
          detail: activeEntry.toLabel
        });
        return;
      }
      if (activeEntry.pass === "extend") {
        const jawName = activeEntry.toJaw === "top" ? "Top" : "Bottom";
        const surfaceName = isFlossing ? "Contact" : activeEntry.toSurface === "front" ? "Outside" : "Inside";
        const toothNumber = activeEntry.toMapIndex + 1;
        onCueChange({
          kind: "transition",
          title: focusStartCue ? "Extend · Find your starting tooth" : focusJawCue ? "Extend · Switch jaws" : activeEntry.transitionCue === "extendSurface" ? "Extend · Flip brush" : "Extend · Move your brush",
          detail: `${jawName} · ${surfaceName} · tooth ${toothNumber}${focusStartCue ? ` — ${nextMoveSeconds}s to start` : ""}`
        });
        return;
      }
      if (activeEntry.transitionCue === "switchHand") {
        onCueChange({
          kind: "side-switch",
          title: t("brushing.cue.switchHandTitle"),
          detail: t("brushing.cue.switchHandDetail", {
            hand: t(`common.hands.${brushingHand}`)
          })
        });
        return;
      }

      if (activeEntry.transitionCue === "rotate") {
        onCueChange({
          kind: "transition",
          title: t("brushing.cue.rotateTitle"),
          detail: t("brushing.cue.rotateDetail")
        });
        return;
      }

      const fromRight = activeEntry.fromLabel.includes("Right");
      const toRight = activeEntry.toLabel.includes("Right");
      const fromTop = activeEntry.fromLabel.includes("Top");
      const toTop = activeEntry.toLabel.includes("Top");

      if (fromTop !== toTop) {
        onCueChange({
          kind: "halfway",
          title: t("brushing.cue.halfwayTitle"),
          detail: t("brushing.cue.halfwayDetail", {
            fromJaw: t(`brushing.jaw.${fromTop ? "top" : "bottom"}`),
            toJaw: t(`brushing.jaw.${toTop ? "top" : "bottom"}`),
            hand: t(`common.hands.${brushingHand}`)
          })
        });
        return;
      }

      if (fromRight !== toRight) {
        onCueChange({
          kind: "side-switch",
          title: t("brushing.cue.sideSwitchTitle"),
          detail: t("brushing.cue.sideSwitchDetail", {
            fromSide: t(`brushing.side.${fromRight ? "right" : "left"}`),
            toSide: t(`brushing.side.${toRight ? "right" : "left"}`),
            hand: t(`common.hands.${brushingHand}`)
          })
        });
        return;
      }

      onCueChange({
        kind: "transition",
        title: t("brushing.cue.transitionTitle"),
        detail: t("brushing.cue.transitionDetail", {
          fromLabel: getSegmentLabel(t, activeEntry.fromLabel),
          toLabel: getSegmentLabel(t, activeEntry.toLabel),
          seconds: nextMoveSeconds
        })
      });
      return;
    }

    if (activeToothEntry) {
      onCueChange({
        kind: "brushing",
        title: `${isExtendPass ? "Extend · " : ""}${t("brushing.cue.activeTitle", { label: getSegmentLabel(t, activeToothEntry.label) })}`,
        detail: t("brushing.cue.activeDetail", {
          position: activeToothEntry.segmentPosition,
          size: activeToothEntry.segmentSize,
          hand: t(`common.hands.${brushingHand}`),
          seconds: nextMoveSeconds
        })
      });
      return;
    }

    onCueChange(null);
  }, [activeEntry, activeToothEntry, brushingHand, brushingPhase, focusJawCue, focusStartCue, isExtendPass, isFlossing, nextMoveSeconds, onCueChange, startCountdownRemainingMs, t, timer.running]);

  const topPoints = createJawToothLayout({ chart: topToothChart, jaw: "top", child: useChildToothChart, mapCenter });
  const bottomPoints = createJawToothLayout({ chart: bottomToothChart, jaw: "bottom", child: useChildToothChart, mapCenter });
  const activeFocusMode = useMemo(() => {
    if (!enableHygienistFocus || !activeToothEntry) {
      return null;
    }

    const surfaceMode = normalizeHygienistSurfaceMode(
      focusSurfaceModes.get(buildFocusToothKey(activeToothEntry.jaw, activeToothEntry.mapIndex))
    );
    if (!doesModeCoverSurface(surfaceMode, activeToothEntry.surface)) {
      return null;
    }

    return surfaceMode;
  }, [activeToothEntry, enableHygienistFocus, focusSurfaceModes]);

  const activeFocusBadgePoint = useMemo(() => {
    if (!activeFocusMode || !activeToothEntry) {
      return null;
    }

    const pointSet = activeToothEntry.jaw === "top" ? topPoints : bottomPoints;
    return pointSet[activeToothEntry.mapIndex] || null;
  }, [activeFocusMode, activeToothEntry, topPoints, bottomPoints]);

  function renderExtraCareBadge(point, mode) {
    if (!point) {
      return null;
    }

    const modeLabel = getHygienistModeLabel(mode);
    const badgeText = modeLabel ? `Extra Care: ${modeLabel}` : "Extra Care";
    const badgeWidth = Math.max(68, Math.min(122, Math.round(badgeText.length * 4.8 + 20)));
    const badgeHalfWidth = badgeWidth / 2;
    const badgeY = point.y + (point.y < mapCenter.y ? -24 : 24);

    return (
      <g className="extra-care-badge" transform={`translate(${point.x} ${badgeY})`}>
        <rect x={-badgeHalfWidth} y="-10" width={badgeWidth} height="20" rx="10" />
        <text x="0" y="4" textAnchor="middle">{badgeText}</text>
      </g>
    );
  }

  function getToothState(jaw, mapIndex) {
    if (brushingPhase === "complete") {
      return { frontDone: true, backDone: true, activeSurface: null };
    }

    const state = {
      frontDone: false,
      backDone: false,
      frontExtendPending: false,
      backExtendPending: false,
      activeSurface: null
    };

    if (!hasActiveBrushTimeline) {
      return state;
    }

    const front = getToothSurfaceVisualState({ timeline, elapsedSeconds, jaw, mapIndex, surface: "front", focusSurfaceModes, extendPassStarted });
    const back = getToothSurfaceVisualState({ timeline, elapsedSeconds, jaw, mapIndex, surface: "back", focusSurfaceModes, extendPassStarted });
    state.frontDone = front.brushed;
    state.backDone = back.brushed;
    state.frontExtendPending = front.extendPending;
    state.backExtendPending = back.extendPending;

    if (activeToothEntry?.jaw === jaw && activeToothEntry.mapIndex === mapIndex) {
      state.activeSurface = activeToothEntry.surface;
    }

    return state;
  }

  const countdownPreviewSegment = !isFlossing && brushingPhase === "countdown" && sessionStartSegmentKey
    ? segments[0]
    : null;
  const countdownStepMs = countdownPreviewSegment ? rotatingStartCueMs : 1000;
  const countdownNumber = Math.max(1, Math.ceil(startCountdownRemainingMs / countdownStepMs));
  const countdownNumberY = countdownPreviewSegment?.jaw === "top" ? 290 : 120;
  const countdownPath = countdownPreviewSegment?.mapIndices;
  const countdownStartIndex = countdownPath?.[0];
  const countdownSweepIndex = countdownPath && countdownNumber === 2 && !reducedMotion
    ? countdownPath[countdownPath.length - 1 - Math.floor(
        clampNumber((2 * countdownStepMs - startCountdownRemainingMs) / (0.8 * countdownStepMs), 0, 1) * (countdownPath.length - 1)
      )]
    : countdownStartIndex;
  const countdownSide = countdownPreviewSegment?.key.split("-").at(-1);
  const countdownPreviewLabel = countdownPreviewSegment && (
    countdownNumber === 3 ? t(`brushing.jaw.${countdownPreviewSegment.jaw}`)
      : countdownNumber === 2 ? t(`brushing.side.${countdownSide}`)
        : t(countdownPreviewSegment.surface === "front" ? "brushing.guide.startFrontTooth" : "brushing.guide.startInsideTooth")
  );
  const effectiveOrientationSide = countdownSide || activeSide;
  const effectiveOrientationJaw = countdownPreviewSegment?.jaw || activeJaw;
  const brushFacingDirection = effectiveOrientationSide
    ? brushingHand === "right"
      ? effectiveOrientationSide
      : effectiveOrientationSide === "left"
        ? "right"
        : "left"
    : null;
  const transitionFromSide = activeEntry?.type === "transition" ? getLabelSide(activeEntry.fromLabel) : null;
  const transitionToSide = activeEntry?.type === "transition" ? getLabelSide(activeEntry.toLabel) : null;
  const transitionFromJaw = activeEntry?.type === "transition" ? getLabelJaw(activeEntry.fromLabel) : null;
  const transitionToJaw = activeEntry?.type === "transition" ? getLabelJaw(activeEntry.toLabel) : null;
  const transitionMotionClass = activeEntry?.type === "transition"
    ? transitionFromSide && transitionToSide && transitionFromSide !== transitionToSide
      ? "transition-side-swap"
      : transitionFromJaw && transitionToJaw && transitionFromJaw !== transitionToJaw
        ? "transition-jaw-swap"
        : "transition-generic"
    : "";
  const transitionDirection = transitionFromSide && transitionToSide && transitionFromSide !== transitionToSide
    ? `${t(`brushing.side.${transitionFromSide}`)} -> ${t(`brushing.side.${transitionToSide}`)}`
    : transitionFromJaw && transitionToJaw && transitionFromJaw !== transitionToJaw
      ? `${t(`brushing.jaw.${transitionFromJaw}`)} -> ${t(`brushing.jaw.${transitionToJaw}`)}`
      : null;
  // Reuse the dotted starting-tooth indicator at the Extra Care start and
  // when switching jaws; ordinary tooth and face moves do not need it.
  const extendCuePoint = useMemo(() => {
    if (!showExtendPositionCue) return null;
    const points = activeEntry.toJaw === "top" ? topPoints : bottomPoints;
    const point = points[activeEntry.toMapIndex];
    if (!point) return null;
    return {
      x: point.x,
      y: point.y,
      labelY: activeEntry.toJaw === "top" ? mapCenter.y + 88 : mapCenter.y - 82,
      labelX: mapCenter.x
    };
  }, [activeEntry, bottomPoints, showExtendPositionCue, mapCenter.x, mapCenter.y, topPoints]);
  const extendCueLabel = isExtendMove
    ? `${activeEntry.toJaw === "top" ? "Top" : "Bottom"} · ${isFlossing ? "Contact" : activeEntry.toSurface === "front" ? "Outside" : "Inside"} · Tooth ${activeEntry.toMapIndex + 1}`
    : "";
  const fallbackTip = tips[tipIndex] || tips[0] || "";
  const isPreStartBrushPhase = brushingPhase === "idle" || brushingPhase === "awaitingPlayback";
  const centerTickerMessage = brushingPhase === "complete"
    ? completionMessage || t("brushing.guide.cleanShineLabel")
    : isPreStartBrushPhase
      ? "Tap tooth to start/stop. Hold to reset."
      : isExtendMove ? (focusStartCue ? `Extend start · ${focusCueSeconds}s` : focusJawCue ? "Switch jaws · Move brush" : activeEntry.transitionCue === "extendSurface" ? "Flip brush · Inside / outside" : "Move brush") : isExtendPass ? "Extend · Extra Care" : activeTip || fallbackTip || primaryBrushActionLabel;
  const centerTickerDetail = isExtendMove ? extendCueLabel : "";
  const showCenterTicker = brushingPhase === "running" || brushingPhase === "paused";
  const showBottomTicker = brushingPhase === "idle" || brushingPhase === "awaitingPlayback" || brushingPhase === "complete";
  const mapBrushDirectionClass = brushFacingDirection
    ? brushFacingDirection === "left"
      ? "facing-left"
      : "facing-right"
    : "";
  const brushActionGlyph = brushingPhase === "countdown"
    ? countdownPreviewSegment ? "❚❚" : String(countdownNumber)
    : brushingPhase === "complete"
      ? "■"
    : brushingPhase === "running" || brushingPhase === "awaitingPlayback"
      ? "❚❚"
      : "▶";
  const brushIndicatorJawClass = brushingPhase === "complete"
    ? ""
    : effectiveOrientationJaw
      ? `jaw-${effectiveOrientationJaw}`
      : "";
  const focusHintPositionClass = useMemo(() => {
    if (!enableHygienistFocus) {
      return "hint-top";
    }

    const activeJawForHint = activeToothEntry?.jaw || effectiveOrientationJaw || activeJaw;
    if (activeJawForHint === "top") {
      return "hint-bottom";
    }

    if (activeJawForHint === "bottom") {
      return "hint-top";
    }

    return "hint-top";
  }, [activeJaw, activeToothEntry?.jaw, effectiveOrientationJaw, enableHygienistFocus]);
  const showHygienistFocusHint = enableHygienistFocus && brushingPhase !== "complete";

  function clearResetHoldTimer() {
    if (resetHoldTimerRef.current) {
      clearTimeout(resetHoldTimerRef.current);
      resetHoldTimerRef.current = null;
    }
  }

  function handleBrushTriggerPointerDown() {
    clearResetHoldTimer();
    resetHoldTriggeredRef.current = false;
    resetHoldTimerRef.current = setTimeout(() => {
      resetHoldTriggeredRef.current = true;
      onRestartBrushing?.();
    }, RESET_HOLD_MS);
  }

  function handleBrushTriggerPointerUp() {
    clearResetHoldTimer();
    if (!resetHoldTriggeredRef.current) {
      onPrimaryBrushAction?.();
    }
    resetHoldTriggeredRef.current = false;
  }

  function handleBrushTriggerPointerCancel() {
    clearResetHoldTimer();
    resetHoldTriggeredRef.current = false;
  }

  useEffect(() => {
    return () => {
      clearResetHoldTimer();
    };
  }, []);
  const activeAgePhase = ageUiProfile?.phase || agePhase;
  const coachingMode = brushType === "electric" ? "electric" : "manual";
  const coachingSet = AGE_HYGIENE_COACHING[coachingMode][activeAgePhase] || AGE_HYGIENE_COACHING[coachingMode].adult;
  const coachingIndex = Math.floor(Math.max(0, elapsedSeconds) / 14) % coachingSet.length;
  const activeCoaching = coachingSet[coachingIndex] || coachingSet[0];
  const showElectricLiftCue = brushType === "electric" && activeEntry?.type === "transition" && !isExtendMove;
  function renderFocusEditorContext() {
      const jaw = focusEditorTooth?.jaw === "bottom" ? "bottom" : "top";
      const chart = jaw === "top" ? topToothChart : bottomToothChart;
      const selectedIndex = Number(focusEditorTooth?.mapIndex);
      const width = 300;
      const centerX = width / 2;
      const spacing = chart.length > 1 ? 238 / (chart.length - 1) : 0;

      return (
        <div className="brush-focus-context" aria-label={`${jaw === "top" ? "Top" : "Bottom"} jaw context, tooth ${selectedIndex + 1} selected`}>
          <div className="brush-focus-context-label">
            <span>{jaw === "top" ? "Top jaw" : "Bottom jaw"}</span>
            <strong>Tooth {selectedIndex + 1} of {chart.length}</strong>
          </div>
          <svg viewBox="0 0 300 76" role="img" aria-hidden="true">
            <path
              className="brush-focus-context-arch"
              d={jaw === "top" ? "M31 48 Q150 2 269 48" : "M31 28 Q150 74 269 28"}
            />
            {chart.map((_, index) => {
              const x = 31 + index * spacing;
              const y = jaw === "top" ? 42 - Math.sin((index / Math.max(1, chart.length - 1)) * Math.PI) * 16 : 34 + Math.sin((index / Math.max(1, chart.length - 1)) * Math.PI) * 16;
              const selected = index === selectedIndex;

              return (
                <g key={`${jaw}-context-${index}`} transform={`translate(${x} ${y})`}>
                  {selected && <circle className="brush-focus-context-marker" r="10" />}
                  <rect className={`brush-focus-context-tooth${selected ? " selected" : ""}`} x="-5" y="-7" width="10" height="14" rx="4" />
                </g>
              );
            })}
          </svg>
        </div>
      );
    }

    function renderTooth(point, jaw, meta, mapIndex) {
      const state = getToothState(jaw, mapIndex);
      const activeSurface = state.activeSurface;
      const toothId = `${jaw}-${mapIndex + 1}`;
      const toothShape = TOOTH_SHAPES[meta?.type || "molar"];
      const toothLabel = getToothLabel(t, meta);
      const isActiveTooth = activeToothEntry?.jaw === jaw && activeToothEntry.mapIndex === mapIndex;
      const focusSurfaceMode = normalizeHygienistSurfaceMode(focusSurfaceModes.get(buildFocusToothKey(jaw, mapIndex)));
      const isFocusTooth = enableHygienistFocus && focusSurfaceMode !== "none";
      const rippleDelayMs = rowCelebration ? getRowRippleDelayMs(point.x, rowCelebration.direction) : 0;
      const celebrateFrontSurface = Boolean(rowCelebration && celebrationSurfaceTarget?.jaw === jaw && celebrationSurfaceTarget?.surface === "front");
      const celebrateBackSurface = Boolean(rowCelebration && celebrationSurfaceTarget?.jaw === jaw && celebrationSurfaceTarget?.surface === "back");
      const isCountdownJaw = countdownPreviewSegment?.jaw === jaw;
      const countdownFlashesJaw = isCountdownJaw && countdownNumber === 3;
      const countdownHighlightsTooth = isCountdownJaw &&
        (countdownFlashesJaw || (countdownNumber === 2 && mapIndex === countdownSweepIndex));
      const countdownSurface = isCountdownJaw && countdownNumber === 1 && mapIndex === countdownStartIndex
        ? countdownPreviewSegment.surface
        : null;
      const countdownFlashClass = countdownFlashesJaw ? " countdown-jaw-flash" : "";
      const canEditFocus = enableHygienistFocus && Boolean(onHygienistFocusModesChange);

      function handleToothKeyDown(event) {
        if (event.key !== "Enter" && event.key !== " ") {
          return;
        }

        event.preventDefault();
        setFocusEditorTooth({ jaw, mapIndex, label: toothLabel });
        setPendingFocusMode(focusSurfaceMode);
      }

    return (
      <g
        key={toothId}
        transform={`translate(${point.x} ${point.y}) rotate(${point.rotationDeg ?? point.angleDeg - 90}) scale(${toothShape.scale * (point.layoutScale || 1)})`}
        className={`tooth-svg ${meta?.type || "molar"}${isActiveTooth ? " active-tooth" : ""}${isFocusTooth ? " focus-tooth focus-mode-" + focusSurfaceMode : ""}`}
        role={canEditFocus ? "button" : undefined}
        tabIndex={canEditFocus ? 0 : undefined}
        aria-label={canEditFocus ? `${toothLabel}, focus ${isFlossing ? ({ none: "None", front: "Left Side", back: "Right Side", both: "Both" }[focusSurfaceMode]) : getHygienistModeLabel(focusSurfaceMode) || "none"}` : undefined}
        onClick={canEditFocus ? () => {
          setFocusEditorTooth({ jaw, mapIndex, label: toothLabel });
          setPendingFocusMode(focusSurfaceMode);
        } : undefined}
        onKeyDown={canEditFocus ? handleToothKeyDown : undefined}
      >
        <title>{toothLabel}</title>
        <defs>
          <clipPath id={`${toothId}-back-surface`}>
            <rect x="-30" y="-30" width="60" height="30" />
          </clipPath>
          <clipPath id={`${toothId}-front-surface`}>
            <rect x="-30" y="-1" width="60" height="38" />
          </clipPath>
          {isFlossing && (
            <>
              <clipPath id={`${toothId}-left-half`}>
                <rect x="-30" y="-36" width="30" height="76" />
              </clipPath>
              <clipPath id={`${toothId}-right-half`}>
                <rect x="0" y="-36" width="30" height="76" />
              </clipPath>
              <clipPath id={`${toothId}-left-contact`}>
                <rect x="-30" y="-30" width="21" height="67" />
              </clipPath>
              <clipPath id={`${toothId}-right-contact`}>
                <rect x="9" y="-30" width="21" height="67" />
              </clipPath>
            </>
          )}
        </defs>
        <path className="tooth-body-base" d={toothShape.path} fill="url(#toothFill)" filter="url(#softShadow)" />
        {isFocusTooth && !isFlossing && focusSurfaceMode === "both" && (
          <path
            className={`tooth-focus-overlay tooth-focus-overlay-both${isActiveTooth ? " active-focus-overlay" : ""}`}
            d={toothShape.path}
            fill={HYGIENIST_FOCUS_COLOR}
          />
        )}
        {isFocusTooth && !isFlossing && focusSurfaceMode === "front" && (
          <path
            className={`tooth-focus-overlay tooth-focus-overlay-front${isActiveTooth ? " active-focus-overlay" : ""}`}
            d={toothShape.path}
            clipPath={`url(#${toothId}-front-surface)`}
            fill={HYGIENIST_FOCUS_COLOR}
          />
        )}
        {isFocusTooth && !isFlossing && focusSurfaceMode === "back" && (
          <path
            className={`tooth-focus-overlay tooth-focus-overlay-back${isActiveTooth ? " active-focus-overlay" : ""}`}
            d={toothShape.path}
            clipPath={`url(#${toothId}-back-surface)`}
            fill={HYGIENIST_FOCUS_COLOR}
          />
        )}
        {isFocusTooth && isFlossing && ["left", "right"].map((side) => {
          const selected = focusSurfaceMode === "both" || (jaw === "top"
            ? (side === "left" ? focusSurfaceMode === "back" : focusSurfaceMode === "front")
            : (side === "left" ? focusSurfaceMode === "front" : focusSurfaceMode === "back"));
          return selected ? (
            <path
              key={side}
              className={`tooth-focus-overlay tooth-focus-overlay-${side}${isActiveTooth ? " active-focus-overlay" : ""}`}
              d={toothShape.path}
              clipPath={`url(#${toothId}-${side}-contact)`}
              fill={HYGIENIST_FOCUS_COLOR}
            />
          ) : null;
        })}
        {!isFlossing && (
          <>
            <path
              className={`tooth-face back-face${state.backDone ? " clean" : ""}${state.backExtendPending ? " extend-pending" : ""}${activeSurface === "back" ? " active-surface" : ""}${countdownHighlightsTooth || countdownSurface === "back" ? " countdown-highlight" : ""}${countdownFlashClass}`}
              d={toothShape.path}
              clipPath={`url(#${toothId}-back-surface)`}
            />
            <path
              className={`tooth-face front-face${state.frontDone ? " clean" : ""}${state.frontExtendPending ? " extend-pending" : ""}${activeSurface === "front" ? " active-surface" : ""}${countdownHighlightsTooth || countdownSurface === "front" ? " countdown-highlight" : ""}${countdownFlashClass}`}
              d={toothShape.path}
              clipPath={`url(#${toothId}-front-surface)`}
            />
          </>
        )}
        {isFlossing && ["left", "right"].map((side) => {
          // The flossing timeline's front/back passes represent the left/right
          // contacts. Keep the established mirrored orientation for the top jaw.
          const surface = jaw === "top"
            ? (side === "left" ? "back" : "front")
            : (side === "left" ? "front" : "back");
          const done = surface === "front" ? state.frontDone : state.backDone;
          const extendPending = surface === "front" ? state.frontExtendPending : state.backExtendPending;
          const active = isActiveTooth && activeSurface === surface;
          return (
            <path
              key={`floss-half-${side}`}
              className={`tooth-face floss-tooth-half floss-${side}-half${done ? " clean" : ""}${extendPending ? " extend-pending" : ""}${active ? " active-surface floss-active-contact" : ""}${countdownHighlightsTooth || countdownSurface === surface ? " countdown-highlight" : ""}${countdownFlashClass}`}
              d={toothShape.path}
              clipPath={`url(#${toothId}-${side}-half)`}
            />
          );
        })}
        {!isFlossing && isFocusTooth && state.backDone && doesModeCoverSurface(focusSurfaceMode, "back") && (
          <path
            className="tooth-focus-complete-marker back-focus-marker"
            d={toothShape.path}
            clipPath={`url(#${toothId}-back-surface)`}
          />
        )}
        {!isFlossing && isFocusTooth && state.frontDone && doesModeCoverSurface(focusSurfaceMode, "front") && (
          <path
            className="tooth-focus-complete-marker front-focus-marker"
            d={toothShape.path}
            clipPath={`url(#${toothId}-front-surface)`}
          />
        )}
        {celebrateBackSurface && (
          <path
            className="tooth-celebration-ripple back-ripple"
            d={toothShape.path}
            clipPath={`url(#${toothId}-back-surface)`}
            style={{ "--row-ripple-delay": `${rippleDelayMs}ms` }}
          />
        )}
        {celebrateFrontSurface && (
          <path
            className="tooth-celebration-ripple front-ripple"
            d={toothShape.path}
            clipPath={`url(#${toothId}-front-surface)`}
            style={{ "--row-ripple-delay": `${rippleDelayMs}ms` }}
          />
        )}
        <path className="tooth-outline" d={toothShape.path} />
        {toothShape.grooves.map((groove, grooveIndex) => (
          groove.type === "ellipse" ? (
            <ellipse
              key={`${toothId}-groove-${grooveIndex}`}
              className="tooth-groove"
              cx={groove.cx}
              cy={groove.cy}
              rx={groove.rx}
              ry={groove.ry}
              stroke={toothShape.grooveStroke}
            />
          ) : (
            <path key={`${toothId}-groove-${grooveIndex}`} className="tooth-groove" d={groove.d} stroke={toothShape.grooveStroke} />
          )
        ))}
      </g>
    );
  }

  const guideClassName = embedded ? "guide guide-embedded" : "card guide";

  return (
    <section className={guideClassName}>
      {!embedded && (
        <>
          <h2>{t("brushing.guide.title")}</h2>
          {!hideIntro && (
            <p>
              {isMobile
                ? t("brushing.guide.introMobile", { minutes: formatMinutes(totalSeconds) })
                : t("brushing.guide.introDesktop", { minutes: formatMinutes(totalSeconds) })}
            </p>
          )}
        </>
      )}

        {!isMobile && (
          <div className="guide-top-controls">
            <div className={`brush-cue-card${brushControlCue?.kind ? ` ${brushControlCue.kind}` : ""}`} aria-live="polite">
              <strong>{brushControlCue?.title || t("brushing.readyTitle")}</strong>
              {(brushControlCue?.detail || !brushControlCue)
                ? <span>{brushControlCue?.detail || t("brushing.readyDetail", { hand: t(`common.hands.${brushingHand}`) })}</span>
                : null}
            </div>
            <div className="guide-session-actions">
              <label className="brush-start-rotation-toggle-row guide-rotate-start-copy" aria-label="rotate starting tooth">
                <input
                  type="checkbox"
                  checked={Boolean(rotatingStartEnabled)}
                  onChange={(event) => onRotatingStartEnabledChange?.(event.target.checked)}
                />
                <button type="button" className="brain-challenge-info-link" onClick={(event) => { event.preventDefault(); onRotatingStartInfoClick?.(); }}>Rotate</button>
              </label>
              <label className="brush-start-rotation-toggle-row extend-mode-copy">
                <input type="checkbox" checked={Boolean(extendEnabled)} disabled={["running", "paused", "countdown", "awaitingPlayback"].includes(brushingPhase)} onChange={(event) => onExtendEnabledChange?.(event.target.checked)} />
                <button type="button" className="brain-challenge-info-link" onClick={(event) => { event.preventDefault(); onExtendInfoClick?.(); }}>Extend</button>
              </label>
               <label className="brush-start-rotation-toggle-row brain-challenge-copy">
                 <input
                   type="checkbox"
                   checked={Boolean(brainChallengeEnabled)}
                   onChange={(event) => onBrainChallengeEnabledChange?.(event.target.checked)}
                 />
                 <button type="button" className="brain-challenge-info-link" onClick={(event) => { event.preventDefault(); onBrainChallengeInfoClick?.(); }}>Alternate</button>
               </label>
            </div>
          </div>
        )}


      <div className="guide-map-shell">
        <div
          className={`mouth-map${enableHygienistFocus && focusToothSet.size > 0 ? " hygienist-focus-mode" : ""}${brushingPhase === "complete" ? " completion-finished" : ""}${showCompletionFlash ? " completion-flash" : ""}`}
          role="img"
          aria-label={t("brushing.guide.mouthMapAria")}
          style={{ "--active-tooth-pulse-duration": `${activeToothPulseMs}ms` }}
        >
        <RowCelebrationCascade
          celebration={rowCelebration}
          reducedMotion={reducedMotion}
          lowPerformanceMode={lowPerformanceCelebrationMode}
        />
        <div
          className={`map-hand-orientation-layer${isFlossing ? " floss-control-layer" : ""} ${mapBrushDirectionClass}${brushIndicatorJawClass ? ` ${brushIndicatorJawClass}` : ""}${!brushFacingDirection ? " neutral-orientation" : ""}${brushingPhase === "countdown" ? " countdown" : ""}${activeEntry?.type === "transition" ? " transition" : ""}${transitionMotionClass ? ` ${transitionMotionClass}` : ""}${brushingPhase === "complete" ? " complete" : ""}`}
          aria-hidden="true"
        >
            <div className="brush-hand-orientation-visual" aria-hidden="true">
              {!isFlossing && <span className="brush-hand-orientation-hand" />}
              {isFlossing ? (
                <svg viewBox="0 0 100 100" width="90" height="90" role="img" aria-label="Floss curved around a tooth" style={{position:"absolute",left:"50%",top:"50%",transform:"translate(-50%,-50%)",pointerEvents:"none",opacity:0.95}}>
                  <path d="M29 18 Q17 13 18 38 L25 76 Q29 89 39 75 L50 57 L61 75 Q71 89 75 76 L82 38 Q83 13 71 18 Q61 22 50 19 Q39 22 29 18Z" fill="#f5fcff" stroke="#65c8df" strokeWidth="3"/>
                  <path d="M10 33 Q50 9 90 33 M15 41 Q49 20 79 39 Q90 49 78 60" fill="none" stroke="#16b6c6" strokeWidth="4" strokeLinecap="round"/>
                </svg>
              ) : (<><span className="brush-hand-orientation-neck" /><span className="brush-hand-orientation-head"><span className="brush-hand-orientation-bristles" /></span></>)}
              <button
                type="button"
                className="brush-hand-orientation-handle map-hand-orientation-trigger"
                onPointerDown={handleBrushTriggerPointerDown}
                onPointerUp={handleBrushTriggerPointerUp}
                onPointerCancel={handleBrushTriggerPointerCancel}
                onPointerLeave={handleBrushTriggerPointerCancel}
                aria-label={`${primaryBrushActionLabel}. Hold to reset timer.`}
                title={`${primaryBrushActionLabel} (hold to reset timer)`}
              >
                <span className="map-brush-action-glyph" aria-hidden="true">{brushActionGlyph}</span>
              </button>
            </div>
        </div>
        {brushingPhase === "countdown" && showStartingHandCue && (
          <div
            className={`countdown-hand-cue ${brushingHand === "left" ? "left" : "right"}`}
            aria-label={`Start with ${brushingHand === "left" ? "left" : "right"} hand`}
          >
            <span className="countdown-hand-icon" aria-hidden="true">✋</span>
            <strong aria-hidden="true">{brushingHand === "left" ? "L" : "R"}</strong>
          </div>
        )}
        {showCenterTicker && (centerTickerMessage || centerTickerDetail) && (
          <div className="map-center-ticker" aria-live="polite">
            <strong>{centerTickerMessage}</strong>
            {centerTickerDetail ? <span>{centerTickerDetail}</span> : null}
          </div>
        )}
        {showBottomTicker && (centerTickerMessage || centerTickerDetail) && (
          <div className={`map-center-ticker bottom-slot${isPreStartBrushPhase ? " brush-control-instruction" : ""}`} aria-live="polite">
            <strong>{centerTickerMessage}</strong>
            {centerTickerDetail ? <span>{centerTickerDetail}</span> : null}
          </div>
        )}
        {showHygienistFocusHint && !isMobile && (
          <div className={`hygienist-contrast-hint ${focusHintPositionClass}`} aria-live="polite">
            {extendEnabled ? "Orange teeth = Extend focus surfaces" : "Orange teeth = extra care timing (1.5x)"}
          </div>
        )}
        <svg viewBox="0 0 360 420" preserveAspectRatio="xMidYMid meet">
          <defs>
            <filter id="softShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0.6" dy="1.2" stdDeviation="1.2" floodColor="#b7aa95" floodOpacity="0.35" />
            </filter>
            <linearGradient id="toothFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fffdf9" />
              <stop offset="100%" stopColor="#f4efe6" />
            </linearGradient>
          </defs>
          {topPoints.map((point, index) => renderTooth(point, "top", topToothChart[index], index))}

          {bottomPoints.map((point, index) => renderTooth(point, "bottom", bottomToothChart[index], index))}
          {activeFocusBadgePoint && renderExtraCareBadge(activeFocusBadgePoint, activeFocusMode)}
          {showExtendPositionCue && extendCuePoint && (
            <g className="countdown-start-indicator" aria-label={extendCueLabel}>
              <line x1={mapCenter.x} y1={mapCenter.y} x2={extendCuePoint.x} y2={extendCuePoint.y} className="countdown-start-guide" />
              <circle cx={extendCuePoint.x} cy={extendCuePoint.y} r="8" className="countdown-start-core" />
              <circle cx={extendCuePoint.x} cy={extendCuePoint.y} r="14" className="countdown-start-ring" />
              <text x={extendCuePoint.labelX} y={extendCuePoint.labelY} textAnchor="middle" className="countdown-start-label">
                {focusStartCue ? "Extend: start here" : "Extend: switch here"}
                <tspan x={extendCuePoint.labelX} dy="1.2em" className="countdown-start-label-sub">
                  {extendCueLabel}
                </tspan>
              </text>
            </g>
          )}
          {showElectricLiftCue && (
            <text
              key={`electric-cue-${activeEntry?.key || "idle"}`}
              x="180"
              y="252"
              textAnchor="middle"
              className="map-electric-cue pulse-once"
              aria-hidden="true"
            >
              Lift + Place
            </text>
          )}
          {false && activeCoaching && (
            <text x="180" y={activeJaw === "bottom" ? "154" : "264"} textAnchor="middle" className="map-coaching" aria-hidden="true">
              <tspan x="180" dy="0">{activeCoaching.do}</tspan>
              <tspan x="180" dy="14">{activeCoaching.avoid}</tspan>
            </text>
          )}
          {countdownPreviewLabel && (
            <g className="start-preview-countdown" textAnchor="middle" aria-hidden="true">
              <text className="start-preview-number" x="180" y={countdownNumberY}>{countdownNumber}</text>
              <text className="start-preview-label" x="180" y={countdownNumberY + 25}>{countdownPreviewLabel}</text>
            </g>
          )}
        </svg>
        {focusEditorTooth && (
          <div className="brush-focus-editor-backdrop" role="presentation">
            <section className="brush-focus-editor" role="dialog" aria-modal="true" aria-labelledby="brush-focus-editor-title">
              <div className="brush-focus-editor-heading">
                <div>
                  <span className="brush-focus-editor-eyebrow">{isFlossing ? "Adjust flossing focus areas" : "Adjust brushing time"}</span>
                  <h3 id="brush-focus-editor-title">{focusEditorTooth.label}</h3>
                </div>
                <span className="brush-focus-editor-badge">{isFlossing ? "Focus Areas" : extendEnabled ? "Extend focus" : "1.5x focus"}</span>
              </div>
              <p>{isFlossing ? "Choose the tooth sides to focus on. Wrap floss in a C-shape around each tooth." : extendEnabled ? "Choose surfaces to revisit after the full-mouth pass." : "Choose which surfaces should receive extra brushing time."}</p>
              {renderFocusEditorContext()}
              <div className="brush-focus-mode-options" role="radiogroup" aria-label={isFlossing ? "Flossing focus side" : "Brushing focus surface"}>
                {HYGIENIST_SURFACE_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`brush-focus-mode-option${pendingFocusMode === mode ? " selected" : ""}`}
                    aria-pressed={pendingFocusMode === mode}
                    onClick={() => setPendingFocusMode(mode)}
                  >
                    <strong>{isFlossing ? ({none:"None",front:"Left Side",back:"Right Side",both:"Both"}[mode]) : getHygienistModeLabel(mode) || "None"}</strong>
                    <span>{isFlossing ? (mode === "none" ? "Standard flossing time" : "Wrap around tooth · focus area") : mode === "none" ? "Use standard time" : extendEnabled ? "Repeat this surface in Extend" : "Add extra time"}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="brush-focus-editor-return"
                onClick={() => {
                  onHygienistFocusModesChange({
                    ...(hygienistFocusModes || {}),
                    [`${focusEditorTooth.jaw}-${focusEditorTooth.mapIndex}`]: pendingFocusMode
                  });
                  setFocusEditorTooth(null);
                }}
              >
                {isFlossing ? "Return to flossing" : "Return to brushing"}
              </button>
            </section>
          </div>
        )}
        </div>
        <div className="start-preview-announcement" role="status">{countdownPreviewLabel && `${countdownNumber}. ${countdownPreviewLabel}`}</div>
        {showHygienistFocusHint && isMobile && (
          <div className="hygienist-contrast-hint-mobile" aria-live="polite">
            {extendEnabled ? "Orange teeth = Extend focus surfaces" : "Orange teeth = extra care timing (1.5x)"}
          </div>
        )}
      </div>
      {showTimingDebug && (
        <p className="guide-debug-timing" aria-live="off">
          Debug: {totalTeeth} teeth | {toothDurationSeconds.toFixed(2)}s/tooth | session: {totalSeconds.toFixed(2)}s | Extend: {extendEnabled ? "on" : "off"} | source: {timingSourceLabel}
        </p>
      )}

    </section>
  );
}

export default BrushingGuide;
