import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { ToastProvider } from "@systrol/ui";
import { OfflineBanner } from "./OfflineBanner";

describe("OfflineBanner", () => {
  const originalOnLine = navigator.onLine;

  afterEach(() => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: originalOnLine,
    });
    vi.restoreAllMocks();
  });

  it("renders nothing when online and shows banner when offline event fires", () => {
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      value: true,
    });

    render(
      <ToastProvider>
        <OfflineBanner />
      </ToastProvider>
    );

    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();

    act(() => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: false,
      });
      window.dispatchEvent(new Event("offline"));
    });

    expect(screen.getByTestId("offline-banner")).toBeInTheDocument();
    expect(screen.getByText(/currently offline/i)).toBeInTheDocument();

    act(() => {
      Object.defineProperty(navigator, "onLine", {
        configurable: true,
        value: true,
      });
      window.dispatchEvent(new Event("online"));
    });

    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();
    expect(screen.getByText(/Back online/i)).toBeInTheDocument();
  });
});
