import styles from "./pending-skeleton.module.css";

export function PendingSkeleton({
  label,
  layout = "embedded",
}: {
  label: string;
  layout?: "embedded" | "shell";
}) {
  return (
    <div className={styles.skeleton} data-layout={layout} role="status" aria-live="polite" aria-busy="true">
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}
