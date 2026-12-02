import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { AssignmentMatrix } from "./AssignmentMatrix";
import * as projectsApi from "../../../api/projects";
import type { AssignmentMatrixData } from "../../types";

const mockAddToast = vi.fn();
vi.mock("@systrol/ui", async () => {
  const actual = await vi.importActual("@systrol/ui");
  return {
    ...actual,
    useToast: () => ({
      addToast: mockAddToast,
    }),
  };
});

vi.mock("../../../api/projects", () => ({
  fetchAssignmentMatrix: vi.fn(),
  addProjectMember: vi.fn(),
  removeProjectMember: vi.fn(),
}));

describe("AssignmentMatrix", () => {
  const mockMatrixData: AssignmentMatrixData = {
    employees: [
      { id: 10, code: "SYS-010", name: "Alice Engineer" },
      { id: 20, code: "SYS-020", name: "Bob Technician" },
    ],
    projects: [
      { id: 101, code: "PRJ-01", slug: "turbine-installation", name: "Turbine Installation" },
      { id: 102, code: "PRJ-02", slug: "solar-array-setup", name: "Solar Array Setup" },
    ],
    assignments: [
      { employee_id: 10, project_id: 101 },
    ],
    total_employees: 2,
    page: 1,
    page_size: 25,
    total_pages: 1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders loading state initially", () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockReturnValue(new Promise(() => {}));
    render(<AssignmentMatrix />);
    expect(screen.getByTestId("matrix-loading")).toBeInTheDocument();
    expect(screen.getByTestId("table-skeleton")).toBeInTheDocument();
  });

  it("renders matrix with sticky headers, employees and projects", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    expect(screen.getByTestId("matrix-col-101")).toHaveTextContent("Turbine Installation");
    expect(screen.getByTestId("matrix-col-102")).toHaveTextContent("Solar Array Setup");
    expect(screen.getByTestId("matrix-row-10")).toHaveTextContent("Alice Engineer");
    expect(screen.getByTestId("matrix-row-20")).toHaveTextContent("Bob Technician");

    expect(screen.getByTestId("matrix-dot-10-101")).toBeInTheDocument();
    expect(screen.queryByTestId("matrix-dot-10-102")).not.toBeInTheDocument();
    expect(screen.queryByTestId("matrix-dot-20-101")).not.toBeInTheDocument();
    expect(screen.queryByTestId("matrix-dot-20-102")).not.toBeInTheDocument();
  });

  it("toggles unassigned cell to assigned by calling addProjectMember", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    vi.mocked(projectsApi.addProjectMember).mockResolvedValue(undefined);

    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    const unassignedCell = screen.getByTestId("matrix-cell-20-101");
    expect(screen.queryByTestId("matrix-dot-20-101")).not.toBeInTheDocument();

    fireEvent.click(unassignedCell);

    await waitFor(() => {
      expect(projectsApi.addProjectMember).toHaveBeenCalledWith(101, 20);
    });

    expect(screen.getByTestId("matrix-dot-20-101")).toBeInTheDocument();
    expect(mockAddToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "success",
        title: "Assignment added",
      })
    );
  });

  it("toggles assigned cell to unassigned by calling removeProjectMember", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    vi.mocked(projectsApi.removeProjectMember).mockResolvedValue(undefined);

    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    const assignedCell = screen.getByTestId("matrix-cell-10-101");
    expect(screen.getByTestId("matrix-dot-10-101")).toBeInTheDocument();

    fireEvent.click(assignedCell);

    await waitFor(() => {
      expect(projectsApi.removeProjectMember).toHaveBeenCalledWith(101, 10);
    });

    expect(screen.queryByTestId("matrix-dot-10-101")).not.toBeInTheDocument();
    expect(mockAddToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "success",
        title: "Assignment removed",
      })
    );
  });

  it("reverts optimistic update and shows error toast on failure", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    vi.mocked(projectsApi.addProjectMember).mockRejectedValue(new Error("Database error"));

    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    const unassignedCell = screen.getByTestId("matrix-cell-20-102");
    fireEvent.click(unassignedCell);

    await waitFor(() => {
      expect(projectsApi.addProjectMember).toHaveBeenCalledWith(102, 20);
    });

    await waitFor(() => {
      expect(screen.queryByTestId("matrix-dot-20-102")).not.toBeInTheDocument();
    });

    expect(mockAddToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "error",
        title: "Update failed",
      })
    );
  });

  it("filters rows by employee search term", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    const filterInput = screen.getByTestId("matrix-employee-filter");
    fireEvent.change(filterInput, { target: { value: "Alice" } });

    expect(screen.getByTestId("matrix-row-10")).toBeInTheDocument();
    expect(screen.queryByTestId("matrix-row-20")).not.toBeInTheDocument();
  });

  it("filters columns by project search term", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    const filterInput = screen.getByTestId("matrix-project-filter");
    fireEvent.change(filterInput, { target: { value: "Solar" } });

    expect(screen.getByTestId("matrix-col-102")).toBeInTheDocument();
    expect(screen.queryByTestId("matrix-col-101")).not.toBeInTheDocument();
  });

  it("renders error state with retry button and retries on click", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockRejectedValueOnce(new Error("Network failed"));
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValueOnce(mockMatrixData);

    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("matrix-error")).toBeInTheDocument();
      expect(screen.getByText("Network failed")).toBeInTheDocument();
    });

    const retryBtn = screen.getByTestId("matrix-retry-btn");
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });
  });

  it("renders pagination controls when total_employees exceeds page size", async () => {
    const paginatedData: AssignmentMatrixData = {
      ...mockMatrixData,
      total_employees: 50,
      page: 1,
      page_size: 25,
      total_pages: 2,
    };
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(paginatedData);
    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("matrix-pagination-footer")).toBeInTheDocument();
    });
    expect(screen.getByText(/Showing 1–25 of 50 employees/)).toBeInTheDocument();
  });

  it("disables matrix cell buttons when canManage is false", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    render(<AssignmentMatrix canManage={false} />);

    await waitFor(() => {
      expect(screen.getByTestId("matrix-cell-10-101")).toBeInTheDocument();
    });

    const cellBtn = screen.getByTestId("matrix-cell-10-101");
    expect(cellBtn).toBeDisabled();
    expect(cellBtn).toHaveAttribute("title", "Only administrators can modify project assignments");
  });

  it("filters out super administrator from assignable employee rows", async () => {
    const dataWithSuperAdmin: AssignmentMatrixData = {
      ...mockMatrixData,
      employees: [
        ...mockMatrixData.employees,
        { id: 99, code: "9999", name: "Super Administrator" },
      ],
      total_employees: 3,
    };
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(dataWithSuperAdmin);
    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    expect(screen.getByTestId("matrix-row-10")).toHaveTextContent("Alice Engineer");
    expect(screen.getByTestId("matrix-row-20")).toHaveTextContent("Bob Technician");
    expect(screen.queryByTestId("matrix-row-99")).not.toBeInTheDocument();
    expect(screen.queryByText("Super Administrator")).not.toBeInTheDocument();
  });

  it("debounces employee and project search filters before fetching matrix", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);

    vi.useFakeTimers();
    try {
      render(<AssignmentMatrix />);

      await act(async () => {
        await Promise.resolve();
      });

      expect(projectsApi.fetchAssignmentMatrix).toHaveBeenCalledTimes(1);

      fireEvent.change(screen.getByTestId("matrix-employee-filter"), {
        target: { value: "A" },
      });
      fireEvent.change(screen.getByTestId("matrix-employee-filter"), {
        target: { value: "Alice" },
      });

      expect(projectsApi.fetchAssignmentMatrix).toHaveBeenCalledTimes(1);

      await act(async () => {
        vi.advanceTimersByTime(300);
        await Promise.resolve();
      });

      expect(projectsApi.fetchAssignmentMatrix).toHaveBeenCalledTimes(2);
      expect(projectsApi.fetchAssignmentMatrix).toHaveBeenLastCalledWith(
        expect.objectContaining({ employee_search: "Alice", page: 1 }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders project column pagination when total_projects exceeds projectPageSize", async () => {
    const pagedProjectsData: AssignmentMatrixData = {
      ...mockMatrixData,
      total_projects: 30,
      project_page: 1,
      project_page_size: 25,
      project_total_pages: 2,
    };
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(pagedProjectsData);
    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("matrix-project-pagination")).toBeInTheDocument();
    });
    expect(screen.getByTestId("matrix-project-pagination-meta")).toHaveTextContent(
      "Showing projects 1–25 of 30"
    );

    const projectPager = screen.getByTestId("matrix-project-pagination");
    fireEvent.click(projectPager.querySelector('button[aria-label="Next page"]')!);

    await waitFor(() => {
      expect(projectsApi.fetchAssignmentMatrix).toHaveBeenLastCalledWith(
        expect.objectContaining({ project_page: 2, project_page_size: 25 }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
  });

  it("renders inline Clear Filters when client-side matrix filters match nothing", async () => {
    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue(mockMatrixData);
    render(<AssignmentMatrix />);

    await waitFor(() => {
      expect(screen.getByTestId("assignment-matrix")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId("matrix-employee-filter"), {
      target: { value: "NonExistentEmployee" },
    });

    expect(screen.getByTestId("matrix-no-results")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("matrix-inline-clear-filters-btn"));

    expect(screen.getByTestId("matrix-row-10")).toBeInTheDocument();
  });
});
