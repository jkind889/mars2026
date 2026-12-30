import { createClient } from "@/lib/supabase/server";
import type { WallPoster } from "@/lib/wall";

export type CatalogPoster = WallPoster & { created_at: string | null };

type CatalogClient = Awaited<ReturnType<typeof createClient>>;

function previewPath(source: string | null, publicRoot: string) {
  if (!source) return null;

  try {
    const url = new URL(source);
    // Drop query parameters and never send a signed URL or a different bucket
    // to the browser. Storage paths in getPublicUrl are already URL-encoded.
    const clean = url.origin + url.pathname;
    if (!clean.startsWith(publicRoot)) return null;
    const path = clean.slice(publicRoot.length);
    if (!path || /%2f|%5c/i.test(path)) return null;
    return path;
  } catch {
    return null;
  }
}

export async function readWallCatalog(
  client: CatalogClient,
): Promise<CatalogPoster[]> {
  // Keep the default left join so prints with no active sizes remain on the wall.
  const { data, error } = await client
    .from("posters")
    .select(
      "id, slug, title, description, collection, created_at, image_url, variants(id, label, price_cents, currency)",
    )
    .eq("status", "active")
    .eq("variants.is_active", true)
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("price_cents", { referencedTable: "variants", ascending: true });

  if (error || !data) {
    throw new Error("We couldn't load the poster wall right now.");
  }

  const bucket = client.storage.from("poster-preview-images");
  const root = bucket.getPublicUrl("").data.publicUrl;
  const renderRoot = root.replace("/object/public/", "/render/image/public/");
  return data.map(
    ({
      id,
      slug,
      title,
      description,
      collection,
      created_at,
      image_url,
      variants,
    }) => {
      const path = previewPath(image_url, root);
      const preview = (size: number, quality: number) =>
        path
          ? `${renderRoot}${path}?width=${size}&height=${size}&resize=contain&quality=${quality}`
          : null;

      return {
        id,
        slug,
        title,
        description,
        created_at,
        collection: collection?.trim() || null,
        thumbnail: preview(480, 72),
        preview: preview(1200, 86),
        variants: variants.map(({ id, label, price_cents, currency }) => ({
          id,
          label: label || "Print",
          price_cents,
          currency,
        })),
      };
    },
  );
}

export async function getWallCatalog(): Promise<CatalogPoster[]> {
  return readWallCatalog(await createClient());
}
