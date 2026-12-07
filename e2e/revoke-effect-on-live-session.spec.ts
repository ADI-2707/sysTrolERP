import { test, expect } from "@playwright/test";

test.describe("Critical Journey: Revoke Effect on Live Session", () => {
  test("immediately rejects requests and redirects revoked user to login", async ({ page }) => {
    let isUserRevoked = false;

    await page.route("**/api/auth/me/", async (route) => {
      if (isUserRevoked) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            code: "account_revoked",
            message: "Account is deactivated or revoked.",
          }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: 25,
            employee_code: "SYS-0025",
            full_name: "Contractor Dave",
            email: "dave@systrol.local",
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
        body: JSON.stringify({ csrfToken: "test-token" }),
      });
    });

    await page.route("**/api/notifications/unread-count/", async (route) => {
      if (isUserRevoked) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ code: "account_revoked" }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ unread_count: 0, has_unread: false }),
        });
      }
    });

    await page.route("**/api/timesheets/me/history/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
      });
    });

    await page.route("**/api/timesheets/me/**", async (route) => {
      if (isUserRevoked) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({ code: "account_revoked" }),
        });
      } else {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: 601,
            week_start_date: "2026-03-30",
            week_end_date: "2026-04-05",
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
            days: ["2026-03-30"],
            day_totals: { "2026-03-30": "0.00" },
            day_regular: { "2026-03-30": "0.00" },
            day_overtime: { "2026-03-30": "0.00" },
            total_week_hours: "0.00",
            total_regular_hours: "0.00",
            total_overtime_hours: "0.00",
            rows: [],
            assigned_projects: [],
          }),
        });
      }
    });

    await page.goto("/timesheets");
    await expect(page.getByTestId("timesheets-dashboard-page")).toBeVisible();
    await expect(page.getByTestId("welcome-banner")).toContainText("Contractor");

    isUserRevoked = true;
    await page.reload();

    await expect(page).toHaveURL(/\/login/);
  });
});
