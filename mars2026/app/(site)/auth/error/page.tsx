import Link from "next/link";
import { Suspense } from "react";
import styles from "@/components/site-studio.module.css";

async function ErrorContent({
  searchParams,
}: {
  searchParams: Promise<{ error: string }>;
}) {
  const params = await searchParams;

  return (
    <p className={styles.statusCopy}>
      {params?.error
        ? `Code error: ${params.error}`
        : "An unspecified error occurred."}
    </p>
  );
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ error: string }>;
}) {
  return (
    <main className={styles.authStage}>
      <div className={styles.authCard}>
        <header className={styles.authHeader}>
          <h1>Something went wrong</h1>
          <p>We couldn&apos;t finish that authentication step.</p>
        </header>
        <Suspense fallback={null}>
          <ErrorContent searchParams={searchParams} />
        </Suspense>
        <div className={styles.statusActions}>
          <Link href="/auth/login" className={styles.primaryBtn}>
            Back to log in
          </Link>
        </div>
      </div>
    </main>
  );
}
