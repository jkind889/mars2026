"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { Compass, Layers, List, Search, X } from "lucide-react";
import Link from "next/link";
import { memo, useRef, useState } from "react";
import { filterArchive } from "@/lib/wall-archive";
import {
  ARCHIVE_THUMB_SIZES,
  posterPreviewPrefetchUrl,
  posterThumbSrcSet,
  type WallPoster,
} from "@/lib/wall";
import styles from "./wall-archive.module.css";

const prefetchedPreviews = new Set<string>();

function prefetchPreview(preview: string | null) {
  const url = posterPreviewPrefetchUrl(preview, window.innerWidth);
  if (!url || prefetchedPreviews.has(url)) return;
  prefetchedPreviews.add(url);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
}

type Props = {
  posters: WallPoster[];
  active: boolean;
  onExplore: () => void;
  onOpen: (
    poster: WallPoster,
    image: HTMLImageElement | null,
    results: WallPoster[],
  ) => void;
};

function Thumbnail({
  poster,
  cover = false,
}: {
  poster: WallPoster;
  cover?: boolean;
}) {
  const [src, setSrc] = useState(poster.thumbnail ?? poster.preview);
  if (!src) return <span>{poster.title}</span>;
  const isThumb = src === poster.thumbnail;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- The catalog provides a bounded thumbnail.
    <img
      alt={cover ? "" : poster.title}
      data-archive-poster={cover ? undefined : poster.id}
      loading="lazy"
      decoding="async"
      src={src}
      srcSet={isThumb ? posterThumbSrcSet(src) : undefined}
      sizes={isThumb ? (cover ? "120px" : ARCHIVE_THUMB_SIZES) : undefined}
      onLoad={(e) => {
        const image = e.currentTarget;
        if (!cover)
          image.dataset.wide = String(image.naturalWidth > image.naturalHeight);
      }}
      onError={() => setSrc(src === poster.preview ? null : poster.preview)}
    />
  );
}

export const WallArchive = memo(function WallArchive({
  posters,
  active,
  onExplore,
  onOpen,
}: Props) {
  const [tab, setTab] = useState("posters");
  const [search, setSearch] = useState("");
  const [collection, setCollection] = useState<string | null>(null);
  const printsTab = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const { results, groups } = filterArchive(posters, search, collection);

  function selectTab(next: string, name: string | null = null) {
    setTab(next);
    setCollection(name);
    root.current?.scrollTo(0, 0);
  }

  function showPosters(name: string | null = null) {
    printsTab.current?.focus({ preventScroll: true });
    selectTab("posters", name);
  }

  return (
    <section
      data-view="archive"
      tabIndex={-1}
      ref={root}
      className={styles.archive}
      hidden={!active}
      aria-label="Poster archive"
    >
      <label className={styles.search}>
        <Search size={15} aria-hidden />
        <input
          id="archive-search"
          type="search"
          aria-label="Search posters and collections"
          value={search}
          placeholder="Search posters and collections"
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <Tabs.Root value={tab} onValueChange={(next) => selectTab(next)}>
        <div className={styles.toolbar}>
          <Tabs.List className={styles.tabs} aria-label="Browse archive">
            <Tabs.Trigger value="posters" ref={printsTab}>
              Posters <span>{results.length}</span>
            </Tabs.Trigger>
            <Tabs.Trigger value="collections">
              Collections <span>{groups.size}</span>
            </Tabs.Trigger>
          </Tabs.List>
          <div className={styles.actions}>
            <Link
              href="/archive/list"
              aria-label="Open archive list"
              title="Open archive list"
            >
              <List size={16} />
            </Link>
            <button onClick={onExplore}>
              <Compass size={15} />
              Explore
            </button>
          </div>
        </div>
        <Tabs.Content value="posters">
          {collection && (
            <button
              className={styles.filter}
              onClick={() => showPosters()}
              aria-label={"Clear collection: " + collection}
            >
              {collection}
              <X size={14} />
            </button>
          )}
          <div className={styles.grid}>
            {results.map((poster) => (
              <button
                key={poster.id}
                aria-label={poster.title}
                onPointerDown={() => prefetchPreview(poster.preview)}
                onClick={(e) => {
                  const img = e.currentTarget.querySelector("img");
                  onOpen(poster, img, results);
                }}
              >
                <Thumbnail poster={poster} />
              </button>
            ))}
          </div>
        </Tabs.Content>
        <Tabs.Content value="collections">
          <div className={styles.grid}>
            {[...groups].map(([name, items]) => (
              <button
                key={name}
                className={styles.group}
                onClick={() => showPosters(name)}
              >
                <span className={styles.covers}>
                  {items.slice(0, 4).map((p) => (
                    <Thumbnail key={p.id} poster={p} cover />
                  ))}
                </span>
                <span>
                  <Layers size={16} />
                  {name} <span>{items.length}</span>
                </span>
              </button>
            ))}
          </div>
        </Tabs.Content>
      </Tabs.Root>
      {(tab === "posters" ? !results.length : !groups.size) && (
        <p className={styles.empty} role="status">
          No matching {tab}.{" "}
          <button
            onClick={() => {
              setSearch("");
              showPosters();
            }}
          >
            Show all posters
          </button>
        </p>
      )}
    </section>
  );
});
