"use client";

import { createClient } from "@/lib/supabase/client";
import { DEFAULT_AUTH_RETURN_TO } from "@/lib/auth-redirect";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "./site-studio.module.css";

export function LoginForm({
  className,
  returnTo = DEFAULT_AUTH_RETURN_TO,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & { returnTo?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    setIsLoading(true);
    setError(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      router.push(returnTo);
      router.refresh();
    } catch (error: unknown) {
      setError(error instanceof Error ? error.message : "An error occurred");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className={className ? `${styles.authCard} ${className}` : styles.authCard}
      {...props}
    >
      <header className={styles.authHeader}>
        <h1>Log in</h1>
        <p>Enter your email to view your orders or finish checkout.</p>
      </header>
      <form onSubmit={handleLogin} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className={styles.field}>
          <div className={styles.fieldHead}>
            <label htmlFor="password">Password</label>
            <Link href="/auth/forgot-password" className={styles.inlineLink}>
              Forgot password?
            </Link>
          </div>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className={styles.primaryBtn} disabled={isLoading}>
          {isLoading ? "Logging in…" : "Log in"}
        </button>
      </form>
      <div className={styles.authFooter}>
        Don&apos;t have an account? <Link href="/auth/sign-up">Sign up</Link>
      </div>
    </div>
  );
}
