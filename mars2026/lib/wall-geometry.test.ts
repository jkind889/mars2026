import assert from "node:assert/strict";
import test from "node:test";

import { measurePosters, visibleTiles } from "./wall-geometry";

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
