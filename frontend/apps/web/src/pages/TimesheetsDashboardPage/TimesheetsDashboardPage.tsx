import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, EmptyState, IconCalendar, Spinner, useDebouncedValue, useOptionalToast, useUiLock } from "@systrol/ui";
import { getErrorMessage, isAbortError } from "../../api";
import { useAuth } from "../../auth";
import { useWeekNavigation } from "../../timesheets/hooks/useWeekNavigation";
import { parseIsoDate } from "../../timesheets/utils/dateUtils";
import { DashboardSummaryCards } from "../../timesheets/components/DashboardSummaryCards";
import { TimesheetGrid } from "../../timesheets/components/TimesheetGrid";
import { TimesheetGridSkeleton } from "../../timesheets/components/TimesheetGridSkeleton";
import { AdminTimesheetTabs } from "../../timesheets/components/AdminTimesheetTabs";
import { TeamTimesheetReviewGrid } from "../../timesheets/components/TeamTimesheetReviewGrid";
import { SystemTelemetryCards } from "../../timesheets/components/SystemTelemetryCards";
import { WelcomeBanner } from "../../timesheets/components/WelcomeBanner";
import { useTimesheetAutosave } from "../../timesheets/hooks/useTimesheetAutosave";
import {
  fetchOwnTimesheet,
  fetchTimesheetSummary,
  fetchTeamTimesheets,
  approveTimesheet,
  returnTimesheet,
  overrideTimesheet,
  createTimesheetRow,
  deleteTimesheetRow,
  submitOwnTimesheet,
} from "../../api/timesheets";
import {
  fetchHealthCheck,
  fetchTelemetrySummary,
  type HealthCheckData,
  type TelemetrySummaryData,
} from "../../api/telemetry";
import type {
  TimesheetData,
  DashboardSummaryData,
  TeamTimesheetItem,
  TimesheetStatus,
} from "../../timesheets/types";
import styles from "./TimesheetsDashboardPage.module.css";

function parseValidWeekParam(weekParam: string | null): string | undefined {
  if (!weekParam || !/^\d{4}-\d{2}-\d{2}$/.test(weekParam.trim())) {
    return undefined;
  }
  const parsed = parseIsoDate(weekParam.trim());
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }
  return weekParam.trim();
}

