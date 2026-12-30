import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getWallCatalog } from "@/lib/wall-catalog";
import { PosterWall } from "./poster-wall";
import styles from "./poster-wall.module.css";

function Message({ children }: { children: React.ReactNode }) {
  return <main className={styles.message}>{children}</main>;
}

async function Catalog({ params }: { params?: Promise<{ slug: string }> }) {
  const [posters, route] = await Promise.all([
    getWallCatalog().catch(() => null),
    params,
  ]);
  if (posters && route && !posters.some((p) => p.slug === route.slug))
    notFound();

  if (!posters) {
    return (
      <Message>
        <p>We couldn’t load the poster wall.</p>
        <form action="/">
          <button>Try again</button>
        </form>
        <Link href="/archive/list">Browse archive</Link>
        <Link href="/contact">Contact</Link>
      </Message>
    );
  }
  return <PosterWall posters={posters} />;
}

export function WallPage({ params }: { params?: Promise<{ slug: string }> }) {
  return (
    <Suspense
      fallback={
        <Message>
          <span role="status">Loading posters…</span>
        </Message>
      }
    >
      <Catalog params={params} />
    </Suspense>
  );
}
