import { test, expect } from "@playwright/test";

test.describe("Critical Journey: Approval Round Trip", () => {
  test("covers employee submission, admin return with reason, and admin approval", async ({ page }) => {
    let ownStatus = "OPEN";
    let teamStatus: "SUBMITTED" | "RETURNED" | "APPROVED" = "SUBMITTED";
    let returnReason = "";

    const adminUser = {
      id: 1,
      employee_code: "SYS-0001",
      full_name: "Admin Alice",
      email: "alice@systrol.local",
      role: "ADMIN",
      must_change_password: false,
    };

    const buildOwnTimesheet = () => ({
      id: 501,
      week_start_date: "2026-12-07",
      week_end_date: "2026-12-13",
      status: ownStatus,
      can_edit: ownStatus === "OPEN",
      can_submit: ownStatus === "OPEN",
      return_reason: null,
      submitted_at: ownStatus === "SUBMITTED" ? "2026-12-07T18:00:00Z" : null,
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
      days: ["2026-12-07"],
      day_totals: { "2026-12-07": "8.00" },
      day_regular: { "2026-12-07": "8.00" },
      day_overtime: { "2026-12-07": "0.00" },
      total_week_hours: "8.00",
      total_regular_hours: "8.00",
      total_overtime_hours: "0.00",
      rows: [
        {
          id: 70,
          project: { id: 10, code: "PRJ-10", name: "Substation", is_active: true },
          description: "Site work",
          row_total: "8.00",
          entries: [
            {
              entry_id: 1,
              date: "2026-12-07",
              hours: "8.00",
              start_time: "09:00",
              end_time: "18:00",
              note: "Commissioning",
              is_editable: ownStatus === "OPEN",
            },
          ],
        },
      ],
      assigned_projects: [{ id: 10, code: "PRJ-10", name: "Substation", is_active: true }],
    });

    const buildTeamItem = () => ({
      id: 502,
      employee: {
        id: 2,
        code: "SYS-0002",
        name: "Engineer Bob",
        department: "Commissioning",
        role: "EMPLOYEE",
      },
      week_start_date: "2026-12-07",
      week_end_date: "2026-12-13",
      status: teamStatus,
      can_approve: teamStatus === "SUBMITTED",
      total_hours: "8.00",
      regular_hours: "8.00",
      overtime_hours: "0.00",
      submitted_at: "2026-12-07T18:00:00Z",
      approved_at: teamStatus === "APPROVED" ? "2026-12-07T19:00:00Z" : null,
      approved_by_label: teamStatus === "APPROVED" ? "Admin Alice" : null,
      returned_at: teamStatus === "RETURNED" ? "2026-12-07T18:30:00Z" : null,
      returned_by_label: teamStatus === "RETURNED" ? "Admin Alice" : null,
      return_reason: returnReason || null,
    });

    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(adminUser),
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

    await page.route("**/api/timesheets/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/api/timesheets/me/submit/")) {
        ownStatus = "SUBMITTED";
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(buildOwnTimesheet()),
        });
        return;
      }
      if (url.includes("/api/timesheets/me/history/")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
        });
        return;
      }
      if (url.includes("/api/timesheets/me/")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(buildOwnTimesheet()),
        });
        return;
      }
      if (url.includes("/api/timesheets/summary/")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            week_start_date: "2026-12-07",
            week_end_date: "2026-12-13",
            active_employees_count: 2,
            pending_approval_count: teamStatus === "SUBMITTED" ? 1 : 0,
            week_submitted_count: teamStatus === "SUBMITTED" ? 1 : 0,
            week_approved_count: teamStatus === "APPROVED" ? 1 : 0,
            week_open_count: 1,
            week_returned_count: teamStatus === "RETURNED" ? 1 : 0,
            total_hours: "16.00",
            total_regular_hours: "16.00",
            total_overtime_hours: "0.00",
          }),
        });
        return;
      }
      if (url.includes("/api/timesheets/502/return/")) {
        const payload = route.request().postDataJSON() as { reason?: string };
        teamStatus = "RETURNED";
        returnReason = payload.reason || "Please clarify site timing";
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ message: "Timesheet returned for correction." }),
        });
        return;
      }
      if (url.includes("/api/timesheets/502/approve/")) {
        teamStatus = "APPROVED";
        returnReason = "";
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ message: "Timesheet approved." }),
        });
        return;
      }
      if (url.includes("employee=SYS-0002")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: 502,
            employee: {
              id: 2,
              employee_code: "SYS-0002",
              full_name: "Engineer Bob",
              department: "Commissioning",
            },
            week_start_date: "2026-12-07",
            week_end_date: "2026-12-13",
            status: teamStatus,
            can_approve: teamStatus === "SUBMITTED",
            days: ["2026-12-07"],
            total_week_hours: "8.00",
            total_regular_hours: "8.00",
            total_overtime_hours: "0.00",
            return_reason: returnReason || null,
            rows: [
              {
                id: 80,
                project: { id: 10, code: "PRJ-10", name: "Substation" },
                description: "Commissioning",
                row_total: "8.00",
                entries: [
                  {
                    entry_id: 2,
                    date: "2026-12-07",
                    hours: "8.00",
                    start_time: "09:00",
                    end_time: "18:00",
                    note: "Site shift completed",
                    is_editable: false,
                  },
                ],
              },
            ],
          }),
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
          results: [buildTeamItem()],
        }),
      });
    });

    await page.goto("/timesheets");
    await expect(page.getByTestId("timesheets-dashboard-page")).toBeVisible();

    await page.getByTestId("submit-timesheet-btn").click();
    await expect(page.getByTestId("summary-week-status")).toContainText("SUBMITTED");

    await page.getByRole("tab", { name: /Team Timesheets/i }).click();
    await expect(page.getByTestId("team-timesheet-review-grid")).toBeVisible();
    await expect(page.getByTestId("status-badge-502")).toContainText("SUBMITTED");

    await page.getByTestId("review-btn-502").click();
    await expect(page.getByTestId("timesheet-review-drawer")).toBeVisible();
    await page.getByTestId("drawer-return-btn").click();
    await page.getByTestId("drawer-return-reason-input").fill("Please correct Wednesday timing.");
    await page.getByTestId("drawer-confirm-return-btn").click();
    await expect(page.getByTestId("status-badge-502")).toContainText("RETURNED");

    teamStatus = "SUBMITTED";
    await page.reload();
    await page.getByRole("tab", { name: /Team Timesheets/i }).click();
    await page.getByTestId("review-btn-502").click();
    await expect(page.getByTestId("drawer-approve-btn")).toBeEnabled();
    await page.getByTestId("drawer-approve-btn").click();
    await expect(page.getByTestId("status-badge-502")).toContainText("APPROVED");
  });

  test("deep-links to team tab with requested week and employee filter", async ({ page }) => {
    const adminUser = {
      id: 1,
      employee_code: "SYS-0001",
      full_name: "Admin Alice",
      email: "alice@systrol.local",
      role: "ADMIN",
      must_change_password: false,
    };

    const capturedTeamUrls: string[] = [];

    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(adminUser),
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

    await page.route("**/api/timesheets/**", async (route) => {
      const url = route.request().url();
      if (url.includes("/api/timesheets/me/history/")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
        });
        return;
      }
      if (url.includes("/api/timesheets/me/")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: 501,
            week_start_date: "2026-11-30",
            week_end_date: "2026-12-06",
            status: "OPEN",
            can_edit: false,
            can_submit: false,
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
          }),
        });
        return;
      }
      if (url.includes("/api/timesheets/summary/")) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            week_start_date: "2026-11-30",
            week_end_date: "2026-12-06",
            active_employees_count: 2,
            pending_approval_count: 1,
            week_submitted_count: 1,
            week_approved_count: 0,
            week_open_count: 0,
            week_returned_count: 0,
            total_hours: "40.00",
            total_regular_hours: "40.00",
            total_overtime_hours: "0.00",
          }),
        });
        return;
      }

      capturedTeamUrls.push(url);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 502,
              employee: {
                id: 2,
                code: "SYS-0002",
                name: "Engineer Bob",
                department: "Commissioning",
                role: "EMPLOYEE",
              },
              week_start_date: "2026-11-30",
              week_end_date: "2026-12-06",
              status: "SUBMITTED",
              can_approve: true,
              total_hours: "40.00",
              submitted_at: "2026-12-07T06:00:00Z",
              approved_at: null,
              approved_by_label: null,
              returned_at: null,
              returned_by_label: null,
              return_reason: null,
            },
          ],
        }),
      });
    });

    await page.goto("/timesheets?week=2026-11-30&employee=SYS-0002");
    await expect(page.getByTestId("team-timesheet-review-grid")).toBeVisible();
    await expect(page.getByTestId("search-employee-input")).toHaveValue("SYS-0002");
    await expect(page.getByText("Engineer Bob")).toBeVisible();
    expect(
      capturedTeamUrls.some((u) => u.includes("week=2026-11-30") && u.includes("search=SYS-0002"))
    ).toBe(true);
  });
});
