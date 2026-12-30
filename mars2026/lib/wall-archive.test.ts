import assert from "node:assert/strict";
import test from "node:test";
import { filterArchive } from "./wall-archive";
import type { WallPoster } from "./wall";

const posters: WallPoster[] = ["Blue", "Red", null].map((collection, id) => ({
  id,
  collection,
  title: "Night " + id,
  slug: "print-" + id,
  description: null,
  preview: null,
  thumbnail: null,
  variants: [],
}));

test("archive searches titles, slugs and collections without dropping uncategorized work", () => {
  const all = filterArchive(posters, "   ", null);
  assert.deepEqual(all.results, posters);
  assert.deepEqual([...all.groups.keys()], ["Blue", "Red"]);
  assert.deepEqual(filterArchive(posters, "  RED   niGHt ", null).results, [
    posters[1],
  ]);
  assert.deepEqual(filterArchive(posters, "print-2", null).results, [
    posters[2],
  ]);
  assert.equal(filterArchive(posters, "absent", null).groups.size, 0);
});

test("a selected collection limits poster browsing while preserving other groups", () => {
  const { results, groups } = filterArchive(posters, "night", "Red");
  assert.deepEqual(results, [posters[1]]);
  assert.deepEqual(groups.get("Blue"), [posters[0]]);
  assert.equal(filterArchive(posters, "0", "Red").results.length, 0);
});
