import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider, ToastProvider, UiLockProvider } from "@systrol/ui";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { apiClient } from "./api";
import { AuthProvider } from "./auth";
import * as changePasswordModule from "./pages/ChangePasswordPage";
import { App, AppContent } from "./App";

describe("App Root", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders and redirects to /login when unauthenticated", async () => {
    vi.spyOn(apiClient, "get").mockRejectedValue({
      name: "ApiClientError",
      status: 401,
      code: "authentication_failed",
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Sign In" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    });
  });

  it("catches render errors outside AppShell via root ErrorBoundary", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(apiClient, "get").mockResolvedValue({
      id: 1,
      employee_code: "0001",
      email: "user@systrol.com",
      full_name: "Test User",
      role: "EMPLOYEE",
      must_change_password: true,
    });
    vi.spyOn(changePasswordModule, "ChangePasswordPage").mockImplementation(() => {
      throw new Error("Root route crash");
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <ThemeProvider>
          <ToastProvider>
            <UiLockProvider>
              <AuthProvider>
                <MemoryRouter initialEntries={["/change-password"]}>
                  <AppContent />
                </MemoryRouter>
              </AuthProvider>
            </UiLockProvider>
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    });

    consoleError.mockRestore();
  });
});
