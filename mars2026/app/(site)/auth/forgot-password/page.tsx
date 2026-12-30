import { ForgotPasswordForm } from "@/components/forgot-password-form";
import styles from "@/components/site-studio.module.css";

export default function Page() {
  return (
    <main className={styles.authStage}>
      <ForgotPasswordForm />
    </main>
  );
}
