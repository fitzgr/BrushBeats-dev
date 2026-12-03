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