export function TimesheetsDashboardPage() {
  const { user, isSuperAdmin, isAdmin } = useAuth();
  const isSuper = isSuperAdmin;
  const canReviewTeam = isSuper || isAdmin;
  const { lock, unlock } = useUiLock();
  const optionalToast = useOptionalToast();
  const [searchParams] = useSearchParams();

  const weekParam = parseValidWeekParam(searchParams.get("week"));
  const employeeParam = searchParams.get("employee")?.trim() || "";
  const tabParam = searchParams.get("tab")?.trim() || "";

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (isSuper) return "team";
    if (canReviewTeam && (tabParam === "team" || Boolean(employeeParam))) return "team";
    return "my";
  });
  const {
    monday: currentWeekStart,
    displayRange,
    isCurrent,
    canGoNext,
    goToPreviousWeek,
    goToNextWeek,
    setWeek,
  } = useWeekNavigation(weekParam);

  const [ownTimesheet, setOwnTimesheet] = useState<TimesheetData | null>(null);
  const [adminSummary, setAdminSummary] = useState<DashboardSummaryData | null>(null);
  const [teamTimesheets, setTeamTimesheets] = useState<TeamTimesheetItem[]>([]);
  const [reviewPage, setReviewPage] = useState<number>(1);
  const reviewPageSize = 20;
  const [reviewSearch, setReviewSearch] = useState<string>(employeeParam);
  const debouncedReviewSearch = useDebouncedValue(reviewSearch, 300);
  const [reviewStatus, setReviewStatus] = useState<string>("ALL");
  const [reviewAllPending, setReviewAllPending] = useState<boolean>(false);
  const [reviewDepartment, setReviewDepartment] = useState<string>("");
  const [totalReviewCount, setTotalReviewCount] = useState<number>(0);
  const [healthData, setHealthData] = useState<HealthCheckData | null>(null);
  const [telemetryData, setTelemetryData] = useState<TelemetrySummaryData | null>(null);
  const [isOwnLoading, setIsOwnLoading] = useState(!isSuper);
  const [isTeamLoading, setIsTeamLoading] = useState(canReviewTeam);
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [ownError, setOwnError] = useState<string | null>(null);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const lastSyncedSearchRef = useRef<string>(searchParams.toString());
  const hasInitializedPendingModeRef = useRef<boolean>(Boolean(weekParam || employeeParam));

  useEffect(() => {
    const serialized = searchParams.toString();
    if (serialized === lastSyncedSearchRef.current) {
      return;
    }
    lastSyncedSearchRef.current = serialized;

    if (weekParam || employeeParam) {
      hasInitializedPendingModeRef.current = true;
    }
    if (weekParam) {
      setWeek(weekParam);
    }
    if (employeeParam && canReviewTeam) {
      setActiveTab("team");
      setReviewSearch(employeeParam);
      setReviewAllPending(false);
      setReviewPage(1);
    } else if (tabParam === "team" && canReviewTeam) {
      setActiveTab("team");
    } else if (tabParam === "my" && !isSuper) {
      setActiveTab("my");
    }
  }, [searchParams, weekParam, employeeParam, tabParam, canReviewTeam, isSuper, setWeek]);

  const handleReviewSearchChange = (val: string) => {
    setReviewSearch(val);
  };

  const handleReviewStatusChange = (val: string) => {
    hasInitializedPendingModeRef.current = true;
    setReviewStatus(val);
    setReviewPage(1);
  };

  const handleReviewAllPendingChange = (val: boolean) => {
    hasInitializedPendingModeRef.current = true;
    setReviewAllPending(val);
    setReviewPage(1);
  };

  const handleReviewDepartmentChange = (val: string) => {
    setReviewDepartment(val);
    setReviewPage(1);
  };

  useEffect(() => {
    setReviewPage(1);
  }, [currentWeekStart]);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      const reqOptions = signal ? { signal } : undefined;
      if (!isSuper) {
        setIsOwnLoading(true);
        setOwnError(null);
      }
      if (canReviewTeam) {
        setIsTeamLoading(true);
        setTeamError(null);
        setSummaryError(null);
      }
      if (isSuper) {
        setTelemetryError(null);
      }

      const teamParams: {
        week?: string;
        page: number;
        page_size: number;
        search?: string;
        status?: string;
        department?: string;
        all_pending?: boolean;
      } = {
        page: reviewPage,
        page_size: reviewPageSize,
      };
      if (!reviewAllPending) {
        teamParams.week = currentWeekStart;
      } else {
        teamParams.all_pending = true;
      }
      if (debouncedReviewSearch.trim()) teamParams.search = debouncedReviewSearch.trim();
      if (!reviewAllPending && reviewStatus !== "ALL") teamParams.status = reviewStatus;
      if (reviewDepartment) teamParams.department = reviewDepartment;

      const [ownRes, sumRes, teamRes, healthRes, telRes] = await Promise.allSettled([
        !isSuper ? fetchOwnTimesheet(currentWeekStart, reqOptions) : Promise.resolve(null),
        canReviewTeam ? fetchTimesheetSummary(currentWeekStart, reqOptions) : Promise.resolve(null),
        canReviewTeam ? fetchTeamTimesheets(teamParams, reqOptions) : Promise.resolve(null),
        isSuper ? fetchHealthCheck(reqOptions) : Promise.resolve(null),
        isSuper ? fetchTelemetrySummary(reqOptions) : Promise.resolve(null),
      ]);

      if (signal?.aborted) return;

      if (!isSuper) {
        if (ownRes.status === "fulfilled") {
          setOwnTimesheet(ownRes.value);
        } else if (!isAbortError(ownRes.reason)) {
          setOwnError(getErrorMessage(ownRes.reason, "Failed to load timesheet data. Please try again."));
        }
        setIsOwnLoading(false);
      }

      if (canReviewTeam) {
        if (sumRes.status === "fulfilled") {
          setAdminSummary(sumRes.value);
          if (!hasInitializedPendingModeRef.current && sumRes.value) {
            hasInitializedPendingModeRef.current = true;
            if (sumRes.value.pending_approval_count > 0 && !reviewAllPending) {
              setReviewAllPending(true);
            }
          }
        } else if (!isAbortError(sumRes.reason)) {
          setSummaryError(getErrorMessage(sumRes.reason, "Failed to load summary metrics."));
        }

        if (teamRes.status === "fulfilled" && teamRes.value) {
          setTeamTimesheets(teamRes.value.results || []);
          setTotalReviewCount(teamRes.value.count || 0);
        } else if (teamRes.status === "rejected" && !isAbortError(teamRes.reason)) {
          setTeamError(getErrorMessage(teamRes.reason, "Failed to load team timesheets."));
        }
        setIsTeamLoading(false);
      }

      if (isSuper) {
        let telFailed = false;
        let firstTelReason: unknown = null;
        if (healthRes.status === "fulfilled" && healthRes.value) {
          setHealthData(healthRes.value);
        } else if (healthRes.status === "rejected" && !isAbortError(healthRes.reason)) {
          telFailed = true;
          firstTelReason = healthRes.reason;
        }
        if (telRes.status === "fulfilled" && telRes.value) {
          setTelemetryData(telRes.value);
        } else if (telRes.status === "rejected" && !isAbortError(telRes.reason)) {
          telFailed = true;
          if (!firstTelReason) firstTelReason = telRes.reason;
        }
        if (telFailed) {
          setTelemetryError(getErrorMessage(firstTelReason, "Failed to load system telemetry."));
        }
      }
    },
    [
      currentWeekStart,
      isSuper,
      canReviewTeam,
      reviewPage,
      debouncedReviewSearch,
      reviewStatus,
      reviewAllPending,
      reviewDepartment,
    ]
  );

  const prevReviewSearchRef = useRef(debouncedReviewSearch);

  useEffect(() => {
    if (prevReviewSearchRef.current !== debouncedReviewSearch) {
      prevReviewSearchRef.current = debouncedReviewSearch;
      if (reviewPage !== 1) {
        setReviewPage(1);
        return;
      }
    }
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, debouncedReviewSearch, reviewPage]);

  const dummyTimesheet: TimesheetData = useMemo(
    () => ({
      id: 0,
      week_start_date: currentWeekStart,
      week_end_date: currentWeekStart,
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
    [currentWeekStart]
  );

  const handleAutosaveError = useCallback(
    (err: unknown) => {
      const msg = getErrorMessage(err, "Failed to save hours.");
      setActionError(msg);
      optionalToast?.toast.error(msg);
    },
    [optionalToast]
  );

  const {
    timesheet: activeTimesheet,
    updateCell,
    updateTiming,
    cellStatuses,
    globalStatus,
  } = useTimesheetAutosave(ownTimesheet || dummyTimesheet, {
    onSaveError: handleAutosaveError,
  });

  const reportActionError = (err: unknown, fallback: string) => {
    const msg = getErrorMessage(err, fallback);
    setActionError(msg);
    optionalToast?.toast.error(msg);
  };

  const handleAddRow = async (projectId: number, description: string) => {
    setActionError(null);
    try {
      await createTimesheetRow({
        project_id: projectId,
        week: currentWeekStart,
        description,
      });
      await loadData();
    } catch (err: unknown) {
      reportActionError(err, "Failed to add project row.");
      throw err;
    }
  };

  const handleDeleteRow = async (rowId: number) => {
    setActionError(null);
    try {
      await deleteTimesheetRow(rowId);
      await loadData();
    } catch (err: unknown) {
      reportActionError(err, "Failed to remove project row.");
    }
  };

  const handleSubmitTimesheet = async () => {
    setActionError(null);
    try {
      lock("Submitting timesheet for approval...");
      await submitOwnTimesheet(currentWeekStart);
      await loadData();
    } catch (err: unknown) {
      reportActionError(err, "Failed to submit timesheet.");
    } finally {
      unlock();
    }
  };

  const handleApproveTeamTimesheet = async (id: number) => {
    setActionError(null);
    try {
      setProcessingId(id);
      lock("Approving timesheet...");
      await approveTimesheet(id);
      await loadData();
    } catch (err: unknown) {
      reportActionError(err, "Failed to approve timesheet.");
    } finally {
      setProcessingId(null);
      unlock();
    }
  };

  const handleReturnTeamTimesheet = async (id: number, reason: string) => {
    setActionError(null);
    try {
      setProcessingId(id);
      lock("Returning timesheet...");
      await returnTimesheet(id, reason);
      await loadData();
    } catch (err: unknown) {
      reportActionError(err, "Failed to return timesheet.");
      throw err;
    } finally {
      setProcessingId(null);
      unlock();
    }
  };

  const handleOverrideTeamTimesheet = async (
    id: number,
    payload: { reason: string; status: TimesheetStatus }
  ) => {
    setActionError(null);
    try {
      setProcessingId(id);
      lock("Updating timesheet status...");
      await overrideTimesheet(id, payload);
      await loadData();
    } catch (err: unknown) {
      reportActionError(err, "Failed to override timesheet status.");
      throw err;
    } finally {
      setProcessingId(null);
      unlock();
    }
  };

  const activeLoadError = activeTab === "team" ? teamError : ownError;
  const visibleError = activeLoadError || actionError;

  return (
    <div className={styles.pageContainer} data-testid="timesheets-dashboard-page">
      <div className={styles.topControls}>
        <div className={styles.sectionHeader}>
          <h1 className={styles.sectionTitle}>Timesheet Dashboard</h1>
          <p className={styles.sectionSubtitle}>
            Track and review project labor hours across weekly schedules.
          </p>
        </div>
      </div>

      <WelcomeBanner
        userId={user?.id}
        userName={user?.full_name}
        role={user?.role}
      />

      {visibleError && (
        <div role="alert" className={styles.errorBanner} data-testid="timesheets-error-banner">
          <span>{visibleError}</span>
          {activeLoadError ? (
            <Button variant="secondary" size="sm" onClick={() => void loadData()}>
              Retry
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setActionError(null)}>
              Dismiss
            </Button>
          )}
        </div>
      )}

      {isAdmin && (
        <AdminTimesheetTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          pendingCount={adminSummary?.pending_approval_count || 0}
        />
      )}

      {activeTab === "my" && !isSuper && (
        <div
          role="tabpanel"
          id="tabpanel-my"
          aria-labelledby="tab-my"
          className={styles.tabPanel}
          aria-busy={isOwnLoading}
        >
          {ownTimesheet ? (
            <>
              {isOwnLoading && (
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="own-timesheet-refetching"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "var(--space-2)",
                    fontSize: "var(--font-size-xs)",
                    color: "var(--color-neutral-60-text-muted)",
                  }}
                >
                  <Spinner size="sm" />
                  <span>Loading week data...</span>
                </div>
              )}
              <DashboardSummaryCards timesheet={activeTimesheet} />
              <TimesheetGrid
                timesheet={activeTimesheet}
                engineer={
                  user
                    ? {
                        id: typeof user.id === "number" ? user.id : Number(user.id) || undefined,
                        full_name: user.full_name,
                        employee_code: user.employee_code,
                      }
                    : null
                }
                onCellChange={(projectId, date, hours) =>
                  updateCell(projectId, date, hours)
                }
                onNoteChange={(projectId, date, note) => {
                  const row = activeTimesheet.rows.find((r) => r.project.id === projectId);
                  const entry = row?.entries.find((e) => e.date === date);
                  const currentHours = entry?.hours || "0.00";
                  updateCell(projectId, date, currentHours, note);
                }}
                onTimingChange={(projectId, date, startTime, endTime, newHours) => {
                  updateTiming(projectId, date, startTime, endTime, newHours);
                }}
                onAddRow={handleAddRow}
                onDeleteRow={handleDeleteRow}
                onSubmitTimesheet={handleSubmitTimesheet}
                onPreviousWeek={goToPreviousWeek}
                onNextWeek={goToNextWeek}
                canGoNext={canGoNext}
                displayRange={displayRange}
                isCurrentWeek={isCurrent}
                cellStatuses={cellStatuses}
                globalStatus={globalStatus}
              />
            </>
          ) : isOwnLoading ? (
            <div className={styles.loadingPlaceholder}>
              <TimesheetGridSkeleton />
            </div>
          ) : !ownError ? (
            <div className={styles.loadingPlaceholder}>
              <EmptyState
                icon={<IconCalendar size={28} />}
                title="No timesheet available"
                description="We could not load a timesheet for this week."
                testId="timesheet-not-found-empty"
                action={
                  <Button variant="secondary" size="sm" onClick={() => void loadData()}>
                    Retry
                  </Button>
                }
              />
            </div>
          ) : null}
        </div>
      )}

      {activeTab === "team" && canReviewTeam && (
        <div
          role="tabpanel"
          id="tabpanel-team"
          aria-labelledby="tab-team"
          className={styles.tabPanel}
        >
          {isSuper && telemetryError && (
            <div role="alert" className={styles.errorBanner} data-testid="telemetry-partial-error">
              <span>{telemetryError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadData()}>
                Retry
              </Button>
            </div>
          )}
          {isSuper && (
            <SystemTelemetryCards health={healthData} telemetry={telemetryData} />
          )}
          {summaryError && (
            <div role="alert" className={styles.errorBanner} data-testid="summary-partial-error">
              <span>{summaryError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadData()}>
                Retry
              </Button>
            </div>
          )}
          {adminSummary && <DashboardSummaryCards adminSummary={adminSummary} />}
          <TeamTimesheetReviewGrid
            timesheets={teamTimesheets}
            onApprove={handleApproveTeamTimesheet}
            onReturn={handleReturnTeamTimesheet}
            onOverride={handleOverrideTeamTimesheet}
            isSuper={isSuper}
            isLoading={isTeamLoading}
            isProcessingId={processingId}
            page={reviewPage}
            pageSize={reviewPageSize}
            totalCount={totalReviewCount}
            onPageChange={setReviewPage}
            searchTerm={reviewSearch}
            onSearchChange={handleReviewSearchChange}
            statusFilter={reviewStatus}
            onStatusFilterChange={handleReviewStatusChange}
            allPending={reviewAllPending}
            onAllPendingChange={handleReviewAllPendingChange}
            departmentFilter={reviewDepartment}
            onDepartmentFilterChange={handleReviewDepartmentChange}
          />
        </div>
      )}
    </div>
  );
}
