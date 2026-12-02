import { useState, useEffect, useCallback } from "react";
import { Button, Badge, Sparkline, LineChart, BarChart, Tabs, DetailSkeleton, Spinner, type TabItem } from "@systrol/ui";
import { getErrorMessage } from "../../../api";
import { fetchTelemetrySummary } from "../../../api/logs";
import type { TelemetrySummaryData } from "../../types";
import styles from "./TelemetryDashboard.module.css";

export type TimeWindowKey = "1h" | "24h" | "7d";

export function TelemetryDashboard() {
  const [timeRange, setTimeRange] = useState<TimeWindowKey>("24h");
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);
  const [summary, setSummary] = useState<TelemetrySummaryData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setIsLoading(true);
    else setIsRefreshing(true);
    setErrorMsg(null);
    try {
      const data = await fetchTelemetrySummary();
      setSummary(data);
    } catch (err: unknown) {
      setErrorMsg(getErrorMessage(err, "Failed to load telemetry summary."));
    } finally {
      if (showLoading) setIsLoading(false);
      else setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = window.setInterval(() => {
      loadData(false);
    }, 30000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadData]);

  if (isLoading && !summary) {
    return (
      <DetailSkeleton
        cards={4}
        sections={3}
        testId="telemetry-loading"
        ariaLabel="Loading telemetry metrics"
      />
    );
  }

  if (errorMsg && !summary) {
    return (
      <div className={styles.errorAlert} role="alert" data-testid="telemetry-error">
        <span>{errorMsg}</span>
        <Button size="sm" variant="secondary" onClick={() => loadData(true)}>
          Retry
        </Button>
      </div>
    );
  }

  const current = summary ? summary[timeRange] : null;
  const errorRate = current
    ? ((current.error_count / Math.max(1, current.total_requests)) * 100).toFixed(2)
    : "0.00";

  const requestVolumeData = summary
    ? [
        { label: "1h", value: summary["1h"].total_requests },
        { label: "24h", value: summary["24h"].total_requests },
        { label: "7d", value: summary["7d"].total_requests },
      ]
    : [];

  const errorVolumeData = summary
    ? [
        { label: "1h", value: summary["1h"].error_count, color: "#ef4444" },
        { label: "24h", value: summary["24h"].error_count, color: "#ef4444" },
        { label: "7d", value: summary["7d"].error_count, color: "#ef4444" },
      ]
    : [];

  const latencyTrendData = summary
    ? [
        { label: "1h Avg", value: summary["1h"].avg_duration_ms },
        { label: "1h P95", value: summary["1h"].p95_duration_ms },
        { label: "24h Avg", value: summary["24h"].avg_duration_ms },
        { label: "24h P95", value: summary["24h"].p95_duration_ms },
        { label: "7d Avg", value: summary["7d"].avg_duration_ms },
        { label: "7d P95", value: summary["7d"].p95_duration_ms },
      ]
    : [];

  const rangeTabs: TabItem[] = [
    { id: "1h", label: "1 Hour", "data-testid": "range-btn-1h" },
    { id: "24h", label: "24 Hours", "data-testid": "range-btn-24h" },
    { id: "7d", label: "7 Days", "data-testid": "range-btn-7d" },
  ];

  return (
    <div className={styles.container} data-testid="telemetry-dashboard">
      <div className={styles.topBar}>
        <div className={styles.rangeButtonGroup}>
          <Tabs
            tabs={rangeTabs}
            activeTab={timeRange}
            onChange={(id) => setTimeRange(id as TimeWindowKey)}
            aria-label="Time window selector"
            variant="pills"
          />
        </div>

        <div className={styles.controlsRight}>
          {isRefreshing && (
            <span
              role="status"
              aria-live="polite"
              data-testid="telemetry-refreshing"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "var(--space-1)",
                fontSize: "var(--font-size-xs)",
                color: "var(--color-neutral-60-text-muted)",
              }}
            >
              <Spinner size="sm" />
              <span>Refreshing...</span>
            </span>
          )}
          <label className={styles.autoRefreshLabel}>
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              data-testid="telemetry-auto-refresh-toggle"
            />
            Auto-refresh (30s)
          </label>
          <Button
            size="sm"
            variant="secondary"
            loading={isRefreshing}
            disabled={isRefreshing}
            onClick={() => loadData(false)}
            data-testid="telemetry-refresh-btn"
          >
            Refresh
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className={styles.errorAlert} role="alert" data-testid="telemetry-refresh-error">
          <span>{errorMsg}</span>
          <div className={styles.errorActions}>
            <Button size="sm" variant="secondary" onClick={() => loadData(false)}>
              Retry
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setErrorMsg(null)}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {current && (
        <div className={styles.metricsGrid}>
          <div className={styles.metricCard} data-testid="metric-total-requests">
            <div className={styles.cardHeader}>
              <h4 className={styles.cardTitle}>Total Requests</h4>
              <Badge variant="brand">{timeRange.toUpperCase()}</Badge>
            </div>
            <div className={styles.cardMain}>
              <span className={styles.cardValue} data-testid="val-total-requests">
                {current.total_requests.toLocaleString()}
              </span>
              <Sparkline
                data={summary ? [summary["1h"].total_requests, summary["24h"].total_requests, summary["7d"].total_requests] : []}
                width={80}
                height={28}
                fill
              />
            </div>
            <div className={styles.cardSub}>Cumulative requests in window</div>
          </div>

          <div className={styles.metricCard} data-testid="metric-error-rate">
            <div className={styles.cardHeader}>
              <h4 className={styles.cardTitle}>Error Rate</h4>
              <Badge variant={current.error_count > 0 ? "warning" : "success"}>
                {current.error_count > 0 ? "Errors Detected" : "Optimal"}
              </Badge>
            </div>
            <div className={styles.cardMain}>
              <span className={styles.cardValue} data-testid="val-error-rate">
                {errorRate}%
              </span>
              <span className={styles.cardSub} data-testid="val-error-count">
                {current.error_count} errors
              </span>
            </div>
            <div className={styles.cardSub}>Failed HTTP requests / 5xx errors</div>
          </div>

          <div className={styles.metricCard} data-testid="metric-avg-latency">
            <div className={styles.cardHeader}>
              <h4 className={styles.cardTitle}>Avg Latency</h4>
              <Badge variant="info">Response Time</Badge>
            </div>
            <div className={styles.cardMain}>
              <span className={styles.cardValue} data-testid="val-avg-latency">
                {current.avg_duration_ms} ms
              </span>
              <Sparkline
                data={summary ? [summary["1h"].avg_duration_ms, summary["24h"].avg_duration_ms, summary["7d"].avg_duration_ms] : []}
                color="#2563eb"
                width={80}
                height={28}
              />
            </div>
            <div className={styles.cardSub}>Mean server processing time</div>
          </div>

          <div className={styles.metricCard} data-testid="metric-p95-latency">
            <div className={styles.cardHeader}>
              <h4 className={styles.cardTitle}>P95 Latency</h4>
              <Badge variant="default">95th Percentile</Badge>
            </div>
            <div className={styles.cardMain}>
              <span className={styles.cardValue} data-testid="val-p95-latency">
                {current.p95_duration_ms} ms
              </span>
              <Sparkline
                data={summary ? [summary["1h"].p95_duration_ms, summary["24h"].p95_duration_ms, summary["7d"].p95_duration_ms] : []}
                color="#64748b"
                width={80}
                height={28}
              />
            </div>
            <div className={styles.cardSub}>Worst 5% request latency</div>
          </div>
        </div>
      )}

      {summary && (
        <div className={styles.chartsSection}>
          <div className={styles.chartCard} data-testid="requests-volume-chart">
            <div className={styles.chartHeader}>
              <h3 className={styles.chartTitle}>Request Volume by Window</h3>
              <span className={styles.chartSubtitle}>Total HTTP requests</span>
            </div>
            <BarChart
              data={requestVolumeData}
              height={180}
              showValues
              unit=" req"
              ariaLabel="Requests volume chart"
            />
          </div>

          <div className={styles.chartCard} data-testid="errors-volume-chart">
            <div className={styles.chartHeader}>
              <h3 className={styles.chartTitle}>Error Volume by Window</h3>
              <span className={styles.chartSubtitle}>Total exceptions & 5xx</span>
            </div>
            <BarChart
              data={errorVolumeData}
              height={180}
              showValues
              unit=" err"
              ariaLabel="Errors volume chart"
            />
          </div>

          <div className={styles.chartCard} style={{ gridColumn: "1 / -1" }} data-testid="latency-trend-chart">
            <div className={styles.chartHeader}>
              <h3 className={styles.chartTitle}>Latency Overview (Avg vs P95)</h3>
              <span className={styles.chartSubtitle}>Milliseconds response duration</span>
            </div>
            <LineChart
              data={latencyTrendData}
              height={220}
              unit=" ms"
              color="#16a34a"
              ariaLabel="Latency profile chart"
            />
          </div>
        </div>
      )}
    </div>
  );
}
