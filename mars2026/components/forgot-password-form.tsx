"use client";

import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useState } from "react";
import styles from "./site-studio.module.css";

export function ForgotPasswordForm({
  className,
  ...props
}: React.ComponentPropsWithoutRef<"div">) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = createClient();
    setIsLoading(true);
    setError(null);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/update-password`,
      });
      if (error) throw error;
      setSuccess(true);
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
      {success ? (
        <>
          <header className={styles.authHeader}>
            <h1>Check your email</h1>
            <p>Password reset instructions sent.</p>
          </header>
          <p className={styles.statusCopy}>
            If you registered with this email and password, you&apos;ll receive
            a password reset link shortly.
          </p>
          <div className={styles.authFooter}>
            <Link href="/auth/login">Back to log in</Link>
          </div>
        </>
      ) : (
        <>
          <header className={styles.authHeader}>
            <h1>Reset password</h1>
            <p>
              Enter your email and we&apos;ll send a link to choose a new
              password.
            </p>
          </header>
          <form onSubmit={handleForgotPassword} className={styles.form}>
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
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={isLoading}
            >
              {isLoading ? "Sending…" : "Send reset email"}
            </button>
          </form>
          <div className={styles.authFooter}>
            Remembered your password? <Link href="/auth/login">Log in</Link>
          </div>
        </>
      )}
    </div>
  );
}
