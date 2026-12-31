"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronLeft, ShoppingBag } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { panelPath, posterPath, wallRoute, type WallPanel } from "@/lib/wall-route";
import {
  hydrateWallCatalog,
  type CompactWallCatalog,
  type WallPoster,
} from "@/lib/wall";
import { PosterViewer } from "./poster-viewer";
import { WallArchive } from "./wall-archive";
import { WallCart } from "./wall-cart";
import { WallMenu } from "./wall-menu";
import { WallSurface, type WallSurfaceHandle } from "./wall-surface";
import {
  fly,
  position,
  visibleImages,
  type ImagePosition,
} from "./transitions";
import styles from "./poster-wall.module.css";

// Delay each gallery until first use, then preserve its local state on back.
function useVisited(active: boolean) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  return active || visited;
}

export function PosterWall({ catalog }: { catalog: CompactWallCatalog }) {
  const posters = useMemo(() => hydrateWallCatalog(catalog), [catalog]);
  const path = usePathname();
  const query = useSearchParams();
  const { itemCount, isHydrated } = useCart();
  const [resetKey, setResetKey] = useState(0);
  const root = useRef<HTMLElement>(null);
  const surface = useRef<WallSurfaceHandle>(null);
  const bag = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLImageElement | null>(null);
  const originWallKey = useRef<string | null>(null);
  const originWallPosterId = useRef<number | null>(null);
  const originWallKeyboard = useRef(false);
  const sources = useRef(new Map<number, ImagePosition>());
  const [editPoster, setEditPoster] = useState<WallPoster | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [selection, setSelection] = useState<WallPoster[] | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { archive, mode, poster, panel } = wallRoute(
    path,
    query.get("view"),
    posters,
  );
  const previousArchive = useRef(archive);
  const suffix = archive ? "?view=archive" : "";
  const showWall = useVisited(mode === "wall");
  const showArchive = useVisited(mode === "archive");
  const browsing = mode === "wall" || mode === "archive";
  const editId = mode === "detail" ? editing : null;

  const setPanel = useCallback(
    (next: WallPanel | null) => {
      const target = next ? panelPath(next, archive) : archive ? "/archive" : "/";
      if (next && !panel) {
        window.history.pushState({ fromWall: true }, "", target);
      } else {
        window.history.replaceState(
          window.history.state?.fromWall ? { fromWall: true } : null,
          "",
          target,
        );
      }
    },
    [archive, panel],
  );

  const sequence =
    archive && poster && !editId && selection?.includes(poster)
      ? selection
      : posters;
  const index = poster ? sequence.indexOf(poster) : -1;
  const canBrowse = sequence.length > 1 && !editId;
  const prevPreview =
    poster && canBrowse
      ? (sequence[(index - 1 + sequence.length) % sequence.length]?.preview ??
        null)
      : null;
  const nextPreview =
    poster && canBrowse
      ? (sequence[(index + 1) % sequence.length]?.preview ?? null)
      : null;
  const prefetchUrls = useMemo(
    () => (canBrowse ? [prevPreview, nextPreview] : undefined),
    [canBrowse, prevPreview, nextPreview],
  );

  const switchView = useCallback(() => {
    window.history.pushState(null, "", archive ? "/" : "/archive");
  }, [archive]);

  const capture = useCallback(() => {
    sources.current.clear();
    if (mode === "wall") {
      const visible = surface.current?.getVisiblePositions();
      if (visible) {
        for (const [id, pos] of visible) sources.current.set(id, pos);
      }
      return;
    }
    if (!root.current) return;
    for (const [id, img] of visibleImages(root.current, mode)) {
      sources.current.set(id, position(img));
    }
  }, [mode]);

  // Use the browser history API so navigating the gallery never remounts the
  // surface. Both views keep their scroll, zoom and filters while hidden.
  const open = useCallback(
    (
      p: WallPoster,
      source: HTMLImageElement | null,
      results: WallPoster[] | null = null,
    ) => {
      if (source) sources.current.set(p.id, position(source));
      opener.current =
        source?.closest("button") ?? (document.activeElement as HTMLElement);
      setSelection(results);
      origin.current = source;
      originWallKey.current = null;
      originWallPosterId.current = null;
      originWallKeyboard.current = false;
      window.history.pushState({ fromWall: true }, "", posterPath(p, archive));
    },
    [archive],
  );

  const openFromWall = useCallback(
    (
      p: WallPoster,
      source: ImagePosition,
      tileKey?: string,
      viaKeyboard = false,
    ) => {
      sources.current.set(p.id, source);
      opener.current = null;
      setSelection(null);
      origin.current = null;
      originWallKey.current = tileKey ?? null;
      originWallPosterId.current = p.id;
      originWallKeyboard.current = viaKeyboard;
      window.history.pushState({ fromWall: true }, "", posterPath(p, archive));
    },
    [archive],
  );

  const close = useCallback(() => {
    capture();
    if (window.history.state?.fromWall || window.history.state?.fromCart) {
      window.history.back();
    } else {
      window.history.replaceState(
        null,
        "",
        editId ? "/cart" + suffix : archive ? "/archive" : "/",
      );
    }
  }, [archive, capture, editId, suffix]);

  function showCart() {
    capture();
    if (browsing) {
      origin.current = null;
      opener.current = document.activeElement as HTMLElement;
      window.history.pushState({ fromWall: true }, "", "/cart" + suffix);
    } else
      window.history.replaceState(
        { fromWall: !!window.history.state?.fromWall },
        "",
        "/cart" + suffix,
      );
  }

  function edit(p: WallPoster, variantId: number) {
    capture();
    // Cart availability may have been refreshed since the wall loaded.
    setEditPoster(p);
    setEditing(variantId);
    window.history.pushState(
      { fromCart: variantId },
      "",
      posterPath(p, archive, variantId),
    );
  }

  const [routeActive, setRouteActive] = useState(true);

  // Next.js cacheComponents can keep previously visited routes mounted inside a
  // hidden React Activity boundary; keep overlays unmounted while hidden.
  useLayoutEffect(() => {
    setRouteActive(true);
    return () => setRouteActive(false);
  }, []);

  useEffect(() => {
    const restore = (event: PopStateEvent) =>
      setEditing(event.state?.fromCart ?? null);
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);

  useLayoutEffect(() => {
    if (!routeActive) return;
    const gallery = root.current;
    if (!gallery) return;
    if (sources.current.size) {
      if (mode === "wall") {
        for (const [id, from] of sources.current) {
          const preferred =
            id === originWallPosterId.current
              ? (originWallKey.current ?? undefined)
              : undefined;
          const to = surface.current?.getPosterPosition(id, preferred);
          if (to) fly(from, to.rect);
        }
      } else {
        const targets = visibleImages(gallery, mode);
        const original = origin.current;
        if (
          browsing &&
          original?.isConnected &&
          original.getBoundingClientRect().width
        ) {
          targets.set(
            Number(
              original.dataset.wallPoster ?? original.dataset.archivePoster,
            ),
            original,
          );
        }
        for (const [id, from] of sources.current) {
          const to = targets.get(id);
          if (to) fly(from, to);
        }
      }
      sources.current.clear();
    }
    if (browsing) {
      // Focus the region, not the search field, to keep phone keyboards closed.
      if (previousArchive.current !== archive) {
        gallery
          .querySelector<HTMLElement>('[data-view="' + mode + '"]')
          ?.focus({ preventScroll: true });
      } else if (
        mode === "wall" &&
        originWallKeyboard.current &&
        originWallPosterId.current !== null
      ) {
        surface.current?.focusPoster(originWallPosterId.current);
      } else {
        opener.current?.focus({ preventScroll: true });
      }
      previousArchive.current = archive;
      opener.current = null;
      origin.current = null;
      originWallKeyboard.current = false;
    } else {
      back.current?.focus({ preventScroll: true });
    }
  }, [routeActive, mode, browsing, archive]);

  useEffect(() => {
    if (mode !== "cart") return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLSelectElement))
        close();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [mode, close]);

  return (
    <main ref={root} className={styles.gallery} aria-label="MARS poster wall">
      <div className={styles.workspace} inert={!browsing}>
        <WallMenu
          active={browsing}
          archive={archive}
          panel={panel}
          count={isHydrated ? itemCount : 0}
          onPanel={setPanel}
          onSwitch={switchView}
          onCart={showCart}
          onReset={() => setResetKey((k) => k + 1)}
        />
        <div className={styles.canvas}>
          {showWall && (
            <WallSurface
              ref={surface}
              posters={posters}
              active={mode === "wall"}
              onOpen={openFromWall}
              resetKey={resetKey}
            />
          )}
          {!archive && !posters.length && (
            <div className={styles.message}>
              No posters have been added yet.
            </div>
          )}
          {showArchive && (
            <WallArchive
              posters={posters}
              active={archive}
              onExplore={switchView}
              onOpen={open}
            />
          )}
        </div>
      </div>
      {!browsing && (
        <div className={styles.header}>
          <button ref={back} className={styles.back} onClick={close}>
            <ChevronLeft size={19} />
            {editId ? "Cart" : archive ? "Archive" : "Wall"}
          </button>
          {mode === "cart" && <h1 className={styles.cartTitle}>Your cart</h1>}
          {poster && (
            <span className={styles.position}>
              {index + 1} / {sequence.length}
            </span>
          )}
          {mode !== "cart" && !editId && (
            <button ref={bag} className={styles.bag} onClick={showCart}>
              <ShoppingBag size={18} /> Cart <b>{isHydrated ? itemCount : 0}</b>
            </button>
          )}
        </div>
      )}
      {routeActive && poster && (
        <PosterViewer
          key={poster.id}
          poster={editId && editPoster?.id === poster.id ? editPoster : poster}
          variantId={Number(query.get("variant"))}
          editId={editId}
          getInitialAspect={() => surface.current?.getAspect(poster.id) ?? null}
          onSelect={(id) => {
            window.history.replaceState(
              editId
                ? { fromCart: editId }
                : { fromWall: !!window.history.state?.fromWall },
              "",
              posterPath(poster, archive, id),
            );
          }}
          onClose={close}
          canBrowse={canBrowse}
          prefetchUrls={prefetchUrls}
          onBrowse={(step) => {
            const next =
              sequence[(index + step + sequence.length) % sequence.length];
            window.history.replaceState(
              { fromWall: !!window.history.state?.fromWall },
              "",
              posterPath(next, archive),
            );
          }}
          onAdded={(img) => {
            if (bag.current) fly(position(img), bag.current, true);
          }}
        />
      )}
      {routeActive && mode === "cart" && (
        <WallCart
          archive={archive}
          posters={posters}
          onEdit={edit}
          onClose={close}
        />
      )}
    </main>
  );
}
