import { useState, useRef, useMemo } from "react";
import { Button, Popover } from "@systrol/ui";
import type { AssignedProject } from "../../types";
import styles from "./ProjectDropdownCell.module.css";

export interface ProjectDropdownCellProps {
  project?: { id: number; code: string; name: string } | null;
  availableProjects: AssignedProject[];
  existingProjectIds: number[];
  onSelectProject: (projectId: number) => void;
  onDeleteRow?: () => void;
  canEdit: boolean;
  isEmptyRow?: boolean;
  onExportSiteDiary?: (format: "pdf" | "excel") => void;
  onMenuToggle?: (isOpen: boolean) => void;
}

export function ProjectDropdownCell({
  project,
  availableProjects,
  existingProjectIds,
  onSelectProject,
  onDeleteRow,
  canEdit,
  isEmptyRow = false,
  onExportSiteDiary,
}: ProjectDropdownCellProps) {
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectableProjects = useMemo(() => {
    return availableProjects.filter((p) => {
      if (existingProjectIds.includes(p.id) && p.id !== project?.id) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
    });
  }, [availableProjects, existingProjectIds, project?.id, search]);

  if (project) {
    return (
      <div className={styles.assignedContainer}>
        <div className={styles.projectInfo}>
          <span className={styles.projectCode} title={project.code}>
            {project.code}
          </span>
          <span className={styles.projectName} title={project.name}>
            {project.name}
          </span>
        </div>
        <div className={styles.rowActionsGroup}>
          {onExportSiteDiary && (
            <Popover
              placement="bottom-end"
              className={styles.diaryPopoverShell}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={styles.diaryExportBtn}
                  title="Site Diary Options"
                  aria-label={`Export site diary for ${project.code}`}
                  data-testid={`export-site-diary-btn-${project.id}`}
                >
                  Diary ▾
                </Button>
              }
              content={({ close }) => (
                <div className={styles.diaryDropdownMenu} role="menu">
                  <button
                    type="button"
                    className={styles.diaryMenuItem}
                    role="menuitem"
                    onClick={() => {
                      close();
                      onExportSiteDiary("pdf");
                    }}
                    data-testid={`export-pdf-${project.id}`}
                  >
                    Download PDF
                  </button>
                  <button
                    type="button"
                    className={styles.diaryMenuItem}
                    role="menuitem"
                    onClick={() => {
                      close();
                      onExportSiteDiary("excel");
                    }}
                    data-testid={`export-excel-${project.id}`}
                  >
                    Export Excel
                  </button>
                </div>
              )}
            />
          )}
          {canEdit && onDeleteRow && isEmptyRow && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={styles.deleteBtn}
              onClick={onDeleteRow}
              title="Remove row"
              aria-label={`Remove row for ${project.code}`}
            >
              ✕
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.placeholderContainer}>
      {canEdit ? (
        <Popover
          placement="bottom-start"
          className={styles.projectPopoverShell}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={styles.selectBtn}
              onClick={() => {
                setSearch("");
                setTimeout(() => searchInputRef.current?.focus(), 30);
              }}
              data-testid="select-project-cell-btn"
            >
              + Select Project
            </Button>
          }
          content={({ close }) => (
            <div className={styles.dropdownPopover} role="dialog" aria-label="Select Project">
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search project..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={styles.searchInput}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    close();
                  }
                }}
              />
              <ul className={styles.projectList} role="listbox">
                {selectableProjects.length > 0 ? (
                  selectableProjects.map((p) => (
                    <li
                      key={p.id}
                      role="option"
                      aria-selected={false}
                      className={styles.projectItem}
                      onClick={() => {
                        onSelectProject(p.id);
                        setSearch("");
                        close();
                      }}
                    >
                      <span className={styles.itemCode}>{p.code}</span>
                      <span className={styles.itemName}>{p.name}</span>
                    </li>
                  ))
                ) : (
                  <li className={styles.noProjects}>No matching projects</li>
                )}
              </ul>
            </div>
          )}
        />
      ) : (
        <span className={styles.emptyPlaceholderText}>—</span>
      )}
    </div>
  );
}
