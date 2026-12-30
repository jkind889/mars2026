import Link from "next/link";
import styles from "@/components/site-studio.module.css";

export default function Page() {
  return (
    <main className={styles.authStage}>
      <div className={styles.authCard}>
        <header className={styles.authHeader}>
          <h1>Check your email</h1>
          <p>Confirm your account to sign in.</p>
        </header>
        <p className={styles.statusCopy}>
          You&apos;ve successfully signed up. Open the confirmation link in your
          inbox before signing in.
        </p>
        <div className={styles.statusActions}>
          <Link href="/auth/login" className={styles.primaryBtn}>
            Go to log in
          </Link>
        </div>
      </div>
    </main>
  );
}
