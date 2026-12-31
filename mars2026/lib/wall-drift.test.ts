import assert from "node:assert/strict";
import test from "node:test";

import {
  driftFocal,
  driftHome,
  driftQuads,
  driftSequence,
  driftSpecks,
  fishQuad,
  flyDrift,
  focusDriftView,
  isProminent,
  mergeScenery,
  morphQuads,
  spawnFish,
  swimFish,
} from "./wall-drift";
import {
  hitTestQuad,
  measurePosters,
  nearestQuad,
  visibleQuads,
} from "./wall-geometry";

const aspects = Array.from({ length: 73 }, (_, i) => (i % 9 ? 0.742 : 1.4));
const sequence = driftSequence(73);
const center = (q: { x0: number; x1: number }) => (q.x0 + q.x1) / 2;

test("an empty catalog and a collapsed container render nothing", () => {
  assert.deepEqual(driftQuads(1440, 900, driftHome, [], driftSequence(0)), []);
  assert.deepEqual(driftQuads(0, 900, driftHome, aspects, sequence), []);
});

test("the field stays populated and bounded however far the camera travels", () => {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [2560, 1300],
  ]) {
    for (const view of [
      driftHome,
      { x: 4000.3, y: -2500.7, z: 9000.2 },
      { x: -50, y: 80, z: -3000 },
    ]) {
      const quads = driftQuads(w, h, view, aspects, sequence);
      assert.ok(
        quads.length > 60 && quads.length < 400,
        `${w}x${h}: ${quads.length}`,
      );
      assert.equal(new Set(quads.map((q) => q.key)).size, quads.length);
      assert.ok(quads.some(isProminent));
    }
  }
});

test("prints keep their proportions and are sorted far to near", () => {
  const quads = driftQuads(1440, 900, driftHome, aspects, sequence);
  let previousArea = 0;
  for (const q of quads) {
    const w = q.x1 - q.x0;
    const h = q.y1L - q.y0L;
    assert.ok(Math.abs(w / h - aspects[q.index]) < 1e-6);
    assert.ok(w * h >= previousArea - 1e-6);
    previousArea = w * h;
  }
});

test("prints enter and leave the field without popping", () => {
  const seen = new Map<string, number>();
  for (let z = 0; z < 3; z += 0.01) {
    const quads = driftQuads(1440, 900, { x: 0, y: 0, z }, aspects, sequence);
    const now = new Map(
      quads.map((q) => [q.key, Math.min(q.light!, q.alpha!)]),
    );
    for (const q of quads) {
      const inset = q.x0 > 40 && q.x1 < 1400 && q.y0L > 40 && q.y1L < 860;
      if (z > 0 && inset && !seen.has(q.key)) assert.ok(now.get(q.key)! < 0.05);
    }
    seen.clear();
    for (const [key, value] of now) seen.set(key, value);
  }
});

test("copies of a print are never close neighbors", () => {
  for (const z of [0, 5.3, 40, 111]) {
    const view = { x: z / 3, y: -z / 2, z };
    const near = driftQuads(1440, 900, view, aspects, sequence).filter(
      isProminent,
    );
    for (const a of near) {
      const copy = near.find((b) => {
        if (a.key === b.key || a.index !== b.index) return false;
        const dy = (a.y0L + a.y1L - b.y0L - b.y1L) / 2;
        return Math.hypot(center(a) - center(b), dy) < 300;
      });
      assert.equal(copy, undefined);
    }
  }
});

test("flying keeps the point under the pointer fixed", () => {
  const focal = driftFocal(1440, 900);
  const before = driftQuads(1440, 900, driftHome, aspects, sequence);
  const target = before.find(
    (q) => q.light! > 0.2 && q.light! < 0.5 && q.x0 > 300 && q.x1 < 1100,
  );
  assert.ok(target);
  const relX = center(target) - 720;
  const relY = (target.y0L + target.y1L) / 2 - 450;
  const view = flyDrift(driftHome, 1, relX, relY, focal);
  const after = driftQuads(1440, 900, view, aspects, sequence).find(
    (q) => q.key === target.key,
  );
  assert.ok(after);
  assert.ok(Math.abs(center(after) - center(target)) < 1e-6);
  assert.ok(after.x1 - after.x0 > target.x1 - target.x0);
});

