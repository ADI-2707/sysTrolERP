import { test, expect } from "@playwright/test";

test.describe("Critical Journey: Timesheet Week Boundaries", () => {
  test("enforces Monday to Sunday week boundary and cell editability", async ({ page }) => {
    const mockUser = {
      id: 5,
      employee_code: "SYS-0005",
      full_name: "Engineer Five",
      email: "engineer5@systrol.local",
      role: "EMPLOYEE",
      must_change_password: false,
    };

    const days = [
      "2026-03-30",
      "2026-03-31",
      "2026-04-01",
      "2026-04-02",
      "2026-04-03",
      "2026-04-04",
      "2026-04-05",
    ];

    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mockUser),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "test-token" }),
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

    await page.route("**/api/timesheets/me/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: 501,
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
          days,
          day_totals: { "2026-03-30": "8.00" },
          day_regular: { "2026-03-30": "8.00" },
          day_overtime: { "2026-03-30": "0.00" },
          total_week_hours: "8.00",
          total_regular_hours: "8.00",
          total_overtime_hours: "0.00",
          rows: [
            {
              id: 101,
              project: { id: 1, code: "PRJ-001", name: "FGD Absorber", is_active: true },
              description: "Main task",
              row_total: "8.00",
              entries: [
                {
                  entry_id: 1,
                  date: "2026-03-30",
                  hours: "8.00",
                  start_time: "09:00",
                  end_time: "17:00",
                  note: "Monday shift",
                  is_editable: true,
                },
                { entry_id: 2, date: "2026-03-31", hours: "0.00", start_time: null, end_time: null, note: "", is_editable: false },
                { entry_id: 3, date: "2026-04-01", hours: "0.00", start_time: null, end_time: null, note: "", is_editable: false },
                { entry_id: 4, date: "2026-04-02", hours: "0.00", start_time: null, end_time: null, note: "", is_editable: false },
                { entry_id: 5, date: "2026-04-03", hours: "0.00", start_time: null, end_time: null, note: "", is_editable: false },
                { entry_id: 6, date: "2026-04-04", hours: "0.00", start_time: null, end_time: null, note: "", is_editable: false },
                { entry_id: 7, date: "2026-04-05", hours: "0.00", start_time: null, end_time: null, note: "", is_editable: false },
              ],
            },
          ],
          assigned_projects: [{ id: 1, code: "PRJ-001", name: "FGD Absorber", is_active: true }],
        }),
      });
    });

    await page.goto("/timesheets");

    await expect(page.getByTestId("timesheets-dashboard-page")).toBeVisible();
    const grid = page.getByRole("grid", { name: "Timesheet for week 2026-03-30" });
    await expect(grid.getByText("Mon")).toBeVisible();
    await expect(grid.getByText("Sun")).toBeVisible();
    await expect(page.getByTestId("cell-1-2026-03-30").locator("span", { hasText: "8.0" })).toBeVisible();
    await expect(page.getByTestId("cell-1-2026-04-05").locator("[title^='Read-only:']")).toBeVisible();
  });
});
