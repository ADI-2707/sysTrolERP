import { test, expect } from "@playwright/test";

const MOCK_ADMIN_USER = {
  id: 1,
  employee_code: "0001",
  full_name: "Admin Alice",
  email: "alice@systrol.local",
  role: "ADMIN",
  must_change_password: false,
};

const MOCK_TIMESHEET = {
  id: 501,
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
  days: ["2026-11-30"],
  day_totals: { "2026-11-30": "0.00" },
  day_regular: { "2026-11-30": "0.00" },
  day_overtime: { "2026-11-30": "0.00" },
  total_week_hours: "0.00",
  total_regular_hours: "0.00",
  total_overtime_hours: "0.00",
  rows: [],
  assigned_projects: [],
};

test.describe("Standardized Page States", () => {
  test("persists WelcomeBanner dismissal and toggles OfflineBanner on network changes", async ({
    page,
    context,
  }) => {
    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_ADMIN_USER),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "csrf-token" }),
      });
    });

    await page.route("**/api/notifications/unread-count/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ unread_count: 0, has_unread: false }),
      });
    });

    await page.route("**/api/timesheets/me/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_TIMESHEET),
      });
    });

    await page.route("**/api/timesheets/summary/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          week_start_date: "2026-11-30",
          week_end_date: "2026-12-06",
          active_employees_count: 1,
          pending_approval_count: 0,
          week_submitted_count: 0,
          week_approved_count: 0,
          week_open_count: 1,
          week_returned_count: 0,
          total_hours: "0.00",
          total_regular_hours: "0.00",
          total_overtime_hours: "0.00",
        }),
      });
    });

    await page.route("**/api/timesheets/team/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
      });
    });

    await page.goto("/timesheets");

    await expect(page.getByTestId("welcome-banner")).toBeVisible();
    await expect(page.getByTestId("timesheet-no-projects-empty")).toBeVisible();

    await page.getByTestId("dismiss-welcome-btn").click();
    await expect(page.getByTestId("welcome-banner")).toBeHidden();

    await page.reload();
    await expect(page.getByTestId("welcome-banner")).toBeHidden();

    await context.setOffline(true);
    await expect(page.getByTestId("offline-banner")).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByTestId("offline-banner")).toBeHidden();
  });

  test("distinguishes 404 Project Not Found from 500 Retry recovery and clears empty project filters", async ({
    page,
  }) => {
    let failProjectDetail = true;

    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_ADMIN_USER),
      });
    });

    await page.route("**/api/notifications/unread-count/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ unread_count: 0, has_unread: false }),
      });
    });

    await page.route("**/api/projects/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/api/projects/999/")) {
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({ code: "not_found", message: "Not found.", fields: {} }),
        });
        return;
      }
      if (url.includes("/api/projects/1/")) {
        if (failProjectDetail) {
          await route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ code: "server_error", message: "Temporary error.", fields: {} }),
          });
          return;
        }
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: 1,
            code: "PRJ-01",
            name: "Rolling Mill",
            slug: "rolling-mill",
            client_name: "Apex Steel",
            description: "Mill installation",
            is_active: true,
            status: "IN_PROGRESS",
            creator: { id: 1, employee_code: "0001", full_name: "Admin Alice" },
            created_at: "2026-11-10T10:00:00Z",
            completion_percentage: 0,
            total_steps: 0,
            completed_steps: 0,
            steps: [],
            members: [],
          }),
        });
        return;
      }
      if (url.includes("status=COMPLETED")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 1,
              code: "PRJ-01",
              name: "Rolling Mill",
              slug: "rolling-mill",
              client_name: "Apex Steel",
              description: "Mill installation",
              is_active: true,
              status: "IN_PROGRESS",
              total_steps: 14,
              completed_steps: 0,
              completion_percentage: 0,
              current_step: null,
              member_count: 0,
              members: [],
              created_by_label: "Admin Alice",
              created_at: "2026-11-10T10:00:00Z",
            },
          ],
        }),
      });
    });

    await page.goto("/projects/999");
    await expect(page.getByTestId("project-detail-not-found")).toBeVisible();
    await expect(page.getByTestId("project-detail-retry-btn")).toBeHidden();

    await page.goto("/projects/1");
    await expect(page.getByTestId("project-detail-error")).toBeVisible();
    failProjectDetail = false;
    await page.getByTestId("project-detail-retry-btn").click();
    await expect(page.getByTestId("project-detail-page")).toBeVisible();

    await page.goto("/projects");
    await expect(page.getByTestId("project-card-1")).toBeVisible();
    await page.getByTestId("project-status-filter").selectOption("COMPLETED");
    await expect(page.getByTestId("projects-clear-filters-btn")).toBeVisible();
    await page.getByTestId("projects-clear-filters-btn").click();
    await expect(page.getByTestId("project-card-1")).toBeVisible();
  });
});
