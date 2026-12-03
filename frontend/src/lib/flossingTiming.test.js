import test from "node:test";
import assert from "node:assert/strict";
import { buildSegments, buildFlossingSegments, buildBrushingSessionTimeline, estimateFlossingBaseSeconds, normalizeFlossEdgeSeconds } from "./brushingTimeline.js";

test("floss edge slider uses exact durations, both sides and movement allowances", () => {
  for (const [top,bottom] of [[14,14],[16,16],[0,5],[4,0],[1,1],[0,0]]) {
    for (const seconds of [2,2.5,3,6]) {
      for (const extendEnabled of [false,true]) {
        const segments = buildFlossingSegments(buildSegments(top,bottom));
        const timeline = buildBrushingSessionTimeline({segments,secondsPerTooth:seconds,flossing:true,extendEnabled});
        const edges = timeline.filter(e=>e.type==="tooth");
        assert.equal(edges.length, 2*(top+bottom));
        assert.equal(new Set(edges.map(e=>e.jaw+":"+e.mapIndex+":"+e.surface)).size, edges.length);
        assert.ok(edges.every(e=>e.durationSeconds===seconds));
        assert.equal(timeline.at(-1)?.endsAt || 0, estimateFlossingBaseSeconds(top,bottom,seconds));
      }
    }
  }
  assert.equal(estimateFlossingBaseSeconds(14,14,3),182);
});

test("extra focus does not shorten ordinary floss edges", () => {
  const segments = buildFlossingSegments(buildSegments(14,14));
  const focusModes = new Map([["top:0","both"]]);
  const normal = buildBrushingSessionTimeline({segments,secondsPerTooth:3,flossing:true,focusModes});
  assert.equal(normal.at(-1).endsAt,185);
  assert.equal(normal.filter(e=>e.type==="tooth" && e.durationSeconds===4.5).length,2);
  const extended = buildBrushingSessionTimeline({segments,secondsPerTooth:3,flossing:true,focusModes,extendEnabled:true});
  assert.equal(extended.filter(e=>e.type==="tooth" && e.pass==="extend").length,2);
  assert.ok(extended.filter(e=>e.type==="tooth").every(e=>e.durationSeconds===3));
});

test("slider values are bounded and migrated", () => {
  assert.equal(normalizeFlossEdgeSeconds(undefined),3);
  assert.equal(normalizeFlossEdgeSeconds(null),3);
  assert.equal(normalizeFlossEdgeSeconds(4.26),4.5);
  assert.equal(normalizeFlossEdgeSeconds(100),6);
  assert.equal(normalizeFlossEdgeSeconds(-1),2);
});

test("flossing snakes between jaws on the same side for every rotating start", () => {
  for (const [top, bottom] of [[14,14],[16,11],[9,10],[1,6],[6,1],[0,5],[4,0],[1,1],[0,0]]) {
    for (const surface of ["front", "back"]) {
      for (const startJaw of ["top", "bottom"]) {
        for (const side of ["left", "right"]) {
          for (const brushType of ["manual", "electric"]) {
            for (const brushingHand of ["left", "right"]) {
              const route = buildSegments(top, bottom, `${surface}-${startJaw}-${side}`, {brushType, brushingHand});
              const floss = buildFlossingSegments(route);
              const jaws = [startJaw, startJaw === "top" ? "bottom" : "top"].filter(jaw => (jaw === "top" ? top : bottom) > 0);
              const expected = [];
              for (const [archIndex, jaw] of jaws.entries()) {
                const count = jaw === "top" ? top : bottom;
                const ltr = archIndex === 0 ? side === "left" : side === "right";
                const contact = jaw === "top" ? (ltr ? "front" : "back") : (ltr ? "back" : "front");
                for (let i = 0; i < count; i++) {
                  const index = ltr ? i : count - 1 - i;
                  expected.push([jaw, index, contact], [jaw, index, contact === "front" ? "back" : "front"]);
                }
              }
              if (Math.max(top, bottom) > 1) {
                assert.deepEqual(floss.map(s => [s.jaw, s.mapIndices[0], s.surface]), expected);
              } else {
                assert.equal(floss.length, expected.length);
                assert.equal(new Set(floss.map(s => s.key)).size, expected.length);
              }
              const timeline = buildBrushingSessionTimeline({segments: floss, secondsPerTooth: 3, flossing: true});
              assert.equal(timeline.at(-1)?.endsAt || 0, estimateFlossingBaseSeconds(top,bottom,3));
            }
          }
        }
      }
    }
  }
});
