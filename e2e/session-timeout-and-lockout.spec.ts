import { test, expect } from "@playwright/test";

test.describe("Critical Journey: Session Timeout, Non-Blocking Login & Lockout Countdown", () => {
  test("renders /login immediately without session hint and handles 429 Retry-After countdown", async ({ page }) => {
    await page.route("**/api/auth/me/", async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ code: "authentication_failed", message: "Not authenticated." }),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "e2e-csrf-token" }),
      });
    });

    await page.route("**/api/auth/login/", async (route) => {
      await route.fulfill({
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "2",
        },
        body: JSON.stringify({
          code: "account_locked",
          message: "Too many failed login attempts. Account is temporarily locked.",
          fields: {},
        }),
      });
    });

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();

    await page.getByTestId("employee-code-digit-0").fill("0");
    await page.getByTestId("employee-code-digit-1").fill("0");
    await page.getByTestId("employee-code-digit-2").fill("0");
    await page.getByTestId("employee-code-digit-3").fill("1");
    await page.locator("#password").fill("WrongPassword123!");
    await page.getByTestId("login-submit-btn").click();

    await expect(page.getByTestId("banner-lockout")).toBeVisible();
    await expect(page.getByTestId("lockout-countdown")).toBeVisible();
    await expect(page.getByTestId("login-submit-btn")).toBeDisabled();

    await expect(page.getByTestId("lockout-countdown")).toBeHidden({ timeout: 5000 });
    await expect(page.getByTestId("login-submit-btn")).toBeEnabled();
  });

  test("redirects live session to /login on 401 session_expired", async ({ page }) => {
    let expired = false;

    await page.route("**/api/auth/me/", async (route) => {
      if (expired) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            code: "session_expired",
            message: "Session expired due to inactivity or maximum lifetime.",
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: 12,
            employee_code: "0012",
            full_name: "Session Engineer",
            email: "eng12@systrol.local",
            role: "EMPLOYEE",
            must_change_password: false,
          }),
        });
      }
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "e2e-csrf-token" }),
      });
    });

    await page.route("**/api/timesheets/summary/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ current_week_total: "0.00", overtime_total: "0.00", approval_pending_count: 0 }),
      });
    });

    await page.route("**/api/timesheets/me/?**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: 1,
          week_start_date: "2026-11-30",
          week_end_date: "2026-12-06",
          status: "OPEN",
          can_edit: true,
          can_submit: true,
          return_reason: null,
          submitted_at: null,
          approved_at: null,
          approved_by_label: null,
          returned_at: null,
          returned_by_label: null,
          policy: {
            daily_regular_hours: "8.00",
            hour_step: "0.25",
            break_duration_hours: "1.00",
            overtime_threshold_daily: "8.00",
          },
          days: [],
          day_totals: {},
          day_regular: {},
          day_overtime: {},
          total_week_hours: "0.00",
          total_regular_hours: "0.00",
          total_overtime_hours: "0.00",
          rows: [],
          assigned_projects: [],
        }),
      });
    });

    await page.route("**/api/notifications/unread-count/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ unread_count: 0, has_unread: false }),
      });
    });

    await page.goto("/timesheets");
    await expect(page.getByRole("heading", { name: "Timesheet Dashboard" })).toBeVisible();
    await expect(page.getByRole("img", { name: "Session Engineer" })).toBeVisible();

    expired = true;
    await page.reload();

    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("text=Your session has expired. Please sign in again.")).toBeVisible();
  });
});
