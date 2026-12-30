import { useEffect, useMemo, useState } from "react";
import type { CartItem } from "@/components/cart-provider";
import type { WallPoster, WallVariant } from "@/lib/wall";

export function useCartPosters(posters: WallPoster[], items: CartItem[]) {
  const [updated, setUpdated] = useState<Map<number, WallVariant[]>>();
  const [refresh, setRefresh] = useState(0);
  const [status, setStatus] = useState<"ready" | "checking" | "error">("ready");

  // Check all sizes of the selected posters together, without querying again
  // for each quantity change. The server always rechecks prices at checkout.
  const ids = new Set(items.map((item) => item.variantId));
  const posterIds = posters
    .filter((poster) => poster.variants.some((v) => ids.has(v.id)))
    .map((poster) => poster.id)
    .join(",");

  useEffect(() => {
    if (!posterIds) return;
    const controller = new AbortController();
    const { signal } = controller;
    const check = async () => {
      setStatus("checking");
      try {
        // Only a stale cart or a focus refresh needs the browser database client.
        const { createClient } = await import("@/lib/supabase/client");
        if (signal.aborted) return;
        const selected = posterIds.split(",").map(Number);
        const { data, error } = await createClient()
          .from("variants")
          .select(
            "id, poster_id, label, price_cents, currency, posters!inner(status)",
          )
          .in("poster_id", selected)
          .eq("is_active", true)
          .eq("posters.status", "active")
          .order("price_cents")
          .abortSignal(signal);
        if (signal.aborted) return;
        if (error || !data) throw new Error();
        // Include even the posters whose last size was just deactivated.
        const variants = new Map<number, WallVariant[]>(
          selected.map((id) => [id, []]),
        );
        for (const row of data) {
          variants.get(row.poster_id)?.push({
            id: row.id,
            label: row.label || "Print",
            currency: row.currency,
            price_cents: row.price_cents,
          });
        }
        setUpdated(variants);
        setStatus("ready");
      } catch {
        if (!signal.aborted) setStatus("error");
      }
    };
    // The wall already includes a fresh server-rendered catalog on first load.
    if (performance.now() > 60_000 || refresh) void check();
    const onFocus = () => setRefresh((n) => n + 1);
    window.addEventListener("focus", onFocus);
    return () => {
      controller.abort();
      window.removeEventListener("focus", onFocus);
    };
  }, [posterIds, refresh]);

  const choices = useMemo(() => {
    const result = new Map<
      number,
      { poster: WallPoster; variant: WallVariant }
    >();
    for (const original of posters) {
      // Only offer sizes the wall's detail viewer can also open.
      const live = updated?.get(original.id);
      const poster = live
        ? {
            ...original,
            variants: live.filter((v) =>
              original.variants.some((option) => option.id === v.id),
            ),
          }
        : original;
      for (const variant of poster.variants)
        result.set(variant.id, { poster, variant });
    }
    return result;
  }, [posters, updated]);

  return { choices, status, retry: () => setRefresh((n) => n + 1) };
}
