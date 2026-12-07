import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Badge,
  ProgressBar,
  Stepper,
  Button,
  Modal,
  Input,
  FormField,
  EmptyState,
  useToast,
  useUiLock,
  IconChevronLeft,
  IconLock,
  IconSearch,
  IconUsers,
  type StepperItem,
  type StepStatus,
} from "@systrol/ui";
import { useAuth } from "../../auth";
import { ApiClientError, getErrorMessage } from "../../api";
import {
  fetchProjectDetail,
  updateStepStatus,
  insertSubStep,
  updateSubStep,
  deleteSubStep,
} from "../../api/projects";
import type { ProjectDetailData, ProjectStepDetail, StepStatusType, ProjectMemberDetail } from "../../projects/types";
import { SiteDiaryExportModal } from "../../timesheets/components/SiteDiaryExportModal";
import { ProjectDetailSkeleton } from "./ProjectDetailSkeleton";
import styles from "./ProjectDetailPage.module.css";

const nextStatusMap: Record<StepStatusType, StepStatusType> = {
  NOT_STARTED: "INITIATED",
  INITIATED: "IN_PROGRESS",
  IN_PROGRESS: "COMPLETED",
  COMPLETED: "COMPLETED",
  SKIPPED: "SKIPPED",
};

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isSuperAdmin, isAdmin } = useAuth();
  const { addToast } = useToast();
  const { lock, unlock } = useUiLock();
  const canManage = isSuperAdmin || isAdmin;

  const [isDiaryModalOpen, setIsDiaryModalOpen] = useState<boolean>(false);

  const [project, setProject] = useState<ProjectDetailData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const [stepToComplete, setStepToComplete] = useState<ProjectStepDetail | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState<boolean>(false);

  const [stepToSkip, setStepToSkip] = useState<ProjectStepDetail | null>(null);
  const [skipReason, setSkipReason] = useState<string>("");
  const [skipError, setSkipError] = useState<string | null>(null);
  const [isSkipping, setIsSkipping] = useState<boolean>(false);

  const [insertAfterStep, setInsertAfterStep] = useState<ProjectStepDetail | null>(null);
  const [subStepName, setSubStepName] = useState<string>("");
  const [insertError, setInsertError] = useState<string | null>(null);
  const [isInserting, setIsInserting] = useState<boolean>(false);

  const [stepToEdit, setStepToEdit] = useState<ProjectStepDetail | null>(null);
  const [editStepName, setEditStepName] = useState<string>("");
  const [editError, setEditError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState<boolean>(false);

  const [stepToDelete, setStepToDelete] = useState<ProjectStepDetail | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [stepFilter, setStepFilter] = useState<string>("ALL");
  const [memberSearch, setMemberSearch] = useState<string>("");

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    setErrorStatus(null);
    try {
      const data = await fetchProjectDetail(id);
      setProject(data);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setErrorStatus(err.status);
      }
      setError(getErrorMessage(err, "Failed to load project details."));
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const executeStatusChange = async (
    stepId: number,
    status: StepStatusType,
    confirm: boolean,
    reason?: string
  ) => {
    if (!project) return;
    setIsUpdatingStatus(true);
    lock("Updating step status...");
    try {
      if (reason) {
        await updateStepStatus(project.id, stepId, status, confirm, reason);
      } else {
        await updateStepStatus(project.id, stepId, status, confirm);
      }
      addToast({
        type: "success",
        title: "Status updated",
        description: `Step status updated to ${status.replace("_", " ")}.`,
      });
      await loadDetail();
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Update failed",
        description: getErrorMessage(err, "Failed to update step status."),
      });
    } finally {
      setIsUpdatingStatus(false);
      setStepToComplete(null);
      unlock();
    }
  };

  const handleAdvanceStep = (stepIdStr: string) => {
    if (!project || !canManage) return;
    const step = project.steps.find((s) => String(s.id) === stepIdStr);
    if (!step || step.status === "COMPLETED" || step.status === "SKIPPED") return;

    const nextStatus = nextStatusMap[step.status];
    if (nextStatus === "COMPLETED") {
      setStepToComplete(step);
    } else {
      executeStatusChange(step.id, nextStatus, false);
    }
  };


  const canAdvanceStep = useCallback(
    (stepItem: StepperItem): { canAdvance: boolean; reason?: string } => {
      if (!project) return { canAdvance: false };
      if (stepItem.status === "COMPLETED" || stepItem.status === "SKIPPED") {
        return { canAdvance: false };
      }

      const closureKeys = new Set(["MOM_AND_HANDOVER", "PAYMENT", "AMC"]);
      const momStep = project.steps.find((s) => s.key === "MOM_AND_HANDOVER");
      const isClosure =
        (stepItem.stepType && closureKeys.has(stepItem.stepType)) ||
        (momStep && stepItem.position >= momStep.position);

      if (isClosure) {
        const unresolved = project.steps
          .filter((s) => s.position < stepItem.position)
          .filter((s) => s.status !== "COMPLETED" && s.status !== "SKIPPED");
        if (unresolved.length > 0) {
          return {
            canAdvance: false,
            reason: `All prior stages must be Completed or Skipped before entering closure milestones. Unresolved: ${unresolved[0].name}.`,
          };
        }
      } else if (stepItem.position > 1) {
        const prevStep = project.steps.find((s) => s.position === stepItem.position - 1);
        if (
          prevStep &&
          prevStep.status !== "IN_PROGRESS" &&
          prevStep.status !== "COMPLETED" &&
          prevStep.status !== "SKIPPED"
        ) {
          return {
            canAdvance: false,
            reason: `Preceding step "${prevStep.name}" must be In Progress, Completed, or Skipped.`,
          };
        }
      }

      return { canAdvance: true };
    },
    [project]
  );

  const canSkipStep = useCallback(
    (stepItem: StepperItem) => {
      if (!canManage || !project) return false;
      if (stepItem.status === "COMPLETED" || stepItem.status === "SKIPPED") return false;
      return canAdvanceStep(stepItem).canAdvance;
    },
    [canManage, project, canAdvanceStep]
  );

  const handleOpenSkipModal = (stepIdStr: string) => {
    if (!project || !canManage) return;
    const step = project.steps.find((s) => String(s.id) === stepIdStr);
    if (!step || step.status === "COMPLETED" || step.status === "SKIPPED") return;
    setStepToSkip(step);
    setSkipReason("");
    setSkipError(null);
  };

  const handleCloseSkipModal = () => {
    if (isSkipping) return;
    setStepToSkip(null);
    setSkipReason("");
    setSkipError(null);
  };

  const handleConfirmSkip = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!project || !stepToSkip) return;
    setIsSkipping(true);
    setSkipError(null);
    lock("Skipping step...");
    try {
      await updateStepStatus(project.id, stepToSkip.id, "SKIPPED", true, skipReason.trim());
      addToast({
        type: "success",
        title: "Step skipped",
        description: `Step "${stepToSkip.name}" has been marked as skipped.`,
      });
      handleCloseSkipModal();
      await loadDetail();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, "Failed to skip step.");
      setSkipError(msg);
      addToast({
        type: "error",
        title: "Skip failed",
        description: msg,
      });
    } finally {
      setIsSkipping(false);
      unlock();
    }
  };

  const highestCompletedPosition = useMemo(() => {
    if (!project) return 0;
    const terminal = project.steps.filter((s) => s.status === "COMPLETED" || s.status === "SKIPPED");
    if (terminal.length === 0) return 0;
    return Math.max(...terminal.map((s) => s.position));
  }, [project]);

  const canInsertAfter = useCallback(
    (step: StepperItem) => {
      if (!canManage) return false;
      if (step.stepType === "AMC") return false;
      return step.position >= highestCompletedPosition;
    },
    [canManage, highestCompletedPosition]
  );

  const canEditCustom = useCallback(
    (step: StepperItem) => {
      return Boolean(canManage && step.isCustom && step.status === "NOT_STARTED");
    },
    [canManage]
  );

  const canDeleteCustom = useCallback(
    (step: StepperItem) => {
      return Boolean(canManage && step.isCustom && step.status === "NOT_STARTED");
    },
    [canManage]
  );

  const handleOpenInsertModal = (stepIdStr: string) => {
    if (!project || !canManage) return;
    const step = project.steps.find((s) => String(s.id) === stepIdStr);
    if (!step) return;
    setInsertAfterStep(step);
    setSubStepName("");
    setInsertError(null);
  };

  const handleCloseInsertModal = () => {
    if (isInserting) return;
    setInsertAfterStep(null);
    setSubStepName("");
    setInsertError(null);
  };

  const handleConfirmInsert = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!project || !insertAfterStep) return;
    const trimmed = subStepName.trim();
    if (!trimmed) {
      setInsertError("Sub-step name cannot be empty.");
      return;
    }
    setIsInserting(true);
    setInsertError(null);
    try {
      await insertSubStep(project.id, {
        after_step_id: insertAfterStep.id,
        name: trimmed,
      });
      addToast({
        type: "success",
        title: "Sub-step added",
        description: `Added "${trimmed}" after ${insertAfterStep.name}.`,
      });
      handleCloseInsertModal();
      await loadDetail();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, "Failed to add sub-step.");
      setInsertError(msg);
      addToast({
        type: "error",
        title: "Add failed",
        description: msg,
      });
    } finally {
      setIsInserting(false);
    }
  };

  const handleOpenEditModal = (stepIdStr: string) => {
    if (!project || !canManage) return;
    const step = project.steps.find((s) => String(s.id) === stepIdStr);
    if (!step || !step.is_custom || step.status !== "NOT_STARTED") return;
    setStepToEdit(step);
    setEditStepName(step.name);
    setEditError(null);
  };

  const handleCloseEditModal = () => {
    if (isEditing) return;
    setStepToEdit(null);
    setEditStepName("");
    setEditError(null);
  };

  const handleConfirmEdit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!project || !stepToEdit) return;
    const trimmed = editStepName.trim();
    if (!trimmed) {
      setEditError("Step name cannot be empty.");
      return;
    }
    setIsEditing(true);
    setEditError(null);
    try {
      await updateSubStep(project.id, stepToEdit.id, trimmed);
      addToast({
        type: "success",
        title: "Sub-step updated",
        description: `Updated name to "${trimmed}".`,
      });
      handleCloseEditModal();
      await loadDetail();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, "Failed to update sub-step.");
      setEditError(msg);
      addToast({
        type: "error",
        title: "Update failed",
        description: msg,
      });
    } finally {
      setIsEditing(false);
    }
  };

  const handleOpenDeleteModal = (stepIdStr: string) => {
    if (!project || !canManage) return;
    const step = project.steps.find((s) => String(s.id) === stepIdStr);
    if (!step || !step.is_custom || step.status !== "NOT_STARTED") return;
    setStepToDelete(step);
  };

  const handleCloseDeleteModal = () => {
    if (isDeleting) return;
    setStepToDelete(null);
  };

  const handleConfirmDelete = async () => {
    if (!project || !stepToDelete) return;
    setIsDeleting(true);
    try {
      await deleteSubStep(project.id, stepToDelete.id);
      addToast({
        type: "success",
        title: "Sub-step deleted",
        description: `Sub-step "${stepToDelete.name}" deleted.`,
      });
      handleCloseDeleteModal();
      await loadDetail();
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Delete failed",
        description: getErrorMessage(err, "Failed to delete sub-step."),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const stepperItems: StepperItem[] = useMemo(() => {
    if (!project) return [];
    let steps = project.steps;
    if (stepFilter === "PENDING") {
      steps = steps.filter((s) => s.status !== "COMPLETED" && s.status !== "SKIPPED");
    } else if (stepFilter === "COMPLETED") {
      steps = steps.filter((s) => s.status === "COMPLETED" || s.status === "SKIPPED");
    }
    return steps.map((s) => ({
      id: String(s.id),
      title: s.name,
      stepType: s.key,
      status: s.status as StepStatus,
      isCustom: s.is_custom,
      position: s.position,
      description: s.confirmed_at
        ? `Confirmed by ${s.confirmed_by_label || "Admin"} on ${new Date(s.confirmed_at).toLocaleDateString()}`
        : undefined,
      skipReason: s.skip_reason,
    }));
  }, [project, stepFilter]);

  const filteredMembers = useMemo(() => {
    if (!project?.members) return [];
    const term = memberSearch.trim().toLowerCase();
    if (!term) return project.members;
    return project.members.filter((m: ProjectMemberDetail) => {
      const name = m.full_name.toLowerCase();
      const code = m.employee_code.toLowerCase();
      const dept = (m.department || "").toLowerCase();
      return name.includes(term) || code.includes(term) || dept.includes(term);
    });
  }, [project?.members, memberSearch]);

  const getStatusVariant = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return "success";
      case "IN_PROGRESS":
        return "brand";
      case "INITIATED":
        return "info";
      default:
        return "default";
    }
  };

  if (isLoading) {
    return (
      <div className={styles.pageContainer} data-testid="project-detail-loading">
        <ProjectDetailSkeleton />
      </div>
    );
  }

  if (error || !project) {
    if (errorStatus === 404 || (!error && !project)) {
      return (
        <div className={styles.pageContainer} data-testid="project-detail-not-found">
          <div className={styles.topBar}>
            <button
              type="button"
              className={styles.backBtn}
              onClick={() => navigate("/projects")}
              data-testid="back-to-projects-btn"
            >
              <IconChevronLeft size={16} />
              <span>Back to Projects</span>
            </button>
          </div>
          <EmptyState
            icon={<IconSearch size={32} />}
            title="Project Not Found"
            description="The project you requested does not exist or may have been removed."
            action={
              <Button variant="primary" onClick={() => navigate("/projects")}>
                Back to Projects
              </Button>
            }
          />
        </div>
      );
    }

    if (errorStatus === 403) {
      return (
        <div className={styles.pageContainer} data-testid="project-detail-forbidden">
          <div className={styles.topBar}>
            <button
              type="button"
              className={styles.backBtn}
              onClick={() => navigate("/projects")}
              data-testid="back-to-projects-btn"
            >
              <IconChevronLeft size={16} />
              <span>Back to Projects</span>
            </button>
          </div>
          <EmptyState
            icon={<IconLock size={32} />}
            title="Access Restricted"
            description="You do not have permission to view this project."
            action={
              <Button variant="primary" onClick={() => navigate("/projects")}>
                Back to Projects
              </Button>
            }
          />
        </div>
      );
    }

    return (
      <div className={styles.pageContainer} data-testid="project-detail-error">
        <div className={styles.topBar}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={() => navigate("/projects")}
            data-testid="back-to-projects-btn"
          >
            <IconChevronLeft size={16} />
            <span>Back to Projects</span>
          </button>
        </div>
        <div role="alert" className={styles.errorAlert}>
          <span>{error || "Failed to load project details."}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={loadDetail}
            data-testid="project-detail-retry-btn"
            style={{ marginLeft: "var(--space-3)" }}
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const formattedCreatedDate = new Date(project.created_at).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const creatorLabel = project.creator?.full_name || project.creator?.employee_code || "System";

  const diaryEngineerOptions = canManage
    ? project.members.map((m) => ({
        id: m.id,
        full_name: m.full_name,
        employee_code: m.employee_code,
      }))
    : undefined;

  const defaultDiaryEngineer =
    !canManage && user
      ? {
          id: typeof user.id === "number" ? user.id : Number(user.id) || undefined,
          full_name: user.full_name,
          employee_code: user.employee_code,
        }
      : diaryEngineerOptions?.[0] ?? null;

  return (
    <div className={styles.pageContainer} data-testid="project-detail-page">
      <div className={styles.topBar}>
        <button
          type="button"
          className={styles.backBtn}
          onClick={() => navigate("/projects")}
          data-testid="back-to-projects-btn"
        >
          <IconChevronLeft size={16} />
          <span>Back to Projects</span>
        </button>
      </div>

      <div className={styles.headerCard}>
        <div className={styles.titleArea}>
          <div className={styles.titleGroup}>
            <div className={styles.nameRow}>
              <h1 className={styles.projectName}>{project.name}</h1>
              <span className={styles.projectCode} data-testid="project-detail-code">
                {project.code}
              </span>
            </div>
            {project.client_name && (
              <span className={styles.clientName} data-testid="project-client-name">
                {project.client_name}
              </span>
            )}
          </div>

          <div className={styles.headerActions}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsDiaryModalOpen(true)}
              disabled={canManage && project.members.length === 0}
              title={
                canManage && project.members.length === 0
                  ? "Assign at least one engineer to export a site diary"
                  : "Export Site Diary (Excel / PDF)"
              }
              data-testid="project-export-site-diary-btn"
            >
              Export Site Diary
            </Button>
            <Badge
              variant={project.is_active ? getStatusVariant(project.status) : "default"}
              data-testid="project-detail-status-badge"
            >
              {project.is_active ? project.status.replace("_", " ") : "INACTIVE"}
            </Badge>
          </div>
        </div>

        {project.description && (
          <p className={styles.description}>{project.description}</p>
        )}

        <div className={styles.statsGrid}>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Created On</span>
            <span className={styles.statValue} data-testid="project-created-date">
              {formattedCreatedDate}
            </span>
          </div>

          <div className={styles.statItem}>
            <span className={styles.statLabel}>Created By</span>
            <span className={styles.statValue} data-testid="project-creator">
              {creatorLabel}
            </span>
          </div>

          <div className={styles.statItem}>
            <span className={styles.statLabel}>Project Status</span>
            <span className={styles.statValue} data-testid="project-active-status">
              {project.is_active ? "Active" : "Archived"}
            </span>
          </div>

          <div className={styles.progressItem}>
            <div className={styles.progressHeader}>
              <span className={styles.statLabel}>Lifecycle Completion</span>
              <span className={styles.statValue} data-testid="project-progress-percentage">
                {project.completion_percentage}% ({project.completed_steps} / {project.total_steps} steps)
              </span>
            </div>
            <ProgressBar value={project.completion_percentage} />
          </div>
        </div>
      </div>

      <div className={styles.sectionContainer}>
        <div className={styles.sectionHeaderRow}>
          <h2 className={styles.sectionTitle}>Lifecycle Step Timeline</h2>
          <div className={styles.stepFilterGroup} data-testid="step-filter-group">
            <button
              type="button"
              className={[styles.filterPill, stepFilter === "ALL" && styles.filterPillActive].filter(Boolean).join(" ")}
              onClick={() => setStepFilter("ALL")}
              data-testid="step-filter-all"
            >
              All Steps
            </button>
            <button
              type="button"
              className={[styles.filterPill, stepFilter === "PENDING" && styles.filterPillActive].filter(Boolean).join(" ")}
              onClick={() => setStepFilter("PENDING")}
              data-testid="step-filter-pending"
            >
              Pending
            </button>
            <button
              type="button"
              className={[styles.filterPill, stepFilter === "COMPLETED" && styles.filterPillActive].filter(Boolean).join(" ")}
              onClick={() => setStepFilter("COMPLETED")}
              data-testid="step-filter-completed"
            >
              Completed
            </button>
          </div>
        </div>
        <div className={styles.timelineWrapper} data-testid="project-stepper-timeline">
          {stepperItems.length === 0 ? (
            <EmptyState
              variant="filtered"
              icon={<IconSearch size={24} />}
              title="No steps in this view"
              description="No lifecycle steps match the selected stage filter."
              testId="project-steps-empty"
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setStepFilter("ALL")}
                  data-testid="project-steps-show-all-btn"
                >
                  Show All Steps
                </Button>
              }
            />
          ) : (
            <Stepper
              items={stepperItems}
              onAdvanceStep={canManage ? handleAdvanceStep : undefined}
              onSkipStep={canManage ? handleOpenSkipModal : undefined}
              onInsertAfter={canManage ? handleOpenInsertModal : undefined}
              onEditCustom={canManage ? handleOpenEditModal : undefined}
              onDeleteCustom={canManage ? handleOpenDeleteModal : undefined}
              canAdvanceStep={canAdvanceStep}
              canSkipStep={canSkipStep}
              canInsertAfter={canInsertAfter}
              canEditCustom={canEditCustom}
              canDeleteCustom={canDeleteCustom}
            />
          )}
        </div>
      </div>

      <div className={styles.sectionContainer} data-testid="project-team-section">
        <div className={styles.sectionHeaderRow}>
          <h2 className={styles.sectionTitle}>Assigned Team Members</h2>
          <input
            type="search"
            placeholder="Search team members..."
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            className={styles.memberSearchInput}
            data-testid="member-search-input"
          />
        </div>
        {filteredMembers.length === 0 ? (
          <EmptyState
            variant={memberSearch.trim() ? "filtered" : "welcome"}
            icon={memberSearch.trim() ? <IconSearch size={24} /> : <IconUsers size={24} />}
            title={memberSearch.trim() ? "No matching team members" : "No team members assigned"}
            description={
              memberSearch.trim()
                ? "No assigned team members match your search query."
                : "Assign staff members from the Project Assignments matrix to track hours on this project."
            }
            testId="project-members-empty"
            action={
              memberSearch.trim() ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setMemberSearch("")}
                  data-testid="project-members-clear-search-btn"
                >
                  Clear Search
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className={styles.membersGrid}>
            {filteredMembers.map((member: ProjectMemberDetail) => (
              <div key={member.id} className={styles.memberCard} data-testid={`member-card-${member.id}`}>
                <div className={styles.memberDetails}>
                  <span className={styles.memberName}>{member.full_name}</span>
                  <span className={styles.memberMeta}>
                    {member.employee_code} • {member.department || "General"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal
        isOpen={!!stepToComplete}
        onClose={() => !isUpdatingStatus && setStepToComplete(null)}
        title="Confirm Step Completion"
        size="sm"
      >
        <div data-testid="complete-step-modal">
          <p className={styles.modalText}>
            Are you sure you want to mark step &ldquo;{stepToComplete?.name}&rdquo; as COMPLETED? Once completed, this step is locked and cannot be reopened.
          </p>
          <div className={styles.modalFooter}>
            <Button
              variant="secondary"
              onClick={() => setStepToComplete(null)}
              data-testid="cancel-complete-step-btn"
              disabled={isUpdatingStatus}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (stepToComplete) {
                  executeStatusChange(stepToComplete.id, "COMPLETED", true);
                }
              }}
              data-testid="confirm-complete-step-btn"
              loading={isUpdatingStatus}
              disabled={isUpdatingStatus}
            >
              Confirm Completion
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!stepToSkip}
        onClose={handleCloseSkipModal}
        title="Confirm Skip Step"
        size="md"
      >
        <form onSubmit={handleConfirmSkip} data-testid="skip-step-modal">
          <p className={styles.modalText}>
            Are you sure you want to skip step &ldquo;{stepToSkip?.name}&rdquo;? Skipping is permanent and records an audit log entry.
          </p>
          <FormField
            id="skip-reason-input"
            label="Reason for Skipping"
            error={skipError || undefined}
          >
            <Input
              id="skip-reason-input"
              value={skipReason}
              onChange={(e) => setSkipReason(e.target.value)}
              placeholder="e.g. Scope excluded per contract amendment"
              data-testid="skip-reason-input"
              disabled={isSkipping}
            />
          </FormField>
          <div className={styles.modalFooter}>
            <Button
              type="button"
              variant="secondary"
              onClick={handleCloseSkipModal}
              data-testid="cancel-skip-step-btn"
              disabled={isSkipping}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              data-testid="confirm-skip-step-btn"
              loading={isSkipping}
              disabled={!skipReason.trim() || isSkipping}
            >
              Confirm Skip
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!insertAfterStep}
        onClose={handleCloseInsertModal}
        title="Add Sub-Step"
        size="md"
      >
        <form onSubmit={handleConfirmInsert} data-testid="add-substep-modal">
          <p className={styles.modalText}>
            Inserting a custom sub-step after <strong>{insertAfterStep?.name}</strong>.
          </p>
          <FormField
            id="substep-name-input"
            label="Sub-step Name"
            required
            error={insertError || undefined}
          >
            <Input
              id="substep-name-input"
              value={subStepName}
              onChange={(e) => {
                setSubStepName(e.target.value);
                if (insertError) setInsertError(null);
              }}
              placeholder="e.g. Factory Acceptance Test"
              data-testid="substep-name-input"
              autoFocus
              disabled={isInserting}
            />
          </FormField>
          <div className={styles.modalFooter} style={{ marginTop: "var(--space-5)" }}>
            <Button
              type="button"
              variant="secondary"
              onClick={handleCloseInsertModal}
              data-testid="cancel-add-substep-btn"
              disabled={isInserting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              data-testid="confirm-add-substep-btn"
              loading={isInserting}
              disabled={!subStepName.trim() || isInserting}
            >
              Add Sub-Step
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!stepToEdit}
        onClose={handleCloseEditModal}
        title="Edit Sub-Step"
        size="md"
      >
        <form onSubmit={handleConfirmEdit} data-testid="edit-substep-modal">
          <p className={styles.modalText}>
            Editing custom sub-step <strong>{stepToEdit?.name}</strong>.
          </p>
          <FormField
            id="edit-substep-name-input"
            label="Sub-step Name"
            required
            error={editError || undefined}
          >
            <Input
              id="edit-substep-name-input"
              value={editStepName}
              onChange={(e) => {
                setEditStepName(e.target.value);
                if (editError) setEditError(null);
              }}
              placeholder="e.g. Factory Acceptance Test"
              data-testid="edit-substep-name-input"
              autoFocus
              disabled={isEditing}
            />
          </FormField>
          <div className={styles.modalFooter} style={{ marginTop: "var(--space-5)" }}>
            <Button
              type="button"
              variant="secondary"
              onClick={handleCloseEditModal}
              data-testid="cancel-edit-substep-btn"
              disabled={isEditing}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              data-testid="confirm-edit-substep-btn"
              loading={isEditing}
              disabled={!editStepName.trim() || isEditing}
            >
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!stepToDelete}
        onClose={handleCloseDeleteModal}
        title="Delete Sub-Step"
        size="sm"
      >
        <div data-testid="delete-substep-modal">
          <p className={styles.modalText}>
            Are you sure you want to delete custom sub-step &ldquo;{stepToDelete?.name}&rdquo;? This action cannot be undone.
          </p>
          <div className={styles.modalFooter}>
            <Button
              type="button"
              variant="secondary"
              onClick={handleCloseDeleteModal}
              data-testid="cancel-delete-substep-btn"
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleConfirmDelete}
              data-testid="confirm-delete-substep-btn"
              loading={isDeleting}
            >
              Delete Sub-Step
            </Button>
          </div>
        </div>
      </Modal>
      <SiteDiaryExportModal
        isOpen={isDiaryModalOpen}
        onClose={() => setIsDiaryModalOpen(false)}
        projects={[project]}
        initialProjectId={project.id}
        lockProject={true}
        engineerOptions={diaryEngineerOptions}
        defaultEngineer={defaultDiaryEngineer}
        defaultFormat="excel"
      />
    </div>
  );
}
