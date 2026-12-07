import { describe, it, expect, vi, beforeEach } from "vitest";
import { apiClient } from "./client";
import { fetchAdminTimesheetDetail, exportSiteDiary } from "./timesheets";

describe("timesheets API", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("fetches admin timesheet detail with employee and week parameters", async () => {
    const mockDetail = {
      id: 10,
      employee: {
        id: 1,
        code: "EMP-001",
        name: "Jane Doe",
      },
      week_start_date: "2026-11-23",
      week_end_date: "2026-11-29",
      status: "SUBMITTED",
      can_approve: true,
      can_return: true,
      return_reason: null,
      submitted_at: "2026-11-27T10:00:00Z",
      approved_at: null,
      approved_by_label: null,
      returned_at: null,
      returned_by_label: null,
      days: ["2026-11-23"],
      day_totals: { "2026-11-23": "8.00" },
      day_regular: { "2026-11-23": "8.00" },
      day_overtime: { "2026-11-23": "0.00" },
      total_week_hours: "8.00",
      total_regular_hours: "8.00",
      total_overtime_hours: "0.00",
      rows: [],
    };

    const getSpy = vi.spyOn(apiClient, "get").mockResolvedValue(mockDetail);

    const result = await fetchAdminTimesheetDetail("EMP-001", "2026-11-23");

    expect(getSpy).toHaveBeenCalledWith("/api/timesheets/?employee=EMP-001&week=2026-11-23");
    expect(result).toEqual(mockDetail);
  });

  it("downloads site diary with site_reporting_date and site_leaving_date parameters", async () => {
    const mockBlob = new Blob(["xlsx-bytes"], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const downloadSpy = vi.spyOn(apiClient, "downloadFile").mockResolvedValue({
      blob: mockBlob,
      filename: "Site_Diary.xlsx",
    });
    const origCreateObjectURL = window.URL.createObjectURL;
    const origRevokeObjectURL = window.URL.revokeObjectURL;
    window.URL.createObjectURL = vi.fn().mockReturnValue("blob:mock-url");
    window.URL.revokeObjectURL = vi.fn();

    try {
      await exportSiteDiary({
        projectId: 5,
        format: "excel",
        startDate: "2026-11-21",
        endDate: "2026-11-27",
        siteReportingDate: "2026-11-21",
        siteLeavingDate: "2026-11-27",
        employeeId: 9,
      });

      expect(downloadSpy).toHaveBeenCalledWith("/api/timesheets/site-diary/", {
        params: {
          format: "excel",
          project_id: 5,
          start_date: "2026-11-21",
          end_date: "2026-11-27",
          site_reporting_date: "2026-11-21",
          site_leaving_date: "2026-11-27",
          employee_id: 9,
        },
      });
    } finally {
      window.URL.createObjectURL = origCreateObjectURL;
      window.URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
