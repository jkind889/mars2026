"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import type { CatalogPoster } from "@/lib/wall-catalog";
import { posterPath } from "@/lib/wall-route";

type ArchivePoster = Omit<CatalogPoster, "variants" | "description">;

const yearFormat = new Intl.DateTimeFormat("en-US", { year: "numeric" });

function posterYear(createdAt: string | null) {
  if (!createdAt) return "—";

  return yearFormat.format(new Date(createdAt));
}

function posterFocus(collection: string | null) {
  return collection?.trim() || "Poster · Print";
}

export default function ArchiveList({ posters }: { posters: ArchivePoster[] }) {
  const [activeId, setActiveId] = useState(posters[0]?.id ?? null);
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useState<"list" | "grid">("list");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const rows = useMemo(
    () =>
      posters.map((poster, index) => {
        const year = posterYear(poster.created_at);
        return {
          ...poster,
          year,
          number: String(index + 1).padStart(2, "0"),
          href: posterPath(poster, true),
          search: [poster.title, poster.collection, year]
            .join(" ")
            .toLocaleLowerCase(),
        };
      }),
    [posters],
  );
  const filteredPosters = useMemo(
    () =>
      normalizedQuery
        ? rows.filter((row) => row.search.includes(normalizedQuery))
        : rows,
    [normalizedQuery, rows],
  );
  const activePoster =
    filteredPosters.find((poster) => poster.id === activeId) ??
    filteredPosters[0];
  const activePreviewUrl = activePoster?.preview;
  const resultCount = `${filteredPosters.length
    .toString()
    .padStart(2, "0")} of ${posters.length.toString().padStart(2, "0")}`;

  return (
    <section className="archive-workspace" aria-label="Poster archive list">
      <div className="archive-catalog">
        <div className="archive-toolbar">
          <div
            className="archive-search"
            role="search"
            aria-label="Search poster archive"
          >
            <div className="archive-search-meta">
              <label htmlFor="archive-search">Search archive</label>
              <span role="status" aria-live="polite">
                {resultCount} posters
              </span>
            </div>
            <Input
              id="archive-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Title, collection, or year"
              autoComplete="off"
              aria-controls="archive-results"
            />
          </div>
          <div className="archive-layout-toggle" aria-label="Archive layout">
            <button
              type="button"
              className={layout === "list" ? "is-active" : ""}
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
            >
              List
            </button>
            <button
              type="button"
              className={layout === "grid" ? "is-active" : ""}
              aria-pressed={layout === "grid"}
              onClick={() => setLayout("grid")}
            >
              Grid
            </button>
          </div>
        </div>

        <div className="archive-preview-mobile" aria-hidden="true">
          {activePreviewUrl ? (
            <img src={activePreviewUrl} alt="" />
          ) : (
            <div className="archive-preview-fallback">
              {normalizedQuery ? "No match" : "MARS"}
            </div>
          )}
        </div>

        <div className={`archive-results-wrap is-${layout}`}>
          {layout === "list" && (
            <div className="archive-table-wrap">
              <div className="archive-table-head" aria-hidden="true">
                <span>No.</span>
                <span>Title</span>
                <span>Collection</span>
                <span>Year</span>
              </div>

              <div className="archive-table" id="archive-results">
                {filteredPosters.length ? (
                  filteredPosters.map((poster) => (
                    <Link
                      className={`archive-row${poster.id === activePoster?.id ? " is-active" : ""}`}
                      prefetch={false}
                      href={poster.href}
                      key={poster.id}
                      onFocus={() => setActiveId(poster.id)}
                      onMouseEnter={() => setActiveId(poster.id)}
                    >
                      <span className="archive-row-number">
                        {poster.number}
                      </span>
                      <span className="archive-row-title">{poster.title}</span>
                      <span className="archive-row-focus">
                        {posterFocus(poster.collection)}
                      </span>
                      <span className="archive-row-year">{poster.year}</span>
                    </Link>
                  ))
                ) : (
                  <p className="archive-search-empty">
                    No posters match &ldquo;{query.trim()}&rdquo;.
                  </p>
                )}
              </div>
            </div>
          )}
          {layout === "grid" ? (
            <div className="archive-grid" id="archive-results">
              {filteredPosters.length ? (
                filteredPosters.map((poster) => (
                  <Link
                    className="archive-card"
                    prefetch={false}
                    href={poster.href}
                    key={poster.id}
                  >
                    <div className="archive-card-image">
                      {poster.thumbnail ? (
                        <img loading="lazy" src={poster.thumbnail} alt="" />
                      ) : (
                        <span>MARS</span>
                      )}
                    </div>
                    <div className="archive-card-meta">
                      <span>{poster.title}</span>
                      <span>{poster.year}</span>
                    </div>
                    <span className="archive-card-focus">
                      {posterFocus(poster.collection)}
                    </span>
                  </Link>
                ))
              ) : (
                <p className="archive-search-empty">
                  No posters match &ldquo;{query.trim()}&rdquo;.
                </p>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <aside className="archive-preview" aria-live="polite">
        <div className="archive-preview-image">
          {activePreviewUrl ? (
            <img
              key={activePoster.id}
              src={activePreviewUrl}
              alt={activePoster.title}
            />
          ) : (
            <div className="archive-preview-fallback">
              {normalizedQuery ? "No match" : "MARS"}
            </div>
          )}
        </div>
        <div className="archive-preview-caption">
          <span>{activePoster?.title ?? "No matching poster"}</span>
          {activePoster ? (
            <Link prefetch={false} href={activePoster.href}>
              View poster
            </Link>
          ) : null}
        </div>
      </aside>
    </section>
  );
}
