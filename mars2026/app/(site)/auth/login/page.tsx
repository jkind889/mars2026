import { LoginForm } from "@/components/login-form";
import styles from "@/components/site-studio.module.css";
import { safeReturnTo } from "@/lib/auth-redirect";
import { Suspense } from "react";

type LoginPageProps = {
  searchParams: Promise<{
    returnTo?: string | string[];
  }>;
};

async function LoginPageContent({ searchParams }: LoginPageProps) {
  const { returnTo } = await searchParams;

  return (
    <main className={styles.authStage}>
      <LoginForm returnTo={safeReturnTo(returnTo)} />
    </main>
  );
}

export default function Page({ searchParams }: LoginPageProps) {
  return (
    <Suspense fallback={null}>
      <LoginPageContent searchParams={searchParams} />
    </Suspense>
  );
}
