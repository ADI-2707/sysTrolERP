import { useState, useEffect, useCallback, useMemo } from "react";
import { Table, Button, Spinner, EmptyState, TableSkeleton, IconError, useDebouncedValue, type TableColumn } from "@systrol/ui";
import { fetchErrorLogs } from "../../../api/logs";
import { getErrorMessage, isAbortError } from "../../../api";
import type { ErrorLogItem } from "../../types";
import { ErrorDetailDrawer } from "../ErrorDetailDrawer";
import styles from "./ErrorsTableView.module.css";

export interface ErrorsTableViewProps {
  search?: string;
  errorClassFilter?: string;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

export function ErrorsTableView({
  search = "",
  errorClassFilter = "",
  hasActiveFilters = false,
  onResetFilters,
}: ErrorsTableViewProps) {
  const [errors, setErrors] = useState<ErrorLogItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [prevCursor, setPrevCursor] = useState<string | null>(null);
  const [currentCursor, setCurrentCursor] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedError, setSelectedError] = useState<ErrorLogItem | null>(null);
  const debouncedSearch = useDebouncedValue(search, 300);
  const debouncedErrorClass = useDebouncedValue(errorClassFilter, 300);

  const extractCursor = (urlStr: string | null): string | null => {
    if (!urlStr) return null;
    try {
      const parsed = new URL(urlStr, window.location.origin);
      return parsed.searchParams.get("cursor");
    } catch {
      return null;
    }
  };

  const loadErrors = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const params = {
          search: debouncedSearch.trim() || undefined,
          error_class: debouncedErrorClass.trim() || undefined,
          cursor,
        };
        const res = signal
          ? await fetchErrorLogs(params, { signal })
          : await fetchErrorLogs(params);
        setErrors(res.results || []);
        setNextCursor(extractCursor(res.next));
        setPrevCursor(extractCursor(res.previous));
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setErrorMsg(getErrorMessage(err, "Failed to load error logs."));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [debouncedSearch, debouncedErrorClass]
  );

  useEffect(() => {
    setCurrentCursor(undefined);
    const controller = new AbortController();
    void loadErrors(undefined, controller.signal);
    return () => controller.abort();
  }, [loadErrors]);

  const handleNextPage = () => {
    if (nextCursor) {
      setCurrentCursor(nextCursor);
      loadErrors(nextCursor);
    }
  };

  const handlePrevPage = () => {
    if (prevCursor) {
      setCurrentCursor(prevCursor);
      loadErrors(prevCursor);
    }
  };

  const columns: TableColumn<ErrorLogItem>[] = useMemo(
    () => [
      {
        key: "created_at",
        header: "Timestamp",
        width: "160px",
        render: (item) => (
          <span className={styles.timestampCell} data-testid={`error-ts-${item.id}`}>
            {new Date(item.created_at).toLocaleString()}
          </span>
        ),
      },
      {
        key: "error_class",
        header: "Error Class",
        width: "200px",
        render: (item) => (
          <span className={styles.actionCell} data-testid={`error-class-${item.id}`} style={{ color: "var(--color-danger)" }}>
            {item.error_class}
          </span>
        ),
      },
      {
        key: "message",
        header: "Message",
        render: (item) => (
          <span className={styles.summaryCell} data-testid={`error-msg-${item.id}`}>
            {item.message}
          </span>
        ),
      },
      {
        key: "path",
        header: "Request",
        width: "200px",
        render: (item) => (
          <span className={styles.entityCell} data-testid={`error-path-${item.id}`}>
            {item.method} {item.path}
          </span>
        ),
      },
      {
        key: "actor_label",
        header: "Actor",
        width: "140px",
        render: (item) => (
          <span className={styles.actorName} data-testid={`error-actor-${item.id}`}>
            {item.actor_label}
          </span>
        ),
      },
      {
        key: "request_id",
        header: "Request ID",
        width: "140px",
        render: (item) => (
          <span className={styles.ipCell} data-testid={`error-req-id-${item.id}`}>
            {item.request_id ? item.request_id.slice(0, 8) + "..." : "-"}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className={styles.container} data-testid="errors-table-view">
      {errorMsg && (
        <div role="alert" className={styles.errorAlert} data-testid="errors-error-alert">
          <span>{errorMsg}</span>
          <Button size="sm" variant="secondary" onClick={() => loadErrors(currentCursor)}>
            Retry
          </Button>
        </div>
      )}

      <div className={styles.tableCard} data-testid="errors-table-card" aria-busy={isLoading}>
        {isLoading && errors.length === 0 ? (
          <div data-testid="errors-loading">
            <TableSkeleton rows={6} columns={6} />
          </div>
        ) : errors.length === 0 ? (
          <div data-testid="errors-empty-state">
            <EmptyState
              variant={hasActiveFilters ? "filtered" : "default"}
              icon={<IconError size={28} />}
              title="No errors recorded"
              description={
                hasActiveFilters
                  ? "No application errors match the selected filter criteria."
                  : "No application errors have been recorded."
              }
              action={
                hasActiveFilters && onResetFilters ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onResetFilters}
                    data-testid="errors-reset-filters-btn"
                  >
                    Reset Filters
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => void loadErrors(currentCursor)}>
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
                data-testid="errors-refetching"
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
                <span>Updating error logs...</span>
              </div>
            )}
            <Table
              data={errors}
              columns={columns}
              rowKey={(item) => item.id}
              onRowClick={(item) => setSelectedError(item)}
            />
            <div className={styles.paginationFooter} data-testid="errors-pagination-footer">
              <span className={styles.paginationMeta}>
                Viewing page ({errors.length} records)
              </span>
              <div className={styles.paginationNav}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!prevCursor || isLoading}
                  onClick={handlePrevPage}
                  data-testid="errors-prev-btn"
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!nextCursor || isLoading}
                  onClick={handleNextPage}
                  data-testid="errors-next-btn"
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      <ErrorDetailDrawer
        isOpen={selectedError !== null}
        onClose={() => setSelectedError(null)}
        errorLog={selectedError}
      />
    </div>
  );
}