test("every print can be framed, for any catalog size", () => {
  for (const count of [1, 2, 6, 14, 73, 200]) {
    const s = driftSequence(count);
    const ratios = Array(count).fill(0.742);
    for (let index = 0; index < count; index++) {
      const view = focusDriftView(index, { x: 7, y: -4, z: 31 }, s);
      const quads = driftQuads(390, 844, view, ratios, s);
      const quad = nearestQuad(quads.filter(isProminent), index, 390, 844);
      assert.ok(quad, `print ${index} of ${count}`);
      assert.ok(Math.abs(center(quad) - 195) < 1e-6);
    }
  }
});

test("prints that have faded out near the camera do not catch clicks", () => {
  const quad = driftQuads(1440, 900, driftHome, aspects, sequence).at(-1)!;
  const [x, y] = [center(quad), (quad.y0L + quad.y1L) / 2];
  assert.equal(hitTestQuad([{ ...quad, alpha: 1 }], x, y)?.key, quad.key);
  assert.equal(hitTestQuad([{ ...quad, alpha: 0.2 }], x, y), null);
});

test("the layout transition starts and ends exactly on each layout", () => {
  const wall = visibleQuads(
    1440,
    900,
    { x: 0, y: 0, zoom: 0.85 },
    measurePosters(aspects),
  );
  const drift = driftQuads(1440, 900, driftHome, aspects, sequence);
  const visible = (quads: typeof wall) =>
    quads
      .filter((q) => (q.alpha ?? 1) > 0)
      .map((q) => `${q.index}:${q.x0.toFixed(3)}:${q.y0L.toFixed(3)}`)
      .sort();
  assert.deepEqual(visible(morphQuads(wall, drift, 0)), visible(wall));
  assert.deepEqual(visible(morphQuads(wall, drift, 1)), visible(drift));
  assert.deepEqual(visible(morphQuads(drift, wall, 1)), visible(wall));
});

test("specks stay bounded and fade before their layer appears or leaves", () => {
  for (const z of [0, 2.31, -700.4]) {
    const specks = driftSpecks(1440, 900, { x: 3, y: 9, z });
    assert.ok(specks.length > 80 && specks.length < 500, `${specks.length}`);
  }
  let previous = 0;
  for (let z = 0; z < 1.2; z += 0.01) {
    const total = driftSpecks(1440, 900, { x: 0, y: 0, z })
      .filter((s) => s.x1 > 0 && s.x0 < 1440 && s.y1L > 0 && s.y0L < 900)
      .reduce((sum, s) => sum + s.alpha!, 0);
    if (previous) assert.ok(Math.abs(total - previous) < previous * 0.05);
    previous = total;
  }
});

test("a fish enters from offscreen, crosses, and leaves", () => {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    for (const random of [() => 0.1, () => 0.9]) {
      let fish = spawnFish(w, h, driftHome, random);
      let seconds = 0;
      let visible = 0;
      for (; seconds < 40; seconds += 1 / 30) {
        fish = swimFish(fish, 1 / 30);
        if (fishQuad(fish, w, h, driftHome)) visible = seconds;
        else if (visible) break;
      }
      assert.ok(visible > 4 && visible < 30, `${w}: ${visible}`);
    }
  }
});

test("scenery is ordered by depth and never covers the wall", () => {
  const drift = driftQuads(1440, 900, driftHome, aspects, sequence);
  const specks = driftSpecks(1440, 900, driftHome);
  const merged = mergeScenery(drift, specks, 1);
  assert.equal(merged.length, drift.length + specks.length);
  for (let i = 1; i < merged.length; i++)
    assert.ok(merged[i - 1].depth! >= merged[i].depth!);
  const wall = visibleQuads(
    1440,
    900,
    { x: 0, y: 0, zoom: 0.85 },
    measurePosters(aspects),
  );
  const behind = mergeScenery(wall, specks, 0.5);
  assert.ok(behind.slice(-wall.length).every((q) => !q.sprite));
});
