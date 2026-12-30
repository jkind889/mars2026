import type { WallPoster } from "./wall";

export function posterPath(
  poster: Pick<WallPoster, "slug">,
  archive = false,
  variantId?: number,
) {
  const path = "/posters/" + encodeURIComponent(poster.slug);
  const params = new URLSearchParams();
  if (archive) params.set("view", "archive");
  if (variantId) params.set("variant", String(variantId));
  return params.size ? path + "?" + params : path;
}

export function wallRoute(
  path: string,
  view: string | null,
  posters: WallPoster[],
) {
  const archive = path === "/archive" || view === "archive";
  const poster = path.startsWith("/posters/")
    ? posters.find((p) => "/posters/" + encodeURIComponent(p.slug) === path)
    : undefined;
  const mode = poster
    ? "detail"
    : path === "/cart"
      ? "cart"
      : archive
        ? "archive"
        : "wall";
  return { archive, poster, mode } as const;
}
