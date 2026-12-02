import { Skeleton } from "./Skeleton";
import styles from "./Display.module.css";

export interface FormSkeletonProps {
  fields?: number;
  ariaLabel?: string;
  testId?: string;
  className?: string;
}

export function FormSkeleton({
  fields = 6,
  ariaLabel = "Loading form",
  testId = "form-skeleton",
  className,
}: FormSkeletonProps) {
  return (
    <div
      className={[styles["form-skeleton"], className].filter(Boolean).join(" ")}
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
      data-testid={testId}
    >
      <div className={styles["form-skeleton-header"]}>
        <Skeleton width="45%" height={22} />
        <Skeleton width="75%" height={14} />
      </div>

      <div className={styles["form-skeleton-grid"]}>
        {Array.from({ length: fields }).map((_, idx) => (
          <div key={idx} className={styles["form-skeleton-field"]}>
            <Skeleton width="50%" height={12} />
            <Skeleton width="100%" height={36} />
          </div>
        ))}
      </div>

      <Skeleton width="100%" height={64} />
      <Skeleton width={150} height={36} />
    </div>
  );
}
