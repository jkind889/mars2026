export type WallVariant = {
  id: number;
  label: string;
  price_cents: number;
  currency: string;
};

export type WallPoster = {
  id: number;
  slug: string;
  title: string;
  description: string | null;
  collection: string | null;
  thumbnail: string | null;
  preview: string | null;
  variants: WallVariant[];
};

export type CompactWallPoster = Omit<WallPoster, "thumbnail" | "preview"> & {
  imagePath: string | null;
};

export type CompactWallCatalog = {
  renderRoot: string;
  posters: CompactWallPoster[];
};

const RENDER_MARKER = "/storage/v1/render/image/public/";

export const WALL_THUMB_SIZES = "(max-width: 760px) 92px, 180px";
export const ARCHIVE_THUMB_SIZES =
  "(max-width: 520px) 48vw, (max-width: 730px) 32vw, (max-width: 940px) 24vw, 19vw";
export const VIEWER_PREVIEW_SIZES = "(max-width: 760px) 92vw, min(70vw, 900px)";

function splitRenderUrl(url: string | null) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const markerIndex = parsed.pathname.indexOf(RENDER_MARKER);
    if (markerIndex === -1) return null;
    const afterMarker = parsed.pathname.slice(
      markerIndex + RENDER_MARKER.length,
    );
    const slash = afterMarker.indexOf("/");
    if (slash <= 0 || slash === afterMarker.length - 1) return null;
    const bucket = afterMarker.slice(0, slash + 1);
    const imagePath = afterMarker.slice(slash + 1);
    return {
      renderRoot: `${parsed.origin}${RENDER_MARKER}${bucket}`,
      imagePath,
    };
  } catch {
    return null;
  }
}

export function renderImageUrl(
  renderRoot: string,
  imagePath: string,
  size: number,
  quality: number,
) {
  return `${renderRoot}${imagePath}?width=${size}&height=${size}&resize=contain&quality=${quality}`;
}

export function supabaseRenderUrl(url: string, size: number, quality: number) {
  const parts = splitRenderUrl(url);
  if (!parts) return url;
  return renderImageUrl(parts.renderRoot, parts.imagePath, size, quality);
}

export function posterThumbSrcSet(thumbnail: string | null) {
  const parts = splitRenderUrl(thumbnail);
  if (!parts) return undefined;
  return [
    `${renderImageUrl(parts.renderRoot, parts.imagePath, 280, 72)} 210w`,
    `${renderImageUrl(parts.renderRoot, parts.imagePath, 360, 72)} 270w`,
    `${renderImageUrl(parts.renderRoot, parts.imagePath, 480, 72)} 360w`,
  ].join(", ");
}

export function posterPreviewSrcSet(preview: string | null) {
  const parts = splitRenderUrl(preview);
  if (!parts) return undefined;
  return [
    `${renderImageUrl(parts.renderRoot, parts.imagePath, 900, 78)} 680w`,
    `${renderImageUrl(parts.renderRoot, parts.imagePath, 1200, 76)} 900w`,
  ].join(", ");
}

export function posterPreviewPrefetchUrl(
  preview: string | null,
  viewportWidth = 1280,
) {
  if (!preview) return null;
  return viewportWidth <= 760
    ? supabaseRenderUrl(preview, 900, 78)
    : supabaseRenderUrl(preview, 1200, 76);
}

export function compactWallCatalog(posters: WallPoster[]): CompactWallCatalog {
  let renderRoot = "";
  const compact: CompactWallPoster[] = posters.map(
    ({ id, slug, title, description, collection, thumbnail, preview, variants }) => {
      const parts = splitRenderUrl(thumbnail ?? preview);
      if (parts && !renderRoot) renderRoot = parts.renderRoot;
      const imagePath =
        parts && parts.renderRoot === renderRoot ? parts.imagePath : null;
      return {
        id,
        slug,
        title,
        description,
        collection,
        imagePath,
        variants,
      };
    },
  );
  return { renderRoot, posters: compact };
}

export function hydrateWallCatalog(catalog: CompactWallCatalog): WallPoster[] {
  const { renderRoot, posters } = catalog;
  return posters.map(
    ({ id, slug, title, description, collection, imagePath, variants }) => ({
      id,
      slug,
      title,
      description,
      collection,
      thumbnail:
        renderRoot && imagePath
          ? renderImageUrl(renderRoot, imagePath, 480, 72)
          : null,
      preview:
        renderRoot && imagePath
          ? renderImageUrl(renderRoot, imagePath, 1200, 86)
          : null,
      variants,
    }),
  );
}

export function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 ? 2 : 0,
  }).format(cents / 100);
}

export function sizeLabel(label: string) {
  return label.replace(/^(\d+)\s*x\s*(\d+)\s+matte$/i, "$1 × $2″");
}
