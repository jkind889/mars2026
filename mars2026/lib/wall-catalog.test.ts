import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { getCatalogOrigin, readWallCatalog } from "./wall-catalog";

const project = "https://test.supabase.co";
const bucket = project + "/storage/v1/object/public/poster-preview-images/";
const print = {
  id: 1,
  slug: "goldfish",
  title: "Goldfish",
  description: null,
  collection: " anime ",
  image_url: bucket + "folder/gold%20fish%20(1).png",
  variants: [
    { id: 7, label: "11x17 Matte", price_cents: 2000, currency: "usd" },
  ],
};

function catalogWithResponse(response: unknown, status = 200) {
  const requests: URL[] = [];
  const client = createClient(project, "test-key", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: async (url) => {
        requests.push(new URL(String(url)));
        return Response.json(response, { status });
      },
    },
  });
  return { client, requests };
}

test("the poster wall reads active posters and prices in one left join", async () => {
  const { client, requests } = catalogWithResponse([
    print,
    {
      ...print,
      id: 2,
      slug: "view-only",
      collection: null,
      image_url: null,
      variants: [],
    },
  ]);
  const posters = await readWallCatalog(client);
  assert.equal(requests.length, 1);
  const [{ pathname, searchParams }] = requests;
  assert.equal(pathname, "/rest/v1/posters");
  assert.match(searchParams.get("select") ?? "", /,collection,/);
  assert.equal(posters[0].collection, "anime");
  assert.equal(posters[1].collection, null);
  assert.equal(searchParams.get("status"), "eq.active");
  assert.equal(searchParams.get("variants.is_active"), "eq.true");
  assert.match(
    searchParams.get("select") ?? "",
    /variants\(id,label,price_cents,currency\)/,
  );
  assert.equal(searchParams.get("variants.order"), "price_cents.asc");
  assert.equal(
    searchParams.get("order"),
    "sort_order.asc.nullslast,created_at.desc",
  );
  assert.deepEqual(posters[0].variants, print.variants);
  assert.equal(posters[1].slug, "view-only");
  assert.deepEqual(posters[1].variants, []);
  assert.equal(posters[1].thumbnail, null);
  assert.equal(posters[1].preview, null);
});

test("wall images use bounded renders without leaking source URLs or query strings", async () => {
  const { client } = catalogWithResponse([
    { ...print, image_url: print.image_url + "?download=1&token=unused" },
  ]);
  const [poster] = await readWallCatalog(client);
  assert.equal("image_url" in poster, false);
  for (const [field, size] of [
    ["thumbnail", "480"],
    ["preview", "1200"],
  ] as const) {
    const url = new URL(poster[field]!);
    assert.equal(url.origin, project);
    assert.equal(
      url.pathname,
      "/storage/v1/render/image/public/poster-preview-images/folder/gold%20fish%20(1).png",
    );
    assert.equal(url.searchParams.get("width"), size);
    assert.equal(url.searchParams.get("height"), size);
    assert.equal(url.searchParams.get("resize"), "contain");
    assert.equal(url.searchParams.has("token"), false);
    assert.equal(url.searchParams.has("download"), false);
  }
});

test("missing and untrusted images have no downloadable preview", async () => {
  const sources = [
    null,
    "invalid",
    bucket + "../other-bucket/art.png",
    bucket + "..%2Fother-bucket/art.png",
    print.image_url.replace("/public/", "/sign/") + "?token=unused",
    print.image_url.replace(project, "https://another-project.supabase.co"),
    print.image_url.replace("poster-preview-images", "print-originals"),
  ];
  const { client } = catalogWithResponse(
    sources.map((image_url) => ({ ...print, image_url })),
  );
  for (const poster of await readWallCatalog(client)) {
    assert.equal(poster.thumbnail, null);
    assert.equal(poster.preview, null);
  }
});

test("a failed catalog request does not expose database errors", async () => {
  const { client } = catalogWithResponse({ message: "sensitive details" }, 403);
  await assert.rejects(readWallCatalog(client), {
    message: "We couldn't load the poster wall right now.",
  });
});

test("imported landscape previews keep the archive date and exact variant", async () => {
  const path = "landscape/" + "a".repeat(64) + ".jpg";
  const variant = {
    id: 82,
    label: "24x18 Matte",
    price_cents: 2500,
    currency: "usd",
  };
  const { client, requests } = catalogWithResponse([
    {
      ...print,
      created_at: "2026-12-30T03:25:00Z",
      image_url: bucket + path,
      variants: [variant],
    },
  ]);
  const [poster] = await readWallCatalog(client);
  assert.match(requests[0].searchParams.get("select") ?? "", /,created_at,/);
  assert.equal(poster.created_at, "2026-12-30T03:25:00Z");
  assert.ok(new URL(poster.thumbnail!).pathname.endsWith("/" + path));
  assert.ok(new URL(poster.preview!).pathname.endsWith("/" + path));
  assert.deepEqual(poster.variants, [variant]);
});

test("getCatalogOrigin returns the Supabase origin or null when missing or invalid", () => {
  const original = process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = `${project}/storage/v1?foo=bar`;
    assert.equal(getCatalogOrigin(), project);

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    assert.equal(getCatalogOrigin(), null);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    assert.equal(getCatalogOrigin(), null);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "not-a-valid-url";
    assert.equal(getCatalogOrigin(), null);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "mailto:test@example.com";
    assert.equal(getCatalogOrigin(), null);
  } finally {
    if (original === undefined) {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    } else {
      process.env.NEXT_PUBLIC_SUPABASE_URL = original;
    }
  }
});
