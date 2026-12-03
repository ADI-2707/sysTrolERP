import { useState, useEffect, useCallback, useMemo } from "react";
import { Table, Badge, Button, Spinner, EmptyState, TableSkeleton, IconLogs, useDebouncedValue, type TableColumn } from "@systrol/ui";
import { fetchAuditLogs } from "../../../api/logs";
import { getErrorMessage, isAbortError } from "../../../api";
import type { AuditLogItem } from "../../types";
import { AuditDetailDrawer } from "../AuditDetailDrawer";
import styles from "./AuditTableView.module.css";

export interface AuditTableViewProps {
  search?: string;
  actionFilter?: string;
  actorFilter?: string;
  entityTypeFilter?: string;
  startDate?: string;
  endDate?: string;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

export function AuditTableView({
  search = "",
  actionFilter = "",
  actorFilter = "",
  entityTypeFilter = "",
  startDate = "",
  endDate = "",
  hasActiveFilters = false,
  onResetFilters,
}: AuditTableViewProps) {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [prevCursor, setPrevCursor] = useState<string | null>(null);
  const [currentCursor, setCurrentCursor] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);
  const debouncedSearch = useDebouncedValue(search, 300);
  const debouncedActor = useDebouncedValue(actorFilter, 300);

  const extractCursor = (urlStr: string | null): string | null => {
    if (!urlStr) return null;
    try {
      const parsed = new URL(urlStr, window.location.origin);
      return parsed.searchParams.get("cursor");
    } catch {
      return null;
    }
  };

  const loadLogs = useCallback(
    async (cursor?: string, signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = {
          search: debouncedSearch.trim() || undefined,
          action: actionFilter || undefined,
          actor: debouncedActor.trim() || undefined,
          entity_type: entityTypeFilter || undefined,
          start_date: startDate || undefined,
          end_date: endDate || undefined,
          cursor,
        };
        const res = signal
          ? await fetchAuditLogs(params, { signal })
          : await fetchAuditLogs(params);
        setLogs(res.results || []);
        setNextCursor(extractCursor(res.next));
        setPrevCursor(extractCursor(res.previous));
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setError(getErrorMessage(err, "Failed to load audit logs."));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [debouncedSearch, actionFilter, debouncedActor, entityTypeFilter, startDate, endDate]
  );

  useEffect(() => {
    setCurrentCursor(undefined);
    const controller = new AbortController();
    void loadLogs(undefined, controller.signal);
    return () => controller.abort();
  }, [loadLogs]);

  const handleNextPage = () => {
    if (nextCursor) {
      setCurrentCursor(nextCursor);
      loadLogs(nextCursor);
    }
  };

  const handlePrevPage = () => {
    if (prevCursor) {
      setCurrentCursor(prevCursor);
      loadLogs(prevCursor);
    }
  };

  const columns: TableColumn<AuditLogItem>[] = useMemo(
    () => [
      {
        key: "created_at",
        header: "Timestamp",
        width: "160px",
        render: (item) => (
          <span className={styles.timestampCell} data-testid={`audit-ts-${item.id}`}>
            {new Date(item.created_at).toLocaleString()}
          </span>
        ),
      },
      {
        key: "actor",
        header: "Actor",
        width: "170px",
        render: (item) => (
          <div className={styles.actorCell} data-testid={`audit-actor-${item.id}`}>
            <span className={styles.actorName}>{item.actor_label}</span>
            <Badge variant="brand">{item.actor_kind}</Badge>
          </div>
        ),
      },
      {
        key: "action",
        header: "Action",
        width: "190px",
        render: (item) => (
          <span className={styles.actionCell} data-testid={`audit-action-${item.id}`}>
            {item.action}
          </span>
        ),
      },
      {
        key: "entity",
        header: "Entity",
        width: "150px",
        render: (item) => (
          <span className={styles.entityCell} data-testid={`audit-entity-${item.id}`}>
            {item.entity_type} #{item.entity_id}
          </span>
        ),
      },
      {
        key: "summary",
        header: "Summary",
        render: (item) => (
          <span className={styles.summaryCell} data-testid={`audit-summary-${item.id}`}>
            {item.summary}
          </span>
        ),
      },
      {
        key: "ip_address",
        header: "IP Address",
        width: "130px",
        render: (item) => (
          <span className={styles.ipCell} data-testid={`audit-ip-${item.id}`}>
            {item.ip_address || "-"}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className={styles.container} data-testid="audit-table-view">
      {error && (
        <div role="alert" className={styles.errorAlert} data-testid="audit-error-alert">
          <span>{error}</span>
          <Button size="sm" variant="secondary" onClick={() => loadLogs(currentCursor)}>
            Retry
          </Button>
        </div>
      )}

      <div className={styles.tableCard} data-testid="audit-table-card" aria-busy={isLoading}>
        {isLoading && logs.length === 0 ? (
          <div data-testid="audit-loading">
            <TableSkeleton rows={6} columns={6} />
          </div>
        ) : logs.length === 0 ? (
          <div data-testid="audit-empty-state">
            <EmptyState
              variant={hasActiveFilters ? "filtered" : "default"}
              icon={<IconLogs size={28} />}
              title="No audit events found"
              description={
                hasActiveFilters
                  ? "No audit records match the current filter criteria."
                  : "No audit events have been recorded yet."
              }
              action={
                hasActiveFilters && onResetFilters ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onResetFilters}
                    data-testid="audit-reset-filters-btn"
                  >
                    Reset Filters
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => void loadLogs(currentCursor)}>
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
                data-testid="audit-refetching"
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
                <span>Updating audit records...</span>
              </div>
            )}
            <Table
              data={logs}
              columns={columns}
              rowKey={(item) => item.id}
              onRowClick={(item) => setSelectedLog(item)}
            />
            <div className={styles.paginationFooter} data-testid="audit-pagination-footer">
              <span className={styles.paginationMeta}>
                Viewing page ({logs.length} records)
              </span>
              <div className={styles.paginationNav}>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!prevCursor || isLoading}
                  onClick={handlePrevPage}
                  data-testid="audit-prev-btn"
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!nextCursor || isLoading}
                  onClick={handleNextPage}
                  data-testid="audit-next-btn"
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      <AuditDetailDrawer
        isOpen={selectedLog !== null}
        onClose={() => setSelectedLog(null)}
        log={selectedLog}
      />
    </div>
  );
}
