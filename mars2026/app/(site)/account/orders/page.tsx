import { createClient, getServerClaims } from "@/lib/supabase/server";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import styles from "@/components/site-studio.module.css";

function formatCurrency(totalCents: number, currency = "usd") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(totalCents / 100);
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

async function OrdersList() {
  const [claims, supabase] = await Promise.all([
    getServerClaims(),
    createClient(),
  ]);
  const userId = claims?.sub;

  if (!userId) {
    return (
      <section className={styles.emptyPanel}>
        <h2>Sign in to view your orders</h2>
        <p>Your completed print orders and receipts appear here.</p>
        <div className={styles.emptyActions}>
          <Link
            href="/auth/login?returnTo=%2Faccount%2Forders"
            className={styles.primaryBtn}
          >
            Log in
          </Link>
          <Link href="/" className={styles.secondaryBtn}>
            Explore poster wall
          </Link>
        </div>
      </section>
    );
  }

  const { data: orders, error } = await supabase
    .from("orders")
    .select(
      `
      id,
      order_number,
      fulfillment_status,
      payment_status,
      total_cents,
      currency,
      created_at,
      order_items (
        id,
        quantity,
        unit_price_cents,
        poster_title_snapshot,
        variant_label_snapshot
      )
      `,
    )
    .eq("user_id", userId)
    .eq("payment_status", "paid")
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <section className={styles.emptyPanel}>
        <h2>Couldn&apos;t load orders</h2>
        <p>Please refresh and try again in a moment.</p>
      </section>
    );
  }

  if (!orders?.length) {
    return (
      <section className={styles.emptyPanel}>
        <h2>No completed orders yet</h2>
        <p>Once you purchase a print, your order details will show up here.</p>
        <div className={styles.emptyActions}>
          <Link href="/" className={styles.primaryBtn}>
            Explore poster wall
          </Link>
          <Link href="/archive" className={styles.secondaryBtn}>
            Browse archive
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className={styles.ordersList}>
      {orders.map((order) => (
        <section key={order.id} className={styles.orderCard}>
          <header className={styles.orderHead}>
            <div>
              <h2 className={styles.orderNumber}>
                Order {order.order_number ?? `#${order.id}`}
              </h2>
              <p className={styles.orderDate}>{formatDate(order.created_at)}</p>
            </div>
            <div className={styles.orderSummary}>
              <p className={styles.orderTotal}>
                {formatCurrency(order.total_cents, order.currency)}
              </p>
            </div>
          </header>

          <div className={styles.statusRow}>
            <span
              className={`${styles.pill} ${
                order.payment_status === "paid" ? styles.pillPaid : ""
              }`}
            >
              Payment: {order.payment_status}
            </span>
            <span
              className={`${styles.pill} ${
                order.fulfillment_status === "fulfilled" ||
                order.fulfillment_status === "shipped"
                  ? styles.pillPaid
                  : styles.pillPending
              }`}
            >
              Fulfillment: {order.fulfillment_status}
            </span>
          </div>

          <ul className={styles.itemsList}>
            {order.order_items?.map((item) => (
              <li key={item.id} className={styles.itemRow}>
                <div>
                  <p className={styles.itemTitle}>
                    {item.poster_title_snapshot ?? "Untitled poster"}
                  </p>
                  <p className={styles.itemVariant}>
                    {item.variant_label_snapshot ?? "Print"} × {item.quantity}
                  </p>
                </div>
                <p className={styles.itemPrice}>
                  {formatCurrency(
                    item.unit_price_cents * item.quantity,
                    order.currency,
                  )}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function AccountOrdersPage() {
  return (
    <main className={styles.accountPage}>
      <header className={styles.accountHead}>
        <div>
          <h1>Your orders</h1>
          <p className={styles.accountMeta}>
            Completed print orders and fulfillment status.
          </p>
        </div>
        <Link href="/" className={styles.backLink}>
          <ArrowLeft size={15} />
          Poster wall
        </Link>
      </header>

      <Suspense
        fallback={
          <section className={styles.emptyPanel}>
            <p role="status">Loading orders…</p>
          </section>
        }
      >
        <OrdersList />
      </Suspense>
    </main>
  );
}
