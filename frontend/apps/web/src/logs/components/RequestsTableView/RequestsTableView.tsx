import { useState, useEffect, useCallback, useMemo } from "react";
import { Table, Badge, Button, Spinner, EmptyState, TableSkeleton, IconActivity, useDebouncedValue, type TableColumn, type BadgeVariant } from "@systrol/ui";
import { fetchRequestLogs } from "../../../api/logs";
import { getErrorMessage, isAbortError } from "../../../api";
import type { RequestLogItem } from "../../types";
import styles from "./RequestsTableView.module.css";

export interface RequestsTableViewProps {
  search?: string;
  methodFilter?: string;
  statusCodeFilter?: string;
  statusClassFilter?: string;
  minDurationFilter?: string;
  startDate?: string;
  endDate?: string;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

export function RequestsTableView({
  search = "",
  methodFilter = "",
  statusCodeFilter = "",
  statusClassFilter = "",
  minDurationFilter = "",
  startDate = "",
  endDate = "",
  hasActiveFilters = false,
  onResetFilters,
}: RequestsTableViewProps) {
  const [requests, setRequests] = useState<RequestLogItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [prevCursor, setPrevCursor] = useState<string | null>(null);
  const [currentCursor, setCurrentCursor] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const debouncedSearch = useDebouncedValue(search, 300);

  const extractCursor = (urlStr: string | null): string | null => {
    if (!urlStr) return null;
    try {
      const parsed = new URL(urlStr, window.location.origin);
      return parsed.searchParams.get("cursor");
    } catch {
      return null;
    }
  };

  const loadRequests = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const params = {
          search: debouncedSearch.trim() || undefined,
          method: methodFilter || undefined,
          status_code: statusCodeFilter || undefined,
          status_class: statusClassFilter || undefined,
          min_duration_ms: minDurationFilter || undefined,
          start_date: startDate || undefined,
          end_date: endDate || undefined,
          cursor,
        };
        const res = signal
          ? await fetchRequestLogs(params, { signal })
          : await fetchRequestLogs(params);
        setRequests(res.results || []);
        setNextCursor(extractCursor(res.next));
        setPrevCursor(extractCursor(res.previous));
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setErrorMsg(getErrorMessage(err, "Failed to load request logs."));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [debouncedSearch, methodFilter, statusCodeFilter, statusClassFilter, minDurationFilter, startDate, endDate]
  );

  useEffect(() => {
    setCurrentCursor(undefined);
    const controller = new AbortController();
    void loadRequests(undefined, controller.signal);
    return () => controller.abort();
  }, [loadRequests]);

  const handleNextPage = () => {
    if (nextCursor) {
      setCurrentCursor(nextCursor);
      loadRequests(nextCursor);
    }
  };

  const handlePrevPage = () => {
    if (prevCursor) {
      setCurrentCursor(prevCursor);
      loadRequests(prevCursor);
    }
  };

  const getStatusBadgeVariant = (code: number): BadgeVariant => {
    if (code >= 200 && code < 300) return "success";
    if (code >= 300 && code < 400) return "info";
    if (code >= 400 && code < 500) return "warning";
    return "danger";
  };

  const formatSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  };

  const columns: TableColumn<RequestLogItem>[] = useMemo(
    () => [
      {
        key: "created_at",
        header: "Timestamp",
        width: "160px",
        render: (item) => (
          <span className={styles.timestampCell} data-testid={`req-ts-${item.id}`}>
            {new Date(item.created_at).toLocaleString()}
          </span>
        ),
      },
      {
        key: "method",
        header: "Method",
        width: "100px",
        render: (item) => (
          <span data-testid={`req-method-${item.id}`}>
            <Badge variant="brand">{item.method}</Badge>
          </span>
        ),
      },
      {
        key: "status_code",
        header: "Status",
        width: "110px",
        render: (item) => (
          <span data-testid={`req-status-${item.id}`}>
            <Badge variant={getStatusBadgeVariant(item.status_code)}>
              {item.status_code}
            </Badge>
          </span>
        ),
      },
      {
        key: "path",
        header: "Path",
        render: (item) => (
          <span className={styles.entityCell} data-testid={`req-path-${item.id}`}>
            {item.path}
          </span>
        ),
      },
      {
        key: "duration_ms",
        header: "Duration",
        width: "110px",
        render: (item) => (
          <span
            className={styles.actionCell}
            data-testid={`req-duration-${item.id}`}
            style={{ color: item.duration_ms > 500 ? "var(--color-warning)" : undefined }}
          >
            {item.duration_ms} ms
          </span>
        ),
      },
      {
        key: "response_size_bytes",
        header: "Size",
        width: "100px",
        render: (item) => (
          <span className={styles.ipCell} data-testid={`req-size-${item.id}`}>
            {formatSize(item.response_size_bytes)}
          </span>
        ),
      },
      {
        key: "actor_label",
        header: "Actor",
        width: "140px",
        render: (item) => (
          <span className={styles.actorName} data-testid={`req-actor-${item.id}`}>
            {item.actor_label}
          </span>
        ),
      },
      {
        key: "ip_address",
        header: "IP Address",
        width: "120px",
        render: (item) => (
          <span className={styles.ipCell} data-testid={`req-ip-${item.id}`}>
            {item.ip_address || "-"}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className={styles.container} data-testid="requests-table-view">
      {errorMsg && (
        <div role="alert" className={styles.errorAlert} data-testid="requests-error-alert">
          <span>{errorMsg}</span>
          <Button size="sm" variant="secondary" onClick={() => loadRequests(currentCursor)}>
            Retry
          </Button>
        </div>
      )}

      <div className={styles.tableCard} data-testid="requests-table-card" aria-busy={isLoading}>
        {isLoading && requests.length === 0 ? (
          <div data-testid="requests-loading">
            <TableSkeleton rows={6} columns={8} />
          </div>
        ) : requests.length === 0 ? (
          <div data-testid="requests-empty-state">
            <EmptyState
              variant={hasActiveFilters ? "filtered" : "default"}
              icon={<IconActivity size={28} />}
              title="No requests recorded"
              description={
                hasActiveFilters
                  ? "No HTTP request telemetry matches the current filters."
                  : "No HTTP request telemetry has been captured yet."
              }
              action={
                hasActiveFilters && onResetFilters ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onResetFilters}
                    data-testid="requests-reset-filters-btn"
                  >
                    Reset Filters
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => void loadRequests(currentCursor)}>
                    Refresh
                  </Button>
                )
              }
            />
          </div>
        ) : (
          <>
            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                data-testid="requests-refetching"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "var(--space-2)",
                  padding: "var(--space-2) var(--space-4)",
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-neutral-60-text-muted)",
                  borderBottom: "1px solid var(--color-neutral-60-border-subtle)",
                }}
              >
                <Spinner size="sm" />
                <span>Updating request logs...</span>
              </div>
            )}
            <Table
              data={requests}
              columns={columns}
              rowKey={(item) => item.id}
            />
            <div className={styles.paginationFooter} data-testid="requests-pagination-footer">
              <span className={styles.paginationMeta}>
                Viewing page ({requests.length} records)
              </span>
              <div className={styles.paginationNav}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!prevCursor || isLoading}
                  onClick={handlePrevPage}
                  data-testid="requests-prev-btn"
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!nextCursor || isLoading}
                  onClick={handleNextPage}
                  data-testid="requests-next-btn"
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
