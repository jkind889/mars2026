import assert from "node:assert/strict";
import test from "node:test";

import {
  columnWidth,
  estimatePosterAspect,
  focusPosterView,
  hitTestQuad,
  lookaheadPosterIndices,
  measurePosters,
  nearestQuad,
  quadBounds,
  visibleQuads,
  visibleTiles,
} from "./wall-geometry";

const home = { x: 0, y: 0, zoom: 1 };

test("an empty wall and a collapsed container render no tiles", () => {
  assert.deepEqual(visibleTiles(390, 844, home, measurePosters([])), []);
  assert.deepEqual(visibleTiles(0, 844, home, measurePosters([1])), []);
});

test("portraits and landscape prints retain their native proportions at every zoom", () => {
  const ratios = [0.742, 1.35, 1, 0.82];
  const offsets = measurePosters(ratios);
  for (const zoom of [0.7, 1, 1.65]) {
    const tiles = visibleTiles(402, 850, { ...home, zoom }, offsets);
    assert.ok(tiles.some((tile) => tile.key === "0:0:0"));
    for (const tile of tiles) {
      assert.ok(Math.abs(tile.width / tile.height - ratios[tile.index]) < 1e-8);
    }
  }
});

test("a one-print wall can wrap vertically without duplicate tile keys", () => {
  const tiles = visibleTiles(320, 940, home, measurePosters([1.7]));
  assert.ok(tiles.length > 12);
  assert.equal(new Set(tiles.map((tile) => tile.key)).size, tiles.length);
});

test("deep panning keeps the tile budget tied to viewport size, not catalog size", () => {
  const offsets = measurePosters(Array(10000).fill(0.75));
  for (const y of [100000, -100000]) {
    const tiles = visibleTiles(1440, 900, { x: -21.45, y, zoom: 0.7 }, offsets);
    assert.ok(tiles.length >= 40 && tiles.length < 120);
    assert.ok(tiles.every((tile) => !/NaN|Infinity/.test(tile.transform)));
    assert.equal(new Set(tiles.map((tile) => tile.key)).size, tiles.length);
  }
});

function projectCorner(transform: string, x: number, y: number): [number, number] {
  const match = /^matrix3d\((.*)\)$/.exec(transform);
  assert.ok(match, `expected matrix3d transform, got ${transform}`);
  const m = match[1].split(",").map(Number);
  assert.equal(m.length, 16);
  const X = m[0] * x + m[4] * y + m[12];
  const Y = m[1] * x + m[5] * y + m[13];
  const W = m[3] * x + m[7] * y + m[15];
  return [X / W, Y / W];
}

test("zoom keeps layout width/height invariant while projecting identical screen corners", () => {
  const width = 1280;
  const height = 800;
  const gap = 0.034;
  const ratios = [0.742, 1.35, 1, 0.82];
  const offsets = measurePosters(ratios);
  const count = ratios.length;
  const loop = offsets[count];
  const stride = Math.max(1, Math.floor((count - 1) / 2));
  const mod = (n: number, length: number) => ((n % length) + length) % length;
  const cx = width / 2;
  const cy = height / 2;
  const depth = (x: number) => 1 / (1 + 0.11 * (x / cx) ** 2);

  const byZoom = [0.7, 1, 1.65].map((zoom) => ({
    zoom,
    tiles: visibleTiles(width, height, { x: 0.25, y: -0.35, zoom }, offsets),
  }));

  const baseByKey = new Map(byZoom[1].tiles.map((tile) => [tile.key, tile]));
  assert.ok(baseByKey.size > 0);

  for (const { zoom, tiles } of byZoom) {
    const step = columnWidth(width, height, zoom);
    const tileWidth = step * (1 - gap);

    for (const tile of tiles) {
      const ref = baseByKey.get(tile.key);
      if (ref) {
        assert.equal(tile.width, ref.width);
        assert.equal(tile.height, ref.height);
      }

      const [c, lap, index] = tile.key.split(":").map(Number);
      const x = (c + 0.25) * step - tileWidth / 2;
      const left = depth(x);
      const right = depth(x + tileWidth);
      const start = cx + x * left;
      const end = cx + (x + tileWidth) * right;

      const first = mod(c * stride, count);
      const center = (offsets[first] + offsets[first + 1] - gap) / 2;
      const base = -0.35 - center + 0.16 * Math.sin(c * 8);
      const y = base + lap * loop + offsets[index];
      const rowHeight = offsets[index + 1] - offsets[index];
      const tileHeight = (rowHeight - gap) * step;

      const expectedCorners: [number, number][] = [
        [start, cy + y * step * left],
        [end, cy + y * step * right],
        [start, cy + (y * step + tileHeight) * left],
        [end, cy + (y * step + tileHeight) * right],
      ];
      const actualCorners: [number, number][] = [
        projectCorner(tile.transform, 0, 0),
        projectCorner(tile.transform, tile.width, 0),
        projectCorner(tile.transform, 0, tile.height),
        projectCorner(tile.transform, tile.width, tile.height),
      ];

      for (let i = 0; i < 4; i++) {
        assert.ok(
          Math.abs(actualCorners[i][0] - expectedCorners[i][0]) < 1e-9,
          `corner ${i} x mismatch at zoom ${zoom}`,
        );
        assert.ok(
          Math.abs(actualCorners[i][1] - expectedCorners[i][1]) < 1e-9,
          `corner ${i} y mismatch at zoom ${zoom}`,
        );
      }

      // Projected edge heights scale linearly with zoom for the tile's base height.
      assert.ok(
        Math.abs(actualCorners[2][1] - actualCorners[0][1] - tile.height * zoom * left) <
          1e-9,
      );
      assert.ok(
        Math.abs(actualCorners[3][1] - actualCorners[1][1] - tile.height * zoom * right) <
          1e-9,
      );
    }
  }

  // Center tiles are prioritized while outer tiles are not.
  const homeTiles = visibleTiles(width, height, home, offsets);
  assert.ok(homeTiles.some((tile) => tile.priority === true));
  assert.ok(homeTiles.some((tile) => tile.priority === false));
});

