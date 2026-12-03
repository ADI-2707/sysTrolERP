import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@systrol/ui";
import { ProjectsPage } from "./ProjectsPage";
import * as authModule from "../../auth";
import * as projectsApi from "../../api/projects";
import type { ProjectListItem } from "../../projects/types";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../auth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../../api/projects", () => ({
  fetchProjects: vi.fn(),
  createProject: vi.fn(),
  fetchAssignmentMatrix: vi.fn(),
  addProjectMember: vi.fn(),
  removeProjectMember: vi.fn(),
}));

describe("ProjectsPage", () => {
  const mockProjects: ProjectListItem[] = [
    {
      id: 1,
      code: "PRJ-01",
      name: "Turbine Installation",
      slug: "turbine-installation",
      client_name: "Apex Energy",
      description: "Commissioning of 500kW turbine",
      is_active: true,
      status: "IN_PROGRESS",
      total_steps: 14,
      completed_steps: 3,
      completion_percentage: 21,
      current_step: {
        id: 4,
        key: "ENGINEERING",
        name: "Engineering",
        status: "IN_PROGRESS",
        position: 4,
      },
      member_count: 3,
      members: [
        { id: 10, employee_code: "SYS-010", full_name: "Jane Engineer" },
      ],
      created_by_label: "Admin",
      created_at: "2026-11-10T10:00:00Z",
    },
    {
      id: 2,
      code: "PRJ-02",
      name: "Solar Array Setup",
      slug: "solar-array-setup",
      client_name: "Helios Power",
      description: "Solar panel field construction",
      is_active: true,
      status: "COMPLETED",
      total_steps: 14,
      completed_steps: 14,
      completion_percentage: 100,
      current_step: {
        id: 14,
        key: "AMC",
        name: "AMC",
        status: "COMPLETED",
        position: 14,
      },
      member_count: 2,
      members: [],
      created_by_label: "Admin",
      created_at: "2026-10-01T10:00:00Z",
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders employee view with ongoing projects and without admin tabs", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "emp-1",
        full_name: "John Employee",
        email: "john@systrol.com",
        role: "EMPLOYEE",
        employee_code: "SYS-001",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: false,
      isAdmin: false,
      isEmployee: true,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: mockProjects,
    });

    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue({
      employees: [],
      projects: [],
      assignments: [],
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Turbine Installation")).toBeInTheDocument();
      expect(screen.getByText("PRJ-01")).toBeInTheDocument();
      expect(screen.queryByTestId("admin-projects-tabs")).not.toBeInTheDocument();
      expect(screen.queryByText("Solar Array Setup")).not.toBeInTheDocument();
    });
  });

  it("renders admin view with Projects and Assignments tabs and switches tabs", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "adm-1",
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "SYS-ADM",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: false,
      isAdmin: true,
      isEmployee: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: mockProjects,
    });

    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue({
      employees: [],
      projects: [],
      assignments: [],
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("admin-projects-tabs")).toBeInTheDocument();
      expect(screen.getByText("Turbine Installation")).toBeInTheDocument();
      expect(screen.getByText("Solar Array Setup")).toBeInTheDocument();
      expect(screen.getByTestId("create-project-btn")).toBeInTheDocument();
    });

    const assignmentsTab = screen.getByRole("tab", { name: "Assignments" });
    fireEvent.click(assignmentsTab);

    expect(screen.getByTestId("assignments-matrix-panel")).toBeInTheDocument();
  });

  it("filters projects by search and status", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "adm-1",
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "SYS-ADM",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: false,
      isAdmin: true,
      isEmployee: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [mockProjects[0]],
    });

    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue({
      employees: [],
      projects: [],
      assignments: [],
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("project-search-input")).toBeInTheDocument();
    });

    const searchInput = screen.getByTestId("project-search-input");
    fireEvent.change(searchInput, { target: { value: "Turbine" } });

    const statusFilter = screen.getByTestId("project-status-filter");
    fireEvent.change(statusFilter, { target: { value: "IN_PROGRESS" } });

    await waitFor(() => {
      expect(projectsApi.fetchProjects).toHaveBeenCalledWith(
        expect.objectContaining({
          search: "Turbine",
          status: "IN_PROGRESS",
        }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    const activeFilter = screen.getByTestId("project-active-filter");
    fireEvent.change(activeFilter, { target: { value: "inactive" } });

    await waitFor(() => {
      expect(projectsApi.fetchProjects).toHaveBeenCalledWith(
        expect.objectContaining({
          is_active: false,
        }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    const sortFilter = screen.getByTestId("project-sort-filter");
    fireEvent.change(sortFilter, { target: { value: "name" } });

    await waitFor(() => {
      expect(projectsApi.fetchProjects).toHaveBeenCalledWith(
        expect.objectContaining({
          ordering: "name",
        }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
  });

  it("navigates to project detail when a card is clicked", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "adm-1",
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "SYS-ADM",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: false,
      isAdmin: true,
      isEmployee: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [mockProjects[0]],
    });

    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue({
      employees: [],
      projects: [],
      assignments: [],
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("project-card-1")).toBeInTheDocument();
    });

    const card = screen.getByTestId("project-card-1");
    fireEvent.click(card);

    expect(mockNavigate).toHaveBeenCalledWith("/projects/1");
  });

  it("renders empty state when no projects are returned", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "adm-1",
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "SYS-ADM",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: false,
      isAdmin: true,
      isEmployee: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });

    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue({
      employees: [],
      projects: [],
      assignments: [],
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("projects-empty-state")).toBeInTheDocument();
      expect(screen.getByText("No projects created yet")).toBeInTheDocument();
      expect(screen.getByTestId("projects-empty-create-btn")).toBeInTheDocument();
    });
  });

  it("renders filtered empty state with Clear Filters when search/filters are active", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "adm-1",
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "SYS-ADM",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: false,
      isAdmin: true,
      isEmployee: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("project-status-filter")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId("project-status-filter"), {
      target: { value: "IN_PROGRESS" },
    });

    await waitFor(() => {
      expect(screen.getByText("No matching projects")).toBeInTheDocument();
      expect(screen.getByTestId("projects-clear-filters-btn")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("projects-clear-filters-btn"));
    expect((screen.getByTestId("project-status-filter") as HTMLSelectElement).value).toBe("");
  });

  it("opens create project modal and creates a project", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "adm-1",
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "SYS-ADM",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: false,
      isAdmin: true,
      isEmployee: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });

    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [mockProjects[0]],
    });
    vi.mocked(projectsApi.createProject).mockResolvedValue(mockProjects[0]);

    vi.mocked(projectsApi.fetchAssignmentMatrix).mockResolvedValue({
      employees: [],
      projects: [],
      assignments: [],
    });

    render(
      <ToastProvider>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("create-project-btn")).toBeInTheDocument();
    });

    const createBtn = screen.getByTestId("create-project-btn");
    fireEvent.click(createBtn);

    expect(screen.getByRole("heading", { name: "Create Project" })).toBeInTheDocument();

    const codeInput = screen.getByTestId("create-project-code-input");
    fireEvent.change(codeInput, { target: { value: "PRJ001" } });

    const nameInput = screen.getByTestId("create-project-name-input");
    fireEvent.change(nameInput, { target: { value: "New Industrial Plant" } });

    const clientInput = screen.getByTestId("create-project-client-input");
    fireEvent.change(clientInput, { target: { value: "MegaCorp" } });

    const submitBtn = screen.getByTestId("submit-create-project-btn");
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(projectsApi.createProject).toHaveBeenCalledWith({
        code: "PRJ001",
        name: "New Industrial Plant",
        client_name: "MegaCorp",
        description: "",
        member_ids: [],
      });
    });
  });

  it("debounces rapid search input before querying projects API", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 1,
        employee_code: "SYS-001",
        full_name: "Admin User",
        role: "ADMIN",
        email: "admin@example.com",
        must_change_password: false,
      },
      isAdmin: true,
      isSuperAdmin: false,
      isEmployee: false,
      isAuthenticated: true,
      isLoading: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });
    vi.mocked(projectsApi.fetchProjects).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [mockProjects[0]],
    });

    vi.useFakeTimers();
    try {
      render(
        <ToastProvider>
          <MemoryRouter>
            <ProjectsPage />
          </MemoryRouter>
        </ToastProvider>
      );

      await act(async () => {
        await Promise.resolve();
      });

      expect(projectsApi.fetchProjects).toHaveBeenCalledTimes(1);

      const searchInput = screen.getByTestId("project-search-input");
      fireEvent.change(searchInput, { target: { value: "T" } });
      fireEvent.change(searchInput, { target: { value: "Tu" } });
      fireEvent.change(searchInput, { target: { value: "Turbine" } });

      expect(projectsApi.fetchProjects).toHaveBeenCalledTimes(1);

      await act(async () => {
        vi.advanceTimersByTime(300);
        await Promise.resolve();
      });

      expect(projectsApi.fetchProjects).toHaveBeenCalledTimes(2);
      expect(projectsApi.fetchProjects).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "Turbine", page: 1 }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
