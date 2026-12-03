import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../Button";
import styles from "./Layout.module.css";

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  resetKey?: string | number;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

function isChunkLoadError(error: Error | null): boolean {
  if (!error) return false;
  if (error.name === "ChunkLoadError") return true;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("failed to fetch dynamically imported module") ||
    msg.includes("loading chunk") ||
    msg.includes("importing a module script failed")
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  override componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    if (typeof window !== "undefined") {
      void fetch("/api/telemetry/errors/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          error_class: error.name || "ReactError",
          message: error.message,
          traceback: info.componentStack?.slice(0, 2000),
        }),
      }).catch(() => {});
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  handleReload = () => {
    window.location.reload();
  };

  override render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      const chunkError = isChunkLoadError(this.state.error);
      return (
        <div className={styles["error-boundary"]} role="alert">
          <h2 className={styles["error-title"]}>
            {chunkError ? "Unable to load this page" : "Something went wrong"}
          </h2>
          <p className={styles["error-desc"]}>
            {chunkError
              ? "A new version or network hiccup prevented this page from loading. Try again or reload the application."
              : "An unexpected application error occurred. We have captured the event details."}
          </p>
          <div className={styles["error-actions"]}>
            <Button variant="primary" onClick={this.handleReset}>
              Try Again
            </Button>
            <Button variant="secondary" onClick={this.handleReload}>
              Reload Application
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
