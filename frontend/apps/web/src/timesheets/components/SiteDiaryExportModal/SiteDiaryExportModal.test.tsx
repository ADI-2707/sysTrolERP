import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { SiteDiaryExportModal } from "./SiteDiaryExportModal";

describe("SiteDiaryExportModal", () => {
  const sampleProjects = [
    {
      id: 1,
      code: "PRJ-AGIS",
      name: "CGL2 Line",
      client_name: "Al Ghurair Iron & Steel",
      site_city_or_plant: "Abu Dhabi",
      site_country: "UAE",
    },
  ];

  it("displays auto-fetched site metadata and counts full weeks even when reporting on Saturday", () => {
    render(
      <SiteDiaryExportModal
        isOpen={true}
        onClose={vi.fn()}
        projects={sampleProjects}
        lockProject={true}
        defaultEngineer={{ id: 7, full_name: "Manish Sharma", employee_code: "SYS-0007" }}
        weekStartDate="2026-11-16"
        weekEndDate="2026-11-22"
        onExport={vi.fn()}
      />
    );

    const metaCard = screen.getByTestId("site-diary-auto-meta");
    expect(metaCard).toHaveTextContent("Al Ghurair Iron & Steel");
    expect(metaCard).toHaveTextContent("Abu Dhabi, UAE");
    expect(metaCard).toHaveTextContent("Manish Sharma");
    expect(metaCard).toHaveTextContent("SYS-0007");

    fireEvent.change(screen.getByTestId("range-start-date"), {
      target: { value: "2026-11-21" },
    });
    fireEvent.change(screen.getByTestId("range-end-date"), {
      target: { value: "2026-11-25" },
    });

    expect(screen.getByTestId("site-diary-week-count")).toHaveTextContent(
      "Generates 2 week sheets (Wk_1 – Wk_2)"
    );
  });

  it("blocks export with red error when worked entry lacks From and To shift times", () => {
    const handleExport = vi.fn();
    render(
      <SiteDiaryExportModal
        isOpen={true}
        onClose={vi.fn()}
        projects={sampleProjects}
        weekStartDate="2026-11-23"
        weekEndDate="2026-11-29"
        entriesByProject={{
          1: [
            {
              entry_id: 11,
              date: "2026-11-23",
              hours: "8.00",
              start_time: null,
              end_time: null,
              note: "Hours only",
              is_editable: true,
            },
          ],
        }}
        onExport={handleExport}
      />
    );

    expect(screen.getByTestId("modal-timing-error")).toHaveTextContent(
      "Please add From and To shift times (not total hours only) for worked date(s): 2026-11-23."
    );
    expect(screen.getByTestId("confirm-download-diary-btn")).toBeDisabled();
    expect(handleExport).not.toHaveBeenCalled();
  });

  it("submits site_reporting_date and site_leaving_date on download", async () => {
    const handleExport = vi.fn().mockResolvedValue(undefined);
    render(
      <SiteDiaryExportModal
        isOpen={true}
        onClose={vi.fn()}
        projects={sampleProjects}
        defaultEngineer={{ id: 7, full_name: "Manish Sharma", employee_code: "SYS-0007" }}
        weekStartDate="2026-11-23"
        weekEndDate="2026-11-29"
        timesheetId={99}
        onExport={handleExport}
      />
    );

    fireEvent.change(screen.getByTestId("range-start-date"), {
      target: { value: "2026-11-21" },
    });
    fireEvent.change(screen.getByTestId("range-end-date"), {
      target: { value: "2026-11-25" },
    });

    fireEvent.click(screen.getByTestId("confirm-download-diary-btn"));

    await waitFor(() => {
      expect(handleExport).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: 1,
          format: "excel",
          siteReportingDate: "2026-11-21",
          siteLeavingDate: "2026-11-25",
          employeeId: 7,
        }),
        { rangeMode: "custom" }
      );
    });
  });
});
