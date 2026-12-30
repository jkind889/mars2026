import { UpdatePasswordForm } from "@/components/update-password-form";
import styles from "@/components/site-studio.module.css";

export default function Page() {
  return (
    <main className={styles.authStage}>
      <UpdatePasswordForm />
    </main>
  );
}
