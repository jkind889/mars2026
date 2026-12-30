"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useCart } from "@/components/cart-provider";
import { MAX_QUANTITY } from "@/lib/cart-items";
import { useCartPosters } from "./use-cart-posters";
import { formatPrice, sizeLabel, type WallPoster } from "@/lib/wall";
import styles from "./wall-cart.module.css";

type CartProps = {
  archive: boolean;
  posters: WallPoster[];
  onEdit: (poster: WallPoster, variantId: number) => void;
  onClose: () => void;
};

export function WallCart({ archive, posters, onEdit, onClose }: CartProps) {
  const {
    items,
    isHydrated,
    updateQuantity,
    removeItem,
    changeVariant,
    getCheckoutAttemptId,
    resetCheckoutAttempt,
  } = useCart();
  const { choices, status, retry } = useCartPosters(posters, items);
  const [checkoutError, setCheckoutError] = useState("");
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    setCheckoutError("");
    setPending(false);
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [items]);

  if (!isHydrated || !items.length) {
    return (
      <section className={styles.cart}>
        <div className={styles.empty}>
          <p role="status">
            {isHydrated ? "Your cart is empty" : "Loading your cart…"}
          </p>
          {isHydrated && (
            <button className={styles.primary} onClick={onClose}>
              {archive ? "Browse the archive" : "Explore the wall"}
            </button>
          )}
        </div>
      </section>
    );
  }

  const lines = items.map((item) => ({
    ...item,
    ...choices.get(item.variantId),
  }));
  const subtotal = lines.reduce(
    (sum, line) => sum + (line.variant?.price_cents ?? 0) * line.quantity,
    0,
  );
  const currency = lines[0].variant?.currency.toLowerCase();
  let issue = "";
  if (lines.some((line) => !line.variant)) {
    issue = "Remove unavailable prints before checkout.";
  } else if (
    lines.some((line) => line.variant?.currency.toLowerCase() !== currency)
  ) {
    issue = "Check out prints in one currency at a time.";
  } else if (lines.length > 50) {
    issue = "Choose up to 50 different prints or sizes per order.";
  }

  async function checkout() {
    if (issue || status !== "ready" || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setCheckoutError("");
    try {
      const checkoutAttemptId = getCheckoutAttemptId();
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkoutAttemptId, items }),
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (payload.resetCheckoutAttempt) resetCheckoutAttempt(checkoutAttemptId);
      if (response.status === 401 && payload.loginUrl) {
        window.location.assign(payload.loginUrl);
        return;
      }
      if (!response.ok || !payload.url) {
        throw new Error(payload.error ?? "Checkout could not be started.");
      }
      window.location.assign(payload.url);
    } catch (error) {
      if (controller.signal.aborted) return;
      request.current = null;
      setCheckoutError(
        error instanceof Error
          ? error.message
          : "Checkout could not be started.",
      );
      setPending(false);
    }
  }

  return (
    <section className={styles.cart} aria-label="Shopping cart">
      <div className={styles.selections}>
        <div className={styles.items}>
          {lines.map(({ variantId, quantity, poster, variant }) => {
            if (!variant || !poster) {
              return (
                <article key={variantId} className={styles.unavailable}>
                  <p>This print or size is no longer available.</p>
                  <button
                    disabled={pending}
                    onClick={() => removeItem(variantId)}
                  >
                    Remove
                  </button>
                </article>
              );
            }

            const image = poster.preview || poster.thumbnail;
            return (
              <article key={variantId}>
                <button
                  className={styles.print}
                  disabled={pending}
                  aria-label={`Edit ${poster.title}, ${variant.label}`}
                  onClick={() => onEdit(poster, variantId)}
                >
                  {image ? (
                    // Supabase serves an already resized preview for the shared transition.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image}
                      alt={poster.title}
                      data-cart-poster={poster.id}
                      draggable={false}
                    />
                  ) : (
                    <span>Preview unavailable</span>
                  )}
                </button>
                <h2>{poster.title}</h2>
                <select
                  aria-label={`Print size for ${poster.title}`}
                  disabled={pending}
                  value={variantId}
                  onChange={(event) =>
                    changeVariant(variantId, Number(event.target.value))
                  }
                >
                  {poster.variants.map((option) => (
                    <option key={option.id} value={option.id}>
                      {sizeLabel(option.label) === option.label
                        ? option.label
                        : sizeLabel(option.label) + " Matte"}
                    </option>
                  ))}
                </select>
                <div className={styles.adjust}>
                  <div className={styles.step}>
                    <button
                      disabled={pending || quantity <= 1}
                      aria-label={`Decrease quantity of ${poster.title}`}
                      onClick={() => updateQuantity(variantId, quantity - 1)}
                    >
                      <Minus size={16} />
                    </button>
                    <span>{quantity}</span>
                    <button
                      disabled={pending || quantity >= MAX_QUANTITY}
                      aria-label={`Increase quantity of ${poster.title}`}
                      onClick={() => updateQuantity(variantId, quantity + 1)}
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                  <button
                    disabled={pending}
                    aria-label={`Remove ${poster.title}, ${variant.label}`}
                    onClick={() => removeItem(variantId)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <strong>
                  {formatPrice(
                    variant.price_cents * quantity,
                    variant.currency,
                  )}
                </strong>
              </article>
            );
          })}
        </div>
      </div>
      <footer className={styles.footer}>
        <div className={styles.total} aria-live="polite">
          <span>Subtotal</span>
          <strong>
            {!issue && currency ? formatPrice(subtotal, currency) : "—"}
          </strong>
        </div>
        {status === "error" ? (
          <p role="alert">
            Couldn’t check availability. <button onClick={retry}>Retry</button>
          </p>
        ) : (
          (issue || checkoutError) && (
            <p role="alert">{issue || checkoutError}</p>
          )
        )}
        <button
          className={styles.primary}
          disabled={!!issue || status !== "ready" || pending}
          onClick={checkout}
        >
          {pending
            ? "Redirecting…"
            : status === "checking"
              ? "Checking availability…"
              : "Checkout"}
        </button>
      </footer>
    </section>
  );
}
