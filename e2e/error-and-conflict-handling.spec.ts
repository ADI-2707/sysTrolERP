import { test, expect } from "@playwright/test";

const MOCK_EMPLOYEE_USER = {
  id: 15,
  employee_code: "0015",
  full_name: "Maya Field",
  email: "maya@systrol.local",
  role: "EMPLOYEE",
  must_change_password: false,
};

function buildMockTimesheet(status = "OPEN") {
  return {
    id: 501,
    week_start_date: "2026-11-30",
    week_end_date: "2026-12-06",
    status,
    can_edit: status === "OPEN",
    can_submit: status === "OPEN",
    return_reason: null,
    submitted_at: status === "SUBMITTED" ? "2026-12-02T10:00:00Z" : null,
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
    days: ["2026-11-30"],
    day_totals: { "2026-11-30": "8.00" },
    day_regular: { "2026-11-30": "8.00" },
    day_overtime: { "2026-11-30": "0.00" },
    total_week_hours: "8.00",
    total_regular_hours: "8.00",
    total_overtime_hours: "0.00",
    rows: [
      {
        id: 70,
        project: { id: 10, code: "PRJ-10", name: "Substation", is_active: true },
        description: "Site commissioning",
        row_total: "8.00",
        entries: [
          {
            entry_id: 1,
            date: "2026-11-30",
            hours: "8.00",
            start_time: "09:00",
            end_time: "17:00",
            note: "",
            is_editable: status === "OPEN",
          },
        ],
      },
    ],
    assigned_projects: [{ id: 10, code: "PRJ-10", name: "Substation", is_active: true }],
  };
}

test.describe("Error & Conflict Handling", () => {
  test("recovers from failed initial timesheet load, retries once on 403 csrf_failed, and surfaces 409 conflicts", async ({
    page,
  }) => {
    let loadShouldFail = true;
    let csrfRefreshCount = 0;
    let submitCallCount = 0;

    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_EMPLOYEE_USER),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      csrfRefreshCount += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: `csrf-token-${csrfRefreshCount}` }),
      });
    });

    await page.route("**/api/notifications/unread-count/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ unread_count: 0, has_unread: false }),
      });
    });

    await page.route("**/api/timesheets/me/history/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
      });
    });

    await page.route("**/api/timesheets/me/?**", async (route) => {
      if (loadShouldFail) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            code: "service_unavailable",
            message: "Database temporarily unavailable.",
            fields: {},
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockTimesheet(submitCallCount >= 3 ? "SUBMITTED" : "OPEN")),
      });
    });

    await page.route("**/api/timesheets/me/", async (route) => {
      if (loadShouldFail) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            code: "service_unavailable",
            message: "Database temporarily unavailable.",
            fields: {},
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockTimesheet(submitCallCount >= 3 ? "SUBMITTED" : "OPEN")),
      });
    });

    await page.route("**/api/timesheets/me/submit/", async (route) => {
      submitCallCount += 1;
      if (submitCallCount === 1) {
        await route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({
            code: "csrf_failed",
            message: "Security token expired or invalid.",
            fields: {},
          }),
        });
        return;
      }
      if (submitCallCount === 2) {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            code: "conflict",
            message: "Timesheet was modified concurrently by another user.",
            fields: {},
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockTimesheet("SUBMITTED")),
      });
    });

    await page.goto("/timesheets");

    await expect(page.getByTestId("timesheets-error-banner")).toContainText(
      "Database temporarily unavailable."
    );

    loadShouldFail = false;
    await page.getByRole("button", { name: "Retry" }).click();

    await expect(page.getByTestId("submit-timesheet-btn")).toBeVisible();
    await expect(page.getByTestId("timesheets-error-banner")).toBeHidden();

    await page.getByTestId("submit-timesheet-btn").click();

    await expect(page.getByTestId("timesheets-error-banner")).toContainText(
      "Timesheet was modified concurrently by another user."
    );
    expect(submitCallCount).toBe(2);
    expect(csrfRefreshCount).toBeGreaterThanOrEqual(2);

    await page
      .getByTestId("timesheets-error-banner")
      .getByRole("button", { name: "Dismiss" })
      .click();
    await expect(page.getByTestId("timesheets-error-banner")).toBeHidden();
  });

  test("enforces 429 Retry-After cooldown countdown on /change-password", async ({ page }) => {
    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ...MOCK_EMPLOYEE_USER,
          must_change_password: true,
        }),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "csrf-pw-token" }),
      });
    });

    await page.route("**/api/auth/password/change", async (route) => {
      await route.fulfill({
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "2",
        },
        body: JSON.stringify({
          code: "throttled",
          message: "Too many password change attempts.",
          fields: {},
        }),
      });
    });

    await page.goto("/change-password");

    await page.fill('input[name="current-password"]', "CurrentPass123!");
    await page.fill('input[name="new-password"]', "NewStrongPass456!");
    await page.fill('input[name="confirm-password"]', "NewStrongPass456!");

    const submitBtn = page.locator('button[type="submit"]');
    await submitBtn.click();

    await expect(page.getByRole("alert")).toContainText("Too many password change attempts.");
    await expect(page.getByTestId("password-cooldown-countdown")).toBeVisible();
    await expect(submitBtn).toBeDisabled();

    await expect(page.getByTestId("password-cooldown-countdown")).toBeHidden({ timeout: 5000 });
    await expect(submitBtn).toBeEnabled();
  });

  test("shows account revoked message when live session receives 401 account_revoked", async ({
    page,
  }) => {
    let revoked = false;

    await page.route("**/api/auth/me/", async (route) => {
      if (revoked) {
        await route.fulfill({
          status: 401,
          contentType: "application/json",
          body: JSON.stringify({
            code: "account_revoked",
            message: "Your account access has been deactivated.",
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_EMPLOYEE_USER),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "csrf-revoke-token" }),
      });
    });

    await page.route("**/api/timesheets/me/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildMockTimesheet("OPEN")),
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
    await expect(page.getByTestId("submit-timesheet-btn")).toBeVisible();

    revoked = true;
    await page.reload();

    await expect(page).toHaveURL(/\/login/);
    await expect(
      page.locator("text=Your account access has been revoked. Please contact your administrator.")
    ).toBeVisible();
  });
});
