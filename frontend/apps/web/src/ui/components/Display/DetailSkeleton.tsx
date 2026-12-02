import { Skeleton } from "./Skeleton";
import styles from "./Display.module.css";

export interface DetailSkeletonProps {
  cards?: number;
  sections?: number;
  ariaLabel?: string;
  testId?: string;
  className?: string;
}

export function DetailSkeleton({
  cards = 3,
  sections = 2,
  ariaLabel = "Loading details",
  testId = "detail-skeleton",
  className,
}: DetailSkeletonProps) {
  return (
    <div
      className={[styles["detail-skeleton"], className].filter(Boolean).join(" ")}
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
      data-testid={testId}
    >
      <div className={styles["detail-skeleton-header"]}>
        <Skeleton width="55%" height={22} />
        <Skeleton width="35%" height={14} />
      </div>

      {cards > 0 && (
        <div className={styles["detail-skeleton-cards"]}>
          {Array.from({ length: cards }).map((_, idx) => (
            <div key={idx} className={styles["detail-skeleton-card"]}>
              <Skeleton width="50%" height={12} />
              <Skeleton width="75%" height={24} />
            </div>
          ))}
        </div>
      )}

      {Array.from({ length: sections }).map((_, secIdx) => (
        <div key={secIdx} className={styles["detail-skeleton-section"]}>
          <Skeleton width="30%" height={14} />
          <Skeleton width="100%" height={16} />
          <Skeleton width="85%" height={16} />
        </div>
      ))}
    </div>
  );
}
