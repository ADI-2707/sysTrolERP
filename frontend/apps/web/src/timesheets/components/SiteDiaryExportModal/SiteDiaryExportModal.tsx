import { useState, useEffect, useMemo } from "react";
import { Modal, Button, Input, RadioGroup, Radio } from "@systrol/ui";
import { ApiClientError, exportSiteDiary, type ExportSiteDiaryParams } from "../../../api";
import type { TimesheetEntryData } from "../../types";
import { getCompanyToday, getWeekBounds, parseIsoDate } from "../../utils/dateUtils";
import styles from "./SiteDiaryExportModal.module.css";

export interface SiteDiaryProjectOption {
  id: number;
  code: string;
  name: string;
  client_name?: string;
  site_city_or_plant?: string;
  site_country?: string;
}

export interface SiteDiaryEngineerOption {
  id?: number;
  full_name: string;
  employee_code: string;
}

export interface SiteDiaryExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: SiteDiaryProjectOption[];
  initialProjectId?: number | null;
  lockProject?: boolean;
  engineerOptions?: SiteDiaryEngineerOption[];
  defaultEngineer?: SiteDiaryEngineerOption | null;
  timesheetId?: number;
  weekStartDate?: string;
  weekEndDate?: string;
  entriesByProject?: Record<number, TimesheetEntryData[]>;
  defaultFormat?: "pdf" | "excel";
  onExport?: (
    params: ExportSiteDiaryParams,
    meta: { rangeMode: "week" | "month" | "custom" }
  ) => Promise<void> | void;
}

function getCappedWeekEnd(weekStart: string, weekEnd: string, today: string): string {
  if (weekEnd > today) {
    return today < weekStart ? weekStart : today;
  }
  return weekEnd;
}

