import assert from "node:assert/strict";
import test from "node:test";
import { panelPath, posterPath, wallRoute } from "./wall-route";
import type { WallPoster } from "./wall";

const poster: WallPoster = {
  id: 1,
  title: "Night",
  slug: "night sky",
  collection: null,
  description: null,
  thumbnail: null,
  preview: null,
  variants: [],
};

test("direct and legacy archive links resolve to the same gallery", () => {
  assert.deepEqual(
    wallRoute("/archive", null, [poster]),
    wallRoute("/", "archive", [poster]),
  );
  assert.equal(wallRoute("/", null, [poster]).mode, "wall");
  assert.equal(wallRoute("/archive", null, []).mode, "archive");
});

test("a shared detail link keeps its size, encoded slug and archive origin", () => {
  const path = posterPath(poster, true, 216);
  assert.equal(path, "/posters/night%20sky?view=archive&variant=216");
  const url = new URL(path, "https://mars.local");
  const route = wallRoute(url.pathname, url.searchParams.get("view"), [poster]);
  assert.equal(route.poster, poster);
  assert.equal(route.mode, "detail");
  assert.equal(route.archive, true);
  assert.equal(route.panel, null);
  assert.equal(posterPath(poster), "/posters/night%20sky");
});

test("the cart takes precedence over its archive return view", () => {
  assert.deepEqual(wallRoute("/cart", "archive", [poster]), {
    archive: true,
    mode: "cart",
    poster: undefined,
    panel: null,
  });
});

test("sidebar panel routes open directly over the wall or archive", () => {
  assert.deepEqual(wallRoute("/about", null, [poster]), {
    archive: false,
    mode: "wall",
    poster: undefined,
    panel: "about",
  });
  assert.deepEqual(wallRoute("/commissions", "archive", [poster]), {
    archive: true,
    mode: "archive",
    poster: undefined,
    panel: "commissions",
  });
  assert.deepEqual(wallRoute("/contact", null, [poster]), {
    archive: false,
    mode: "wall",
    poster: undefined,
    panel: "contact",
  });
  assert.equal(panelPath("commissions"), "/commissions");
  assert.equal(panelPath("contact", true), "/contact?view=archive");
});
