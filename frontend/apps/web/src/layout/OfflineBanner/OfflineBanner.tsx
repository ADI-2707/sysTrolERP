import { useEffect, useRef, useState } from "react";
import { IconWarning, useOptionalToast } from "@systrol/ui";
import styles from "./OfflineBanner.module.css";

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof navigator === "undefined") return true;
    return navigator.onLine;
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  const wasOfflineRef = useRef<boolean>(false);
  const optionalToast = useOptionalToast();

  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
    } else if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      optionalToast?.toast.success("Back online. Network connection restored.");
    }
  }, [isOnline, optionalToast]);

  if (isOnline) {
    return null;
  }

  return (
    <div
      className={styles.banner}
      role="status"
      aria-live="polite"
      data-testid="offline-banner"
    >
      <IconWarning size={16} />
      <span>
        You are currently offline. Changes and autosaves cannot be synced until connection is restored.
      </span>
    </div>
  );
}
