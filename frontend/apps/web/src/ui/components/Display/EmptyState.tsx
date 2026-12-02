import type { ReactNode } from "react";
import styles from "./Display.module.css";

export type EmptyStateVariant = "default" | "welcome" | "filtered" | "error";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  variant?: EmptyStateVariant;
  testId?: string;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  variant = "default",
  testId,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={[
        styles["empty-state"],
        variant !== "default" && styles[`empty-state-${variant}`],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid={testId}
      data-variant={variant}
    >
      {icon && <div className={styles["empty-state-icon"]}>{icon}</div>}
      <h3 className={styles["empty-state-title"]}>{title}</h3>
      {description && <div className={styles["empty-state-desc"]}>{description}</div>}
      {(action || secondaryAction) && (
        <div className={styles["empty-state-actions"]}>
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