test("visibleQuads matches visibleTiles keys and hit-tests the center poster", () => {
  const offsets = measurePosters([0.742, 1.2, 0.8, 0.75, 0.9]);
  const tiles = visibleTiles(390, 844, home, offsets);
  const quads = visibleQuads(390, 844, home, offsets);
  assert.deepEqual(
    quads.map((q) => q.key),
    tiles.map((t) => t.key),
  );
  assert.deepEqual(
    quads.map((q) => q.priority),
    tiles.map((t) => !!t.priority),
  );
  const center = hitTestQuad(quads, 195, 422);
  assert.ok(center);
  assert.equal(center.key, "0:0:0");
  const rect = quadBounds(center, 10, 20);
  assert.ok(rect.width > 0 && rect.height > 0);
  assert.ok(rect.left <= 195 + 10 && rect.left + rect.width >= 195 + 10);
  assert.ok(rect.top <= 422 + 20 && rect.top + rect.height >= 422 + 20);
});

test("focusPosterView brings any poster to the center of the viewport", () => {
  const offsets = measurePosters([0.742, 1.35, 0.8, 0.7, 1.1, 0.742]);
  const target = 4;
  const view = focusPosterView(target, offsets, 0.85);
  const quads = visibleQuads(400, 800, view, offsets);
  const hit = hitTestQuad(quads, 200, 400);
  assert.ok(hit);
  assert.equal(hit.index, target);
  const nearest = nearestQuad(quads, target, 400, 800);
  assert.equal(nearest?.key, hit.key);
});

test("estimatePosterAspect derives portrait and landscape ratios from variant labels", () => {
  assert.ok(
    Math.abs(estimatePosterAspect([{ label: "17x11 Matte" }]) - 17 / 11) < 1e-9,
  );
  assert.ok(
    Math.abs(estimatePosterAspect([{ label: "11 × 17″" }]) - 11 / 17) < 1e-9,
  );
  assert.equal(estimatePosterAspect([{ label: "Print" }]), 0.742);
  assert.equal(estimatePosterAspect([]), 0.742);
});

test("lookaheadPosterIndices returns offscreen neighboring posters without duplicating visible ones", () => {
  const offsets = measurePosters(Array(73).fill(0.742));
  const visible = new Set(
    visibleQuads(390, 844, { x: 0, y: 0, zoom: 0.85 }, offsets).map(
      (q) => q.index,
    ),
  );
  const ahead = lookaheadPosterIndices(
    390,
    844,
    { x: 0, y: 0, zoom: 0.85 },
    offsets,
    -0.005,
    0,
  );
  assert.ok(ahead.length > 0 && ahead.length <= 24);
  assert.equal(new Set(ahead).size, ahead.length);
  for (const idx of ahead) {
    assert.ok(!visible.has(idx));
  }
});
