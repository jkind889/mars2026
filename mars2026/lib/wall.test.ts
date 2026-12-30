import assert from "node:assert/strict";
import test from "node:test";
import {
  compactWallCatalog,
  formatPrice,
  hydrateWallCatalog,
  posterPreviewPrefetchUrl,
  posterPreviewSrcSet,
  posterThumbSrcSet,
  sizeLabel,
  type WallPoster,
} from "./wall";

test("price labels retain fractional amounts and respect currency", () => {
  assert.equal(formatPrice(2500, "usd"), "$25");
  assert.equal(formatPrice(2550, "USD"), "$25.50");
  assert.equal(formatPrice(2512, "eur"), "€25.12");
});

test("only shorten standard matte print dimensions", () => {
  assert.equal(sizeLabel("11x17 Matte"), "11 × 17″");
  assert.equal(sizeLabel("17 X 11 matte"), "17 × 11″");
  assert.equal(sizeLabel("18x24 Gloss"), "18x24 Gloss");
  assert.equal(sizeLabel("A3"), "A3");
});

test("compactWallCatalog and hydrateWallCatalog round-trip Supabase render URLs", () => {
  const base =
    "https://test.supabase.co/storage/v1/render/image/public/poster-preview-images/vvon/abc.jpg";
  const posters: WallPoster[] = [
    {
      id: 1,
      slug: "vvon",
      title: "govvon",
      description: null,
      collection: null,
      thumbnail: `${base}?width=480&height=480&resize=contain&quality=72`,
      preview: `${base}?width=1200&height=1200&resize=contain&quality=86`,
      variants: [
        { id: 10, label: "12x18 Matte", price_cents: 2000, currency: "usd" },
      ],
    },
    {
      id: 2,
      slug: "empty",
      title: "Empty",
      description: null,
      collection: null,
      thumbnail: null,
      preview: null,
      variants: [],
    },
  ];
  const compact = compactWallCatalog(posters);
  assert.equal(
    compact.renderRoot,
    "https://test.supabase.co/storage/v1/render/image/public/poster-preview-images/",
  );
  assert.equal(compact.posters[0].imagePath, "vvon/abc.jpg");
  assert.equal(compact.posters[1].imagePath, null);
  assert.deepEqual(hydrateWallCatalog(compact), posters);
});

test("responsive srcSet helpers build bounded Supabase render tiers", () => {
  const thumb =
    "https://test.supabase.co/storage/v1/render/image/public/poster-preview-images/vvon/abc.jpg?width=480&height=480&resize=contain&quality=72";
  const prev =
    "https://test.supabase.co/storage/v1/render/image/public/poster-preview-images/vvon/abc.jpg?width=1200&height=1200&resize=contain&quality=86";

  const thumbSet = posterThumbSrcSet(thumb);
  assert.ok(thumbSet?.includes("width=280&height=280&resize=contain&quality=72 210w"));
  assert.ok(thumbSet?.includes("width=360&height=360&resize=contain&quality=72 270w"));
  assert.ok(thumbSet?.includes("width=480&height=480&resize=contain&quality=72 360w"));

  const prevSet = posterPreviewSrcSet(prev);
  assert.ok(prevSet?.includes("width=900&height=900&resize=contain&quality=78 680w"));
  assert.ok(prevSet?.includes("width=1200&height=1200&resize=contain&quality=76 900w"));

  assert.ok(posterPreviewPrefetchUrl(prev, 390)?.includes("width=900"));
  assert.ok(posterPreviewPrefetchUrl(prev, 1440)?.includes("width=1200"));
  assert.equal(posterThumbSrcSet(null), undefined);
  assert.equal(posterThumbSrcSet("https://example.com/a.jpg"), undefined);
});
