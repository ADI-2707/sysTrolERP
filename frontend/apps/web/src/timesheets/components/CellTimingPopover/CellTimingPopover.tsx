import { useState, useMemo, type ReactNode } from "react";
import { Popover } from "../../../ui/components/Overlays/Popover";
import styles from "./CellTimingPopover.module.css";

export interface CellTimingPopoverProps {
  startTime?: string | null;
  endTime?: string | null;
  hours: string;
  step?: number;
  isEditable: boolean;
  projectCode: string;
  date: string;
  onSaveTiming: (
    startTime: string | null,
    endTime: string | null,
    newHours?: string
  ) => void;
  trigger?: ReactNode;
}

export function calculateDurationHours(
  start: string,
  end: string,
  breakHours: number = 0,
  step: number = 0.25
): string | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return null;

  let totalMinutes = eh * 60 + em - (sh * 60 + sm);
  if (totalMinutes < 0) {
    totalMinutes += 24 * 60;
  }

  const netHours = Math.max(0, totalMinutes / 60 - breakHours);
  const stepFactor = 1 / step;
  const rounded = Math.round(netHours * stepFactor) / stepFactor;
  return rounded.toFixed(2);
}

export function CellTimingPopover({
  startTime,
  endTime,
  hours,
  step = 0.25,
  isEditable,
  projectCode,
  date,
  onSaveTiming,
  trigger,
}: CellTimingPopoverProps) {
  const [fromTime, setFromTime] = useState<string>(startTime || "");
  const [toTime, setToTime] = useState<string>(endTime || "");
  const [breakHours, setBreakHours] = useState<string>("0.0");
  const [timingError, setTimingError] = useState<string | null>(null);

  const hasTiming = Boolean(startTime && endTime);

  const calculatedHours = useMemo(() => {
    const b = parseFloat(breakHours) || 0;
    return calculateDurationHours(fromTime, toTime, b, step);
  }, [fromTime, toTime, breakHours, step]);

  const defaultTrigger = (
    <button
      type="button"
      className={[styles.timingTrigger, hasTiming && styles.hasActiveTiming]
        .filter(Boolean)
        .join(" ")}
      aria-label={
        hasTiming
          ? `Shift timing: ${startTime} to ${endTime}`
          : `Add shift timing for ${projectCode} on ${date}`
      }
      title={
        hasTiming
          ? `Shift: ${startTime} – ${endTime}`
          : "Add timing duration"
      }
      data-testid={`timing-trigger-${projectCode}-${date}`}
    >
      <svg
        className={styles.timingIconSvg}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    </button>
  );

  return (
    <div
      className={styles.popoverWrapper}
      onClick={(e) => e.stopPropagation()}
    >
      <Popover
        placement="bottom-start"
        trigger={trigger ?? defaultTrigger}
        content={({ close }) => {
          const handleApplyToHours = () => {
            if (!fromTime || !toTime || calculatedHours === null) {
              setTimingError("Please enter both From and To shift times.");
              return;
            }
            if (parseFloat(calculatedHours) <= 0) {
              setTimingError("Shift duration must be greater than 0 hours.");
              return;
            }
            setTimingError(null);
            onSaveTiming(fromTime, toTime, calculatedHours);
            close();
          };

          const handleSaveTimingOnly = () => {
            if (!fromTime || !toTime) {
              setTimingError("Please enter both From and To shift times.");
              return;
            }
            if (parseFloat(hours || "0") <= 0) {
              setTimingError("Use Apply to Hours to calculate and record hours from From and To times.");
              return;
            }
            setTimingError(null);
            onSaveTiming(fromTime, toTime);
            close();
          };

          const handleClear = () => {
            setFromTime("");
            setToTime("");
            setTimingError(null);
            onSaveTiming(null, null);
            close();
          };

          return (
            <div
              className={styles.popoverCard}
              data-testid="cell-timing-popover"
            >
              <div className={styles.popoverHeader}>
                <span className={styles.popoverTitle}>
                  Shift Timing (From – To Required)
                </span>
                <span className={styles.popoverSubtitle}>
                  {projectCode} &bull; {date} {hours ? `(${hours}h)` : ""}
                </span>
              </div>

              {timingError && (
                <div role="alert" className={styles.popoverError} data-testid="timing-popover-error">
                  {timingError}
                </div>
              )}

              {isEditable ? (
                <>
                  <div className={styles.formGrid}>
                    <div className={styles.fieldGroup}>
                      <label
                        htmlFor={`timing-from-${date}`}
                        className={styles.fieldLabel}
                      >
                        From
                      </label>
                      <input
                        id={`timing-from-${date}`}
                        type="time"
                        className={styles.timeInput}
                        value={fromTime}
                        onChange={(e) => {
                          setFromTime(e.target.value);
                          setTimingError(null);
                        }}
                        data-testid="timing-from-input"
                      />
                    </div>
                    <div className={styles.fieldGroup}>
                      <label
                        htmlFor={`timing-to-${date}`}
                        className={styles.fieldLabel}
                      >
                        To
                      </label>
                      <input
                        id={`timing-to-${date}`}
                        type="time"
                        className={styles.timeInput}
                        value={toTime}
                        onChange={(e) => {
                          setToTime(e.target.value);
                          setTimingError(null);
                        }}
                        data-testid="timing-to-input"
                      />
                    </div>
                  </div>

                  <div className={styles.fieldGroup}>
                    <label
                      htmlFor={`timing-break-${date}`}
                      className={styles.fieldLabel}
                    >
                      Break Deduction (Hours)
                    </label>
                    <input
                      id={`timing-break-${date}`}
                      type="number"
                      step="0.25"
                      min="0"
                      max="12"
                      className={styles.timeInput}
                      value={breakHours}
                      onChange={(e) => setBreakHours(e.target.value)}
                      data-testid="timing-break-input"
                    />
                  </div>

                  {calculatedHours !== null && (
                    <div className={styles.durationPreview}>
                      <span className={styles.durationLabel}>
                        Calculated Duration:
                      </span>
                      <span className={styles.durationValue}>
                        {calculatedHours} hrs
                      </span>
                    </div>
                  )}

                  <div className={styles.popoverActions}>
                    {hasTiming && (
                      <button
                        type="button"
                        className={`${styles.actionBtn} ${styles.btnGhost}`}
                        onClick={handleClear}
                        data-testid="timing-clear-btn"
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.btnGhost}`}
                      onClick={close}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.btnSecondary}`}
                      onClick={handleSaveTimingOnly}
                      data-testid="timing-save-only-btn"
                    >
                      Save Timing
                    </button>
                    <button
                      type="button"
                      className={`${styles.actionBtn} ${styles.btnPrimary}`}
                      onClick={handleApplyToHours}
                      data-testid="timing-apply-hours-btn"
                    >
                      Apply to Hours
                    </button>
                  </div>
                </>
              ) : (
                <div className={styles.readonlyTiming}>
                  {hasTiming ? (
                    <div>
                      <strong>Recorded Shift:</strong> {startTime} – {endTime}
                    </div>
                  ) : (
                    <div>No shift timing specified for this date.</div>
                  )}
                </div>
              )}
            </div>
          );
        }}
      />
    </div>
  );
}
