import { useState, useEffect, useMemo, useCallback, useRef, type FormEvent } from "react";
import { Button, FormField, Input, FormSkeleton, useToast } from "@systrol/ui";
import { useAuth } from "../../../auth";
import { getErrorMessage } from "../../../api";
import { fetchTimesheetPolicy, updateTimesheetPolicy } from "../../../api/timesheetPolicy";
import type { TimesheetPolicyData } from "../../../timesheets/types";
import styles from "./TimesheetPolicyEditor.module.css";

export function TimesheetPolicyEditor() {
  const { isSuperAdmin } = useAuth();
  const { addToast } = useToast();

  const [policy, setPolicy] = useState<TimesheetPolicyData | null>(null);
  const [startTime, setStartTime] = useState("09:00:00");
  const [endTime, setEndTime] = useState("18:00:00");
  const [regularHours, setRegularHours] = useState("8.00");
  const [breakHours, setBreakHours] = useState("1.00");
  const [hourStep, setHourStep] = useState("0.25");
  const [overtimeThreshold, setOvertimeThreshold] = useState("8.00");

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const isDirty = useMemo(() => {
    if (!policy) return false;
    return (
      startTime !== (policy.standard_start_time || "09:00:00") ||
      endTime !== (policy.standard_end_time || "18:00:00") ||
      regularHours !== (policy.daily_regular_hours || "8.00") ||
      breakHours !== (policy.break_duration_hours || "1.00") ||
      hourStep !== (policy.hour_step || "0.25") ||
      overtimeThreshold !== (policy.overtime_threshold_daily || "8.00")
    );
  }, [policy, startTime, endTime, regularHours, breakHours, hourStep, overtimeThreshold]);

  const loadPolicy = useCallback(async () => {
    if (!isSuperAdmin) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await fetchTimesheetPolicy();
      if (isMountedRef.current) {
        setPolicy(data);
        setStartTime(data.standard_start_time || "09:00:00");
        setEndTime(data.standard_end_time || "18:00:00");
        setRegularHours(data.daily_regular_hours || "8.00");
        setBreakHours(data.break_duration_hours || "1.00");
        setHourStep(data.hour_step || "0.25");
        setOvertimeThreshold(data.overtime_threshold_daily || "8.00");
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        setLoadError(getErrorMessage(err, "Failed to load timesheet policy."));
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadPolicy();
  }, [loadPolicy]);

  if (!isSuperAdmin) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setIsSubmitting(true);

    try {
      const updated = await updateTimesheetPolicy({
        standard_start_time: startTime,
        standard_end_time: endTime,
        daily_regular_hours: regularHours,
        break_duration_hours: breakHours,
        hour_step: hourStep,
        overtime_threshold_daily: overtimeThreshold,
      });

      setPolicy(updated);
      addToast({
        type: "success",
        title: "Policy Updated",
        description: "Company timesheet standard hours and rules saved successfully.",
      });
    } catch (err: unknown) {
      setSaveError(getErrorMessage(err, "Failed to update timesheet policy."));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <FormSkeleton
        fields={6}
        testId="policy-loading"
        ariaLabel="Loading timesheet policy"
      />
    );
  }

  if (loadError && !policy) {
    return (
      <div className={styles.container} data-testid="timesheet-policy-editor">
        <div className={styles.header}>
          <h2 className={styles.title}>Timesheet Standard Policy</h2>
          <p className={styles.subtitle}>
            Define baseline workday hours, break spans, grid rounding increments, and daily overtime thresholds.
          </p>
        </div>
        <div role="alert" className={styles.loadErrorAlert} data-testid="policy-load-error">
          <span>{loadError}</span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void loadPolicy()}
            data-testid="policy-retry-btn"
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container} data-testid="timesheet-policy-editor">
      <div className={styles.header}>
        <h2 className={styles.title}>Timesheet Standard Policy</h2>
        <p className={styles.subtitle}>
          Define baseline workday hours, break spans, grid rounding increments, and daily overtime thresholds.
        </p>
      </div>

      {saveError && (
        <div role="alert" className={styles.errorAlert} data-testid="policy-error-alert">
          {saveError}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className={styles.formGrid}>
          <FormField id="policy-start-time" label="Standard Start Time">
            <Input
              id="policy-start-time"
              type="text"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              disabled={isSubmitting}
              data-testid="input-start-time"
              placeholder="09:00:00"
            />
          </FormField>

          <FormField id="policy-end-time" label="Standard End Time">
            <Input
              id="policy-end-time"
              type="text"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              disabled={isSubmitting}
              data-testid="input-end-time"
              placeholder="18:00:00"
            />
          </FormField>

          <FormField id="policy-regular-hours" label="Daily Regular Hours (h)">
            <Input
              id="policy-regular-hours"
              type="number"
              step="0.25"
              value={regularHours}
              onChange={(e) => setRegularHours(e.target.value)}
              disabled={isSubmitting}
              data-testid="input-regular-hours"
              placeholder="8.00"
            />
          </FormField>

          <FormField id="policy-break-hours" label="Break Duration (h)">
            <Input
              id="policy-break-hours"
              type="number"
              step="0.25"
              value={breakHours}
              onChange={(e) => setBreakHours(e.target.value)}
              disabled={isSubmitting}
              data-testid="input-break-hours"
              placeholder="1.00"
            />
          </FormField>

          <FormField id="policy-hour-step" label="Hour Step Increment (h)">
            <Input
              id="policy-hour-step"
              type="number"
              step="0.05"
              value={hourStep}
              onChange={(e) => setHourStep(e.target.value)}
              disabled={isSubmitting}
              data-testid="input-hour-step"
              placeholder="0.25"
            />
          </FormField>

          <FormField id="policy-overtime-threshold" label="Overtime Daily Threshold (h)">
            <Input
              id="policy-overtime-threshold"
              type="number"
              step="0.25"
              value={overtimeThreshold}
              onChange={(e) => setOvertimeThreshold(e.target.value)}
              disabled={isSubmitting}
              data-testid="input-overtime-threshold"
              placeholder="8.00"
            />
          </FormField>

          <div className={[styles.fullWidth, styles.infoBox].join(" ")} data-testid="policy-summary-callout">
            <span className={styles.infoTitle}>Workday Span Calculation:</span>
            <span>
              Standard shift spans from <strong>{startTime}</strong> to <strong>{endTime}</strong>. With a break duration of <strong>{breakHours}h</strong>, net regular working capacity is evaluated as <strong>{regularHours}h</strong> daily. Daily totals above <strong>{overtimeThreshold}h</strong> automatically qualify for Overtime (OT).
            </span>
          </div>
        </div>

        <div className={styles.submitBtn}>
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={!isDirty || isSubmitting}
            data-testid="submit-policy-btn"
          >
            Save Policy Changes
          </Button>
        </div>
      </form>
    </div>
  );
}
