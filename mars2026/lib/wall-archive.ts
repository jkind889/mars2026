import type { WallPoster } from "./wall";

export function filterArchive(
  posters: WallPoster[],
  search: string,
  collection: string | null,
) {
  const words = search.toLowerCase().trim().split(/\s+/);
  const groups = new Map<string, WallPoster[]>();
  const results = posters.filter((p) => {
    const text = [p.title, p.collection, p.slug].join(" ").toLowerCase();
    if (!words.every((word) => text.includes(word))) return false;
    if (p.collection) {
      const group = groups.get(p.collection);
      if (group) group.push(p);
      else groups.set(p.collection, [p]);
    }
    return !collection || p.collection === collection;
  });
  return { results, groups };
}
