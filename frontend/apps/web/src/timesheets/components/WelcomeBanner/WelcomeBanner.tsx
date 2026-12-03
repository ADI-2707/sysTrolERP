import { useState, useEffect } from "react";
import { Button, IconInfo, IconClose } from "@systrol/ui";
import type { UserRole } from "../../../auth/types";
import styles from "./WelcomeBanner.module.css";

export interface WelcomeBannerProps {
  userId?: number | string;
  userName?: string;
  role?: UserRole;
}

function getStorageKey(userId?: number | string): string {
  return `systrol_welcome_dismissed_${userId ?? "guest"}`;
}

function getRoleContent(role?: UserRole): { title: string; steps: string[] } {
  switch (role) {
    case "SUPER":
      return {
        title: "Welcome to sysTrol ERP Administration",
        steps: [
          "Monitor live system health, request latency, and error rates in Team Timesheets and System Logs.",
          "Review, approve, return, or override team timesheets across any week.",
          "Configure company workday hours and overtime thresholds under Settings.",
        ],
      };
    case "ADMIN":
      return {
        title: "Welcome to Your Team & Timesheet Workspace",
        steps: [
          "Log your weekly project hours in My Timesheet with automatic saving.",
          "Switch to Team Timesheets to review, approve, or return staff submissions.",
          "Manage projects, step lifecycles, and staff assignments from the sidebar.",
        ],
      };
    default:
      return {
        title: "Welcome to Your Timesheet Workspace",
        steps: [
          "Pick an assigned project in the bottom row to add it to your weekly grid.",
          "Enter daily hours and task descriptions — changes save automatically.",
          "Click Submit Timesheet once your week is complete for administrator review.",
        ],
      };
  }
}

export function WelcomeBanner({ userId, userName, role }: WelcomeBannerProps) {
  const storageKey = getStorageKey(userId);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(storageKey) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(storageKey) === "true");
    } catch {
      setDismissed(false);
    }
  }, [storageKey]);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, "true");
    } catch {}
  };

  if (dismissed) {
    return null;
  }

  const content = getRoleContent(role);
  const firstName = userName?.trim().split(/\s+/)[0];

  return (
    <section
      className={styles.banner}
      aria-label="Workspace onboarding guide"
      data-testid="welcome-banner"
    >
      <div className={styles.iconCol} aria-hidden="true">
        <IconInfo size={20} />
      </div>
      <div className={styles.bodyCol}>
        <h2 className={styles.title}>
          {firstName ? `${content.title}, ${firstName}` : content.title}
        </h2>
        <ul className={styles.stepsList}>
          {content.steps.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ul>
      </div>
      <div className={styles.actionCol}>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleDismiss}
          aria-label="Dismiss welcome guide"
          data-testid="dismiss-welcome-btn"
          leftIcon={<IconClose size={14} />}
        >
          Got it
        </Button>
      </div>
    </section>
  );
}
