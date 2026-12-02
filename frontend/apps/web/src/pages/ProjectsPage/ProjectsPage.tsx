import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Tabs, EmptyState, Button, Pagination, IconBriefcase, IconSearch, useDebouncedValue } from "@systrol/ui";
import { useAuth } from "../../auth";
import { getErrorMessage, isAbortError } from "../../api";
import { fetchProjects, createProject, type CreateProjectPayload } from "../../api/projects";
import type { ProjectListItem } from "../../projects/types";
import { ProjectCard } from "../../projects/components/ProjectCard";
import { ProjectListToolbar } from "../../projects/components/ProjectListToolbar";
import { CreateProjectModal } from "../../projects/components/CreateProjectModal";
import { AssignmentMatrix } from "../../projects/components/AssignmentMatrix";
import { ProjectCardSkeleton } from "../../projects/components/ProjectCardSkeleton";
import styles from "./ProjectsPage.module.css";

export function ProjectsPage() {
  const navigate = useNavigate();
  const { isSuperAdmin, isAdmin } = useAuth();
  const canManageProjects = isSuperAdmin || isAdmin;

  const [activeTab, setActiveTab] = useState<string>("projects");
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [activeFilter, setActiveFilter] = useState<string>("active");
  const [sortFilter, setSortFilter] = useState<string>("-created_at");
  const [page, setPage] = useState<number>(1);
  const pageSize = 12;
  const [totalCount, setTotalCount] = useState<number>(0);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  const handleCreateProject = async (payload: CreateProjectPayload) => {
    await createProject(payload);
    await loadProjects();
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
  };

  const handleStatusFilterChange = (val: string) => {
    setStatusFilter(val);
    setPage(1);
  };

  const handleActiveFilterChange = (val: string) => {
    setActiveFilter(val);
    setPage(1);
  };

  const handleSortFilterChange = (val: string) => {
    setSortFilter(val);
    setPage(1);
  };

  const loadProjects = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError(null);
      try {
        const params: {
          search?: string;
          status?: string;
          is_active?: boolean;
          ordering?: string;
          page?: number;
          page_size?: number;
        } = {
          page,
          page_size: pageSize,
        };
        if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
        if (statusFilter) params.status = statusFilter;
        if (sortFilter) params.ordering = sortFilter;
        if (!canManageProjects) {
          params.is_active = true;
        } else if (activeFilter === "active") {
          params.is_active = true;
        } else if (activeFilter === "inactive") {
          params.is_active = false;
        }

        const res = await fetchProjects(params, signal ? { signal } : undefined);
        setProjects(res.results || []);
        setTotalCount(res.count || 0);
      } catch (err: unknown) {
        if (isAbortError(err)) return;
        setError(getErrorMessage(err, "Failed to load projects."));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [debouncedSearch, statusFilter, activeFilter, sortFilter, canManageProjects, page]
  );

  const prevSearchRef = useRef(debouncedSearch);

  useEffect(() => {
    if (prevSearchRef.current !== debouncedSearch) {
      prevSearchRef.current = debouncedSearch;
      if (page !== 1) {
        setPage(1);
        return;
      }
    }
    const controller = new AbortController();
    void loadProjects(controller.signal);
    return () => controller.abort();
  }, [loadProjects, debouncedSearch, page]);

  const displayedProjects = useMemo(() => {
    if (!canManageProjects) {
      return projects.filter((p) => p.is_active && p.status !== "COMPLETED");
    }
    return projects;
  }, [projects, canManageProjects]);

  const hasActiveFilters = Boolean(
    search.trim() || statusFilter || (canManageProjects && activeFilter !== "active")
  );

  const handleClearFilters = () => {
    setSearch("");
    setStatusFilter("");
    setActiveFilter("active");
    setPage(1);
  };

  const tabs = useMemo(
    () => [
      { id: "projects", label: "Projects" },
      { id: "assignments", label: "Assignments" },
    ],
    []
  );

  const handleCardClick = (project: ProjectListItem) => {
    navigate(`/projects/${project.id}`);
  };

  return (
    <div className={styles.pageContainer} data-testid="projects-page">
      <div className={styles.headerSection}>
        <div className={styles.titleArea}>
          <h1 className={styles.title}>Project Management</h1>
          <p className={styles.subtitle}>
            Track project engineering, manufacturing, trials, and step execution.
          </p>
        </div>
        {canManageProjects && (
          <div className={styles.headerActions}>
            <Button
              type="button"
              variant="primary"
              onClick={() => setIsCreateModalOpen(true)}
              data-testid="create-project-btn"
            >
              Create Project
            </Button>
          </div>
        )}
      </div>

      {canManageProjects && (
        <div className={styles.tabsWrapper} data-testid="admin-projects-tabs">
          <Tabs
            tabs={tabs}
            activeTab={activeTab}
            onChange={setActiveTab}
            aria-label="Project Management Navigation"
          />
        </div>
      )}

      {activeTab === "projects" && (
        <div
          role="tabpanel"
          id="tabpanel-projects"
          aria-labelledby={canManageProjects ? "tab-projects" : undefined}
          className={styles.tabPanel}
        >
          <ProjectListToolbar
            search={search}
            onSearchChange={handleSearchChange}
            statusFilter={statusFilter}
            onStatusFilterChange={handleStatusFilterChange}
            activeFilter={activeFilter}
            onActiveFilterChange={handleActiveFilterChange}
            sortFilter={sortFilter}
            onSortFilterChange={handleSortFilterChange}
          />

          {error && (
            <div role="alert" className={styles.errorAlert} data-testid="projects-error">
              <span>{error}</span>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void loadProjects()}
                data-testid="projects-retry-btn"
              >
                Retry
              </Button>
            </div>
          )}

          {isLoading ? (
            <div className={styles.projectsGrid} data-testid="projects-loading">
              {Array.from({ length: 6 }).map((_, i) => (
                <ProjectCardSkeleton key={i} />
              ))}
            </div>
          ) : displayedProjects.length === 0 ? (
            <div data-testid="projects-empty-state">
              {hasActiveFilters ? (
                <EmptyState
                  variant="filtered"
                  icon={<IconSearch size={28} />}
                  title="No matching projects"
                  description="No projects match your search or filter criteria."
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleClearFilters}
                      data-testid="projects-clear-filters-btn"
                    >
                      Clear Filters
                    </Button>
                  }
                />
              ) : canManageProjects ? (
                <EmptyState
                  variant="welcome"
                  icon={<IconBriefcase size={28} />}
                  title="No projects created yet"
                  description="Create your first project to track engineering stages and assign team members."
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setIsCreateModalOpen(true)}
                      data-testid="projects-empty-create-btn"
                    >
                      Create First Project
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  variant="welcome"
                  icon={<IconBriefcase size={28} />}
                  title="No assigned projects"
                  description="You are not currently assigned to any active projects. Contact an administrator to get assigned."
                />
              )}
            </div>
          ) : (
            <>
              <div className={styles.projectsGrid} data-testid="projects-grid">
                {displayedProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    onClick={handleCardClick}
                  />
                ))}
              </div>
              {totalCount > 0 && (
                <div className={styles.paginationFooter} data-testid="projects-pagination-footer">
                  <span className={styles.paginationMeta} data-testid="projects-pagination-meta">
                    Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount} projects
                  </span>
                  <Pagination
                    page={page}
                    pageSize={pageSize}
                    total={totalCount}
                    onChange={setPage}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}

      {activeTab === "assignments" && canManageProjects && (
        <div
          role="tabpanel"
          id="tabpanel-assignments"
          aria-labelledby="tab-assignments"
          className={styles.tabPanel}
          data-testid="assignments-matrix-panel"
        >
          <AssignmentMatrix canManage={canManageProjects} />
        </div>
      )}

      {canManageProjects && (
        <CreateProjectModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateProject}
        />
      )}
    </div>
  );
}