function countWeekSheets(startIso: string, endIso: string): number {
  if (!startIso || !endIso || startIso > endIso) return 0;
  const firstMonday = parseIsoDate(getWeekBounds(startIso).monday);
  const lastMonday = parseIsoDate(getWeekBounds(endIso).monday);
  const diffDays = Math.round((lastMonday.getTime() - firstMonday.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, Math.floor(diffDays / 7) + 1);
}

export function SiteDiaryExportModal({
  isOpen,
  onClose,
  projects,
  initialProjectId = null,
  lockProject = false,
  engineerOptions,
  defaultEngineer = null,
  timesheetId,
  weekStartDate,
  weekEndDate,
  entriesByProject,
  defaultFormat = "excel",
  onExport,
}: SiteDiaryExportModalProps) {
  const todayStr = useMemo(() => getCompanyToday(), []);
  const fallbackStart = weekStartDate || todayStr;
  const fallbackEnd = weekEndDate
    ? getCappedWeekEnd(fallbackStart, weekEndDate, todayStr)
    : todayStr;

  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(
    initialProjectId ?? projects[0]?.id ?? null
  );
  const [selectedEngineerId, setSelectedEngineerId] = useState<number | undefined>(
    defaultEngineer?.id ?? engineerOptions?.[0]?.id
  );
  const [selectedFormat, setSelectedFormat] = useState<"pdf" | "excel">(defaultFormat);
  const [rangeMode, setRangeMode] = useState<"week" | "month" | "custom">(
    weekStartDate ? "week" : "custom"
  );
  const [reportingDate, setReportingDate] = useState(fallbackStart);
  const [leavingDate, setLeavingDate] = useState(fallbackEnd);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedProjectId(initialProjectId ?? projects[0]?.id ?? null);
      setSelectedEngineerId(defaultEngineer?.id ?? engineerOptions?.[0]?.id);
      setSelectedFormat(defaultFormat);
      setRangeMode(weekStartDate ? "week" : "custom");
      setReportingDate(fallbackStart);
      setLeavingDate(fallbackEnd);
      setExportError(null);
    }
  }, [
    isOpen,
    initialProjectId,
    projects,
    defaultEngineer?.id,
    engineerOptions,
    defaultFormat,
    weekStartDate,
    fallbackStart,
    fallbackEnd,
  ]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? projects[0] ?? null,
    [projects, selectedProjectId]
  );

  const selectedEngineer = useMemo(() => {
    if (engineerOptions && engineerOptions.length > 0 && selectedEngineerId !== undefined) {
      return engineerOptions.find((e) => e.id === selectedEngineerId) ?? engineerOptions[0];
    }
    return defaultEngineer ?? engineerOptions?.[0] ?? null;
  }, [engineerOptions, selectedEngineerId, defaultEngineer]);

  const weekCount = useMemo(
    () => countWeekSheets(reportingDate, leavingDate),
    [reportingDate, leavingDate]
  );

  const missingTimingDates = useMemo(() => {
    if (!selectedProject || !entriesByProject) return [];
    const entries = entriesByProject[selectedProject.id] || [];
    const dates: string[] = [];
    for (const e of entries) {
      const inRange =
        (!reportingDate || e.date >= reportingDate) &&
        (!leavingDate || e.date <= leavingDate);
      if (
        inRange &&
        parseFloat(e.hours || "0") > 0 &&
        (!e.start_time || !e.end_time)
      ) {
        dates.push(e.date);
      }
    }
    return dates;
  }, [selectedProject, entriesByProject, reportingDate, leavingDate]);

  const handleRangeModeChange = (mode: "week" | "month" | "custom") => {
    setRangeMode(mode);
    setExportError(null);
    const anchorDate = weekStartDate || todayStr;
    if (mode === "week" && weekStartDate && weekEndDate) {
      setReportingDate(weekStartDate);
      setLeavingDate(getCappedWeekEnd(weekStartDate, weekEndDate, todayStr));
    } else if (mode === "month") {
      const parts = anchorDate.split("-");
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10);
      const start = `${year}-${String(month).padStart(2, "0")}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const end = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
      setReportingDate(start);
      setLeavingDate(end);
    }
  };

  const handleDownload = async () => {
    if (!selectedProject) return;
    if (missingTimingDates.length > 0) {
      setExportError(
        `Please add From and To shift times (not total hours only) for worked date(s): ${missingTimingDates.join(", ")}.`
      );
      return;
    }

    const params: ExportSiteDiaryParams = {
      projectId: selectedProject.id,
      format: selectedFormat,
      startDate: reportingDate,
      endDate: leavingDate,
      siteReportingDate: reportingDate,
      siteLeavingDate: leavingDate,
      timesheetId: rangeMode === "week" ? timesheetId : undefined,
      employeeId: selectedEngineer?.id,
    };

    try {
      setIsExporting(true);
      setExportError(null);
      if (onExport) {
        await onExport(params, { rangeMode });
      } else {
        await exportSiteDiary(params);
      }
      onClose();
    } catch (err: unknown) {
      let message = "Failed to export site diary";
      if (err instanceof ApiClientError && err.fields && Object.keys(err.fields).length > 0) {
        const fieldMessages = Object.values(err.fields).flat().filter(Boolean);
        if (fieldMessages.length > 0) {
          message = fieldMessages.join(" ");
        } else if (err.message) {
          message = err.message;
        }
      } else if (err instanceof Error && err.message) {
        message = err.message;
      }
      setExportError(message);
    } finally {
      setIsExporting(false);
    }
  };

  const isDateInverted = Boolean(reportingDate && leavingDate && reportingDate > leavingDate);
  const siteLocationLabel = selectedProject
    ? [selectedProject.site_city_or_plant, selectedProject.site_country]
        .filter((v) => Boolean(v && v.trim()))
        .join(", ") || "-"
    : "-";
  const customerLabel = selectedProject
    ? (selectedProject.client_name || "").trim() || selectedProject.name
    : "-";

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isExporting) onClose();
      }}
      title="Export Project Site Diary"
      size="sm"
    >
      <div className={styles.modalContent}>
        {projects.length === 0 ? (
          <p className={styles.modalEmptyNotice}>No projects available to export.</p>
        ) : (
          <>
            <p className={styles.modalDescription}>
              Generates one worksheet per calendar week (Wk_1..Wk_N) strictly for the selected project with From–To shift hours and Man Days.
            </p>

            {exportError && (
              <div className={styles.modalAlertDanger} role="alert" data-testid="export-diary-error">
                {exportError}
              </div>
            )}

            {missingTimingDates.length > 0 && !exportError && (
              <div className={styles.modalAlertDanger} role="alert" data-testid="modal-timing-error">
                Please add From and To shift times (not total hours only) for worked date(s):{" "}
                {missingTimingDates.join(", ")}.
              </div>
            )}

            <div className={styles.modalFieldGroup}>
              <label htmlFor="site-diary-project-select" className={styles.modalFieldLabel}>
                Project / Site
              </label>
              <select
                id="site-diary-project-select"
                className={styles.modalSelect}
                value={selectedProject?.id ?? ""}
                onChange={(e) => {
                  setSelectedProjectId(Number(e.target.value));
                  setExportError(null);
                }}
                disabled={isExporting || lockProject}
                data-testid="site-diary-project-select"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            {engineerOptions && engineerOptions.length > 0 && (
              <div className={styles.modalFieldGroup}>
                <label htmlFor="site-diary-engineer-select" className={styles.modalFieldLabel}>
                  Site Engineer
                </label>
                <select
                  id="site-diary-engineer-select"
                  className={styles.modalSelect}
                  value={selectedEngineer?.id ?? ""}
                  onChange={(e) => {
                    setSelectedEngineerId(Number(e.target.value));
                    setExportError(null);
                  }}
                  disabled={isExporting}
                  data-testid="site-diary-engineer-select"
                >
                  {engineerOptions.map((eng) => (
                    <option key={eng.id ?? eng.employee_code} value={eng.id ?? ""}>
                      {eng.full_name} ({eng.employee_code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={styles.autoMetaCard} data-testid="site-diary-auto-meta">
              <div className={styles.autoMetaRow}>
                <span className={styles.autoMetaLabel}>Customer:</span>
                <span className={styles.autoMetaVal}>{customerLabel}</span>
              </div>
              <div className={styles.autoMetaRow}>
                <span className={styles.autoMetaLabel}>Site Location:</span>
                <span className={styles.autoMetaVal}>{siteLocationLabel}</span>
              </div>
              {selectedEngineer && (
                <>
                  <div className={styles.autoMetaRow}>
                    <span className={styles.autoMetaLabel}>Engineer:</span>
                    <span className={styles.autoMetaVal}>{selectedEngineer.full_name}</span>
                  </div>
                  <div className={styles.autoMetaRow}>
                    <span className={styles.autoMetaLabel}>Employee No.:</span>
                    <span className={styles.autoMetaVal}>{selectedEngineer.employee_code}</span>
                  </div>
                </>
              )}
            </div>

            <div className={styles.modalFieldGroup}>
              <label className={styles.modalFieldLabel}>Site Reporting & Leaving Dates</label>
              {weekStartDate && weekEndDate && (
                <div className={styles.rangePresetGroup}>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={[
                      styles.rangePresetBtn,
                      rangeMode === "week" && styles.rangePresetActive,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => handleRangeModeChange("week")}
                    data-testid="preset-week-btn"
                  >
                    Current Week
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={[
                      styles.rangePresetBtn,
                      rangeMode === "month" && styles.rangePresetActive,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => handleRangeModeChange("month")}
                    data-testid="preset-month-btn"
                  >
                    Full Month
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={[
                      styles.rangePresetBtn,
                      rangeMode === "custom" && styles.rangePresetActive,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => handleRangeModeChange("custom")}
                    data-testid="preset-custom-btn"
                  >
                    Custom Range
                  </Button>
                </div>
              )}

              <div className={styles.customDateRow}>
                <div className={styles.dateInputWrapper}>
                  <span className={styles.dateInputSubLabel}>Site Reporting Date</span>
                  <Input
                    type="date"
                    size="sm"
                    className={styles.rangeDateInput}
                    value={reportingDate}
                    max={todayStr}
                    onChange={(e) => {
                      setReportingDate(e.target.value);
                      setRangeMode("custom");
                      setExportError(null);
                    }}
                    disabled={isExporting}
                    data-testid="range-start-date"
                  />
                </div>
                <div className={styles.dateInputWrapper}>
                  <span className={styles.dateInputSubLabel}>Site Leaving Date</span>
                  <Input
                    type="date"
                    size="sm"
                    className={styles.rangeDateInput}
                    value={leavingDate}
                    min={reportingDate}
                    onChange={(e) => {
                      setLeavingDate(e.target.value);
                      setRangeMode("custom");
                      setExportError(null);
                    }}
                    disabled={isExporting}
                    data-testid="range-end-date"
                  />
                </div>
              </div>

              {weekCount > 0 && !isDateInverted && (
                <div className={styles.weekCountHint} data-testid="site-diary-week-count">
                  Generates {weekCount} week {weekCount === 1 ? "sheet" : "sheets"} (Wk_1
                  {weekCount > 1 ? ` – Wk_${weekCount}` : ""})
                </div>
              )}

              {isDateInverted && (
                <div className={styles.modalAlertDanger} role="alert" data-testid="range-date-error">
                  End date must be on or after start date
                </div>
              )}
            </div>

            <div className={styles.modalFieldGroup}>
              <label className={styles.modalFieldLabel}>Export Format</label>
              <RadioGroup
                name="exportFormat"
                value={selectedFormat}
                onChange={(val) => setSelectedFormat(val as "pdf" | "excel")}
                className={styles.formatRadioGroup}
                disabled={isExporting}
              >
                <Radio
                  value="excel"
                  label="Excel Spreadsheet (.xlsx)"
                  disabled={isExporting}
                  data-testid="format-radio-excel"
                />
                <Radio
                  value="pdf"
                  label="PDF Document (.pdf)"
                  disabled={isExporting}
                  data-testid="format-radio-pdf"
                />
              </RadioGroup>
            </div>

            <div className={styles.modalActionsRow}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={styles.modalCancelBtn}
                onClick={onClose}
                disabled={isExporting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className={styles.modalDownloadBtn}
                loading={isExporting}
                disabled={
                  isExporting ||
                  !selectedProject ||
                  !reportingDate ||
                  !leavingDate ||
                  isDateInverted ||
                  missingTimingDates.length > 0
                }
                title={
                  missingTimingDates.length > 0
                    ? "Add From and To shift times for all worked dates before exporting"
                    : isDateInverted
                    ? "End date must be on or after start date"
                    : undefined
                }
                onClick={() => void handleDownload()}
                data-testid="confirm-download-diary-btn"
              >
                Download Diary
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
