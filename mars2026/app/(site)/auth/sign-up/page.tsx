import { SignUpForm } from "@/components/sign-up-form";
import styles from "@/components/site-studio.module.css";

export default function Page() {
  return (
    <main className={styles.authStage}>
      <SignUpForm />
    </main>
  );
}
