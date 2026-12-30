import { getWallCatalog } from "@/lib/wall-catalog";
import ArchiveList from "@/components/archive-list";
import { cacheLife } from "next/cache";
import { Suspense } from "react";

async function ArchiveYear() {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}

async function ArchivePageContent() {
  const posters = await getWallCatalog().catch(() => null);

  if (!posters) {
    return (
      <main className="archive-page archive-page--message">
        <p>We couldn&apos;t load the archive right now.</p>
      </main>
    );
  }

  return (
    <main className="archive-page">
      <section className="archive-intro" aria-labelledby="archive-title">
        <p className="archive-kicker">Poster archive · Available prints</p>
        <h1 id="archive-title">A collection of printed work.</h1>
        <p>
          Browse every available poster for sale as well as any other poster
          I&apos;ve made.
        </p>
      </section>

      {posters.length ? (
        <ArchiveList
          posters={posters.map(
            ({
              id,
              title,
              slug,
              collection,
              created_at,
              thumbnail,
              preview,
            }) => ({
              id,
              title,
              slug,
              collection,
              created_at,
              thumbnail,
              preview,
            }),
          )}
        />
      ) : (
        <p className="archive-empty">No posters have been added yet.</p>
      )}

      <footer className="archive-footer">
        <span>{posters.length.toString().padStart(2, "0")} posters</span>
        <span>© <ArchiveYear /> MARS</span>
      </footer>
    </main>
  );
}

export default function ArchivePage() {
  return (
    <Suspense
      fallback={
        <main className="archive-page archive-page--message">
          <p>Loading archive...</p>
        </main>
      }
    >
      <ArchivePageContent />
    </Suspense>
  );
}
