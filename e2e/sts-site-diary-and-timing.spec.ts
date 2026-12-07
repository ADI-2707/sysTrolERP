import { test, expect } from "@playwright/test";

const MOCK_ENGINEER = {
  id: 15,
  employee_code: "0015",
  full_name: "Manish Sharma",
  email: "manish@systrol.local",
  role: "EMPLOYEE",
  must_change_password: false,
};

function buildBaseTimesheet(overrides: {
  entries: Array<{
    entry_id: number;
    date: string;
    hours: string;
    start_time: string | null;
    end_time: string | null;
    note: string;
    is_editable: boolean;
  }>;
  totalHours: string;
}) {
  return {
    id: 701,
    week_start_date: "2026-12-07",
    week_end_date: "2026-12-13",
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
    days: ["2026-12-07"],
    day_totals: { "2026-12-07": overrides.totalHours },
    day_regular: { "2026-12-07": overrides.totalHours },
    day_overtime: { "2026-12-07": "0.00" },
    total_week_hours: overrides.totalHours,
    total_regular_hours: overrides.totalHours,
    total_overtime_hours: "0.00",
    rows: [
      {
        id: 70,
        project: {
          id: 10,
          code: "PRJ0001",
          name: "CGL-2 Commissioning",
          client_name: "AGIS Steel",
          site_city_or_plant: "Jamshedpur",
          site_country: "India",
          is_active: true,
        },
        description: "Commissioning",
        row_total: overrides.totalHours,
        entries: overrides.entries,
      },
    ],
    assigned_projects: [
      {
        id: 10,
        code: "PRJ0001",
        name: "CGL-2 Commissioning",
        client_name: "AGIS Steel",
        site_city_or_plant: "Jamshedpur",
        site_country: "India",
        is_active: true,
      },
    ],
  };
}

test.describe("Critical Journey: Shift Timing Enforcement & STS Site Diary", () => {
  test("blocks hours-only entry and logs shift via From-To timing popover", async ({ page }) => {
    let savedPayload: Record<string, unknown> | null = null;
    const timesheetState = buildBaseTimesheet({
      totalHours: "0.00",
      entries: [
        {
          entry_id: 1,
          date: "2026-12-07",
          hours: "0.00",
          start_time: null,
          end_time: null,
          note: "",
          is_editable: true,
        },
      ],
    });

    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_ENGINEER),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "test-csrf" }),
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
        body: JSON.stringify(timesheetState),
      });
    });

    await page.route("**/api/timesheets/me/history/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
      });
    });

    await page.route("**/api/timesheets/me/cells/", async (route) => {
      savedPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.goto("/timesheets");
    await expect(page.getByTestId("timesheets-dashboard-page")).toBeVisible();

    const monCell = page.getByTestId("cell-10-2026-12-07");
    await monCell.click();
    const hoursInput = page.getByLabel("Hours for PRJ0001 on 2026-12-07");
    await hoursInput.fill("8");
    await hoursInput.press("Enter");

    await expect(page.getByTestId("timesheet-timing-error")).toContainText(
      "Please add shift time (From and To) using the clock icon, not total hours only."
    );
    expect(savedPayload).toBeNull();

    await page.getByTestId("timing-trigger-PRJ0001-2026-12-07").click();
    await expect(page.getByTestId("cell-timing-popover")).toBeVisible();
    await page.getByTestId("timing-from-input").fill("09:00");
    await page.getByTestId("timing-to-input").fill("18:00");
    await page.getByTestId("timing-break-input").fill("1");
    await expect(page.getByTestId("cell-timing-popover")).toContainText("8.00 hrs");

    await page.getByTestId("timing-apply-hours-btn").click();
    await expect.poll(() => savedPayload).toMatchObject({
      project_id: 10,
      date: "2026-12-07",
      hours: "8.00",
      start_time: "09:00",
      end_time: "18:00",
    });
    await expect(monCell).toContainText("8.0");
  });

  test("exports STS site diary with reporting dates and blocks missing timing entries", async ({
    page,
  }) => {
    let downloadUrl = "";
    let hasMissingTiming = true;

    await page.route("**/api/auth/me/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(MOCK_ENGINEER),
      });
    });

    await page.route("**/api/auth/csrf/", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ csrfToken: "test-csrf" }),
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
        body: JSON.stringify(
          buildBaseTimesheet({
            totalHours: "8.00",
            entries: [
              {
                entry_id: 1,
                date: "2026-12-07",
                hours: "8.00",
                start_time: hasMissingTiming ? null : "09:00",
                end_time: hasMissingTiming ? null : "18:00",
                note: "Reported on site",
                is_editable: true,
              },
            ],
          })
        ),
      });
    });

    await page.route("**/api/timesheets/me/history/**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ count: 0, next: null, previous: null, results: [] }),
      });
    });

    await page.route("**/api/timesheets/**/site-diary/**", async (route) => {
      downloadUrl = route.request().url();
      await route.fulfill({
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="site-diary.xlsx"',
        },
        body: Buffer.from("PK\x03\x04mock-xlsx"),
      });
    });

    await page.goto("/timesheets");
    await expect(page.getByTestId("timesheets-dashboard-page")).toBeVisible();

    await page.getByTestId("export-site-diary-btn-10").click();
    await expect(page.getByTestId("export-pdf-10")).toBeVisible();
    await expect(page.getByTestId("export-excel-10")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByTestId("open-export-diary-modal-btn").click();
    await expect(page.getByTestId("modal-timing-error")).toContainText("2026-12-07");
    await expect(page.getByTestId("confirm-download-diary-btn")).toBeDisabled();
    await page.getByRole("button", { name: "Cancel" }).click();

    hasMissingTiming = false;
    await page.reload();
    await page.getByTestId("open-export-diary-modal-btn").click();

    await expect(page.getByTestId("site-diary-auto-meta")).toContainText("AGIS Steel");
    await expect(page.getByTestId("site-diary-auto-meta")).toContainText("Jamshedpur, India");
    await expect(page.getByTestId("site-diary-auto-meta")).toContainText("Manish Sharma");
    await expect(page.getByTestId("site-diary-auto-meta")).toContainText("0015");

    await page.getByTestId("range-start-date").fill("2026-12-01");
    await page.getByTestId("range-end-date").fill("2026-12-10");
    await expect(page.getByTestId("site-diary-week-count")).toContainText(
      "Generates 2 week sheets (Wk_1 – Wk_2)"
    );

    await page.getByTestId("confirm-download-diary-btn").click();
    await expect.poll(() => downloadUrl).toContain("site_reporting_date=2026-12-01");
    expect(downloadUrl).toContain("site_leaving_date=2026-12-10");
    expect(downloadUrl).toContain("project_id=10");
    expect(downloadUrl).toContain("format=excel");
  });
});
