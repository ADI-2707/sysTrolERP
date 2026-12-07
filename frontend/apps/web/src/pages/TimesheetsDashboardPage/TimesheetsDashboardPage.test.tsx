import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TimesheetsDashboardPage } from "./TimesheetsDashboardPage";
import { ApiClientError } from "../../api";
import * as authModule from "../../auth";
import * as timesheetsApi from "../../api/timesheets";
import type {
  TimesheetData,
  DashboardSummaryData,
  TeamTimesheetItem,
} from "../../timesheets/types";

vi.mock("../../auth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../../api/timesheets", () => ({
  fetchOwnTimesheet: vi.fn(),
  fetchTimesheetSummary: vi.fn(),
  fetchTeamTimesheets: vi.fn(),
  fetchAdminTimesheetDetail: vi.fn(),
  approveTimesheet: vi.fn(),
  returnTimesheet: vi.fn(),
  createTimesheetRow: vi.fn(),
  deleteTimesheetRow: vi.fn(),
  submitOwnTimesheet: vi.fn(),
  upsertCell: vi.fn(),
}));

describe("TimesheetsDashboardPage", () => {
  const mockEmployeeTimesheet: TimesheetData = {
    id: 1,
    week_start_date: "2026-11-23",
    week_end_date: "2026-11-29",
    status: "OPEN",
    can_edit: true,
    can_submit: true,
    return_reason: null,
    submitted_at: null,
    approved_at: null,
    approved_by_label: null,
    returned_at: null,
    returned_by_label: null,
    policy: {
      daily_regular_hours: "8.00",
      hour_step: "0.25",
      break_duration_hours: "1.00",
      overtime_threshold_daily: "8.00",
    },
    days: ["2026-11-23"],
    day_totals: { "2026-11-23": "8.00" },
    day_regular: { "2026-11-23": "8.00" },
    day_overtime: { "2026-11-23": "0.00" },
    total_week_hours: "8.00",
    total_regular_hours: "8.00",
    total_overtime_hours: "0.00",
    rows: [
      {
        id: 10,
        project: { id: 101, code: "PRJ-01", name: "Plant", is_active: true },
        description: "",
        row_total: "8.00",
        entries: [
          {
            entry_id: 1,
            date: "2026-11-23",
            hours: "8.00",
            note: "",
            is_editable: true,
          },
        ],
      },
    ],
    assigned_projects: [
      { id: 101, code: "PRJ-01", name: "Plant", is_active: true },
    ],
  };

  const mockSummary: DashboardSummaryData = {
    week_start_date: "2026-11-23",
    week_end_date: "2026-11-29",
    active_employees_count: 5,
    pending_approval_count: 2,
    week_submitted_count: 3,
    week_approved_count: 2,
    week_open_count: 0,
    week_returned_count: 0,
    total_hours: "160.00",
    total_regular_hours: "160.00",
    total_overtime_hours: "0.00",
  };

  const mockTeamTimesheets: TeamTimesheetItem[] = [
    {
      id: 101,
      employee: {
        id: 2,
        code: "SYS-002",
        name: "Alice Engineer",
        designation: "Lead",
        department: "Engineering",
      },
      week_start_date: "2026-11-23",
      week_end_date: "2026-11-29",
      status: "SUBMITTED",
      total_hours: "40.00",
      submitted_at: "2026-11-27T18:00:00Z",
      approved_at: null,
      approved_by_label: null,
      returned_at: null,
      returned_by_label: null,
      return_reason: null,
      can_approve: true,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders employee dashboard without admin tabs", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "emp-1",
        full_name: "John Doe",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Timesheet Dashboard")).toBeInTheDocument();
      expect(screen.getByTestId("employee-summary-cards")).toBeInTheDocument();
      expect(screen.queryByTestId("admin-timesheet-tabs")).not.toBeInTheDocument();
    });
  });

  it("renders admin dashboard with tabs and allows approving team timesheet", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "admin-1",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockResolvedValue(mockSummary);
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });
    vi.mocked(timesheetsApi.fetchAdminTimesheetDetail).mockResolvedValue({
      id: 101,
      employee: {
        id: 2,
        code: "SYS-002",
        name: "Alice Engineer",
        designation: "Lead",
        department: "Engineering",
      },
      week_start_date: "2026-11-23",
      week_end_date: "2026-11-29",
      status: "SUBMITTED",
      can_approve: true,
      can_return: true,
      return_reason: null,
      submitted_at: "2026-11-27T18:00:00Z",
      approved_at: null,
      approved_by_label: null,
      returned_at: null,
      returned_by_label: null,
      days: ["2026-11-23"],
      day_totals: { "2026-11-23": "40.00" },
      day_regular: { "2026-11-23": "40.00" },
      day_overtime: { "2026-11-23": "0.00" },
      total_week_hours: "40.00",
      total_regular_hours: "40.00",
      total_overtime_hours: "0.00",
      rows: [],
    });
    vi.mocked(timesheetsApi.approveTimesheet).mockResolvedValue({});

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("admin-timesheet-tabs")).toBeInTheDocument();
      expect(screen.getByTestId("pending-badge")).toHaveTextContent("2");
    });

    const teamTab = screen.getByRole("tab", { name: /Team Timesheets/i });
    fireEvent.click(teamTab);

    expect(screen.getByTestId("admin-summary-cards")).toBeInTheDocument();
    expect(screen.getByText("Alice Engineer")).toBeInTheDocument();

    const reviewBtn = screen.getByTestId("review-btn-101");
    fireEvent.click(reviewBtn);

    await waitFor(() => {
      expect(screen.getByTestId("drawer-approve-btn")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("drawer-approve-btn"));

    await waitFor(() => {
      expect(timesheetsApi.approveTimesheet).toHaveBeenCalledWith(101);
    });
  });

  it("renders super admin directly in team review view", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: "super",
        full_name: "Super Admin",
        email: "super@systrol.com",
        role: "SUPER",
        employee_code: "",
        must_change_password: false,
      },
      isLoading: false,
      isAuthenticated: true,
      isSuperAdmin: true,
      isAdmin: false,
      isEmployee: false,
      mustChangePassword: false,
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    });
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockResolvedValue(mockSummary);
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("admin-summary-cards")).toBeInTheDocument();
      expect(screen.getByText("Alice Engineer")).toBeInTheDocument();
      expect(timesheetsApi.fetchOwnTimesheet).not.toHaveBeenCalled();
    });
  });

  it("displays error banner with retry when initial timesheet load fails", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 2,
        full_name: "Bob Employee",
        email: "bob@systrol.com",
        role: "EMPLOYEE",
        employee_code: "0002",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet)
      .mockRejectedValueOnce(new Error("Server unavailable"))
      .mockResolvedValueOnce(mockEmployeeTimesheet);

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("timesheets-error-banner")).toHaveTextContent("Server unavailable");
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.queryByTestId("timesheets-error-banner")).not.toBeInTheDocument();
      expect(screen.getByText("Plant")).toBeInTheDocument();
    });
  });

  it("surfaces conflict/validation error message when team approval fails", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 1,
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "0001",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockResolvedValue(mockSummary);
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });
    vi.mocked(timesheetsApi.fetchAdminTimesheetDetail).mockResolvedValue({
      id: 101,
      employee: mockTeamTimesheets[0].employee,
      week_start_date: "2026-11-23",
      week_end_date: "2026-11-29",
      status: "SUBMITTED",
      can_approve: true,
      can_return: true,
      return_reason: null,
      submitted_at: "2026-11-27T18:00:00Z",
      approved_at: null,
      approved_by_label: null,
      returned_at: null,
      returned_by_label: null,
      days: ["2026-11-23"],
      day_totals: { "2026-11-23": "40.00" },
      day_regular: { "2026-11-23": "40.00" },
      day_overtime: { "2026-11-23": "0.00" },
      total_week_hours: "40.00",
      total_regular_hours: "40.00",
      total_overtime_hours: "0.00",
      rows: [],
    });
    vi.mocked(timesheetsApi.approveTimesheet).mockRejectedValueOnce(
      new ApiClientError(400, {
        code: "validation_error",
        message: "Validation failed.",
        fields: { status: ["Cannot approve timesheet in status APPROVED."] },
      })
    );

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Team Timesheets/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Team Timesheets/i }));

    await waitFor(() => {
      expect(screen.getByTestId("review-btn-101")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("review-btn-101"));

    await waitFor(() => {
      expect(screen.getByTestId("drawer-approve-btn")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("drawer-approve-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("timesheets-error-banner")).toHaveTextContent(
        "Cannot approve timesheet in status APPROVED."
      );
    });
  });

  it("debounces team review search before fetching team timesheets", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 99,
        employee_code: "ADM-1",
        full_name: "Admin User",
        role: "ADMIN",
        email: "admin@systrol.com",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockResolvedValue(mockSummary);
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });

    vi.useFakeTimers();
    try {
      render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

      await act(async () => {
        await Promise.resolve();
      });

      fireEvent.click(screen.getByRole("tab", { name: /Team Timesheets/i }));

      const initialCalls = vi.mocked(timesheetsApi.fetchTeamTimesheets).mock.calls.length;
      const searchInput = screen.getByTestId("search-employee-input");
      fireEvent.change(searchInput, { target: { value: "A" } });
      fireEvent.change(searchInput, { target: { value: "Al" } });
      fireEvent.change(searchInput, { target: { value: "Alice" } });

      expect(timesheetsApi.fetchTeamTimesheets).toHaveBeenCalledTimes(initialCalls);

      await act(async () => {
        vi.advanceTimersByTime(300);
        await Promise.resolve();
      });

      expect(timesheetsApi.fetchTeamTimesheets).toHaveBeenCalledTimes(initialCalls + 1);
      expect(timesheetsApi.fetchTeamTimesheets).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: "Alice", page: 1 }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders WelcomeBanner and allows dismissing it", async () => {
    localStorage.clear();
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 50,
        employee_code: "EMP-50",
        full_name: "Bob Employee",
        role: "EMPLOYEE",
        email: "bob@systrol.com",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("welcome-banner")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("dismiss-welcome-btn"));
    expect(screen.queryByTestId("welcome-banner")).not.toBeInTheDocument();
  });

  it("renders EmptyState with retry when no timesheet is returned", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 51,
        employee_code: "EMP-51",
        full_name: "Cara Employee",
        role: "EMPLOYEE",
        email: "cara@systrol.com",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet)
      .mockResolvedValueOnce(null as unknown as TimesheetData)
      .mockResolvedValueOnce(mockEmployeeTimesheet);

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("timesheet-not-found-empty")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.getByTestId("timesheet-scroll-container")).toBeInTheDocument();
    });
  });

  it("isolates partial summary failure while still rendering team review grid", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 1,
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "0001",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockRejectedValueOnce(new Error("Summary unavailable"));
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("admin-timesheet-tabs")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Team Timesheets/i }));

    expect(screen.getByTestId("summary-partial-error")).toHaveTextContent("Summary unavailable");
    expect(screen.getByText("Alice Engineer")).toBeInTheDocument();
  });

  it("deep-links to team tab, week, and employee search from query params", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 1,
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "0001",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockResolvedValue(mockSummary);
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });

    render(
      <MemoryRouter initialEntries={["/timesheets?week=2026-11-30&employee=SYS-002"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("team-timesheet-review-grid")).toBeInTheDocument();
      expect(screen.getByTestId("search-employee-input")).toHaveValue("SYS-002");
      expect(timesheetsApi.fetchTeamTimesheets).toHaveBeenCalledWith(
        expect.objectContaining({
          week: "2026-11-30",
          search: "SYS-002",
        }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
  });

  it("defaults team review to all_pending when pending approvals exist and allows toggling off", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 1,
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "0001",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockResolvedValue(mockSummary);
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(timesheetsApi.fetchTeamTimesheets).toHaveBeenCalledWith(
        expect.objectContaining({ all_pending: true }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    fireEvent.click(screen.getByRole("tab", { name: /Team Timesheets/i }));

    const allPendingBtn = screen.getByTestId("toggle-all-pending-btn");
    expect(allPendingBtn).toHaveTextContent("Pending (All Weeks)");

    fireEvent.click(allPendingBtn);

    await waitFor(() => {
      expect(allPendingBtn).toHaveTextContent("All Weeks Pending");
      expect(timesheetsApi.fetchTeamTimesheets).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ all_pending: true }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
  });

  it("keeps team review week-scoped when pending_approval_count is zero", async () => {
    vi.mocked(authModule.useAuth).mockReturnValue({
      user: {
        id: 1,
        full_name: "Admin User",
        email: "admin@systrol.com",
        role: "ADMIN",
        employee_code: "0001",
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
    vi.mocked(timesheetsApi.fetchOwnTimesheet).mockResolvedValue(mockEmployeeTimesheet);
    vi.mocked(timesheetsApi.fetchTimesheetSummary).mockResolvedValue({
      ...mockSummary,
      pending_approval_count: 0,
    });
    vi.mocked(timesheetsApi.fetchTeamTimesheets).mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: mockTeamTimesheets,
    });

    render(
      <MemoryRouter initialEntries={["/timesheets"]}>
        <TimesheetsDashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Team Timesheets/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Team Timesheets/i }));

    expect(screen.getByTestId("toggle-all-pending-btn")).toHaveTextContent("All Weeks Pending");
    expect(timesheetsApi.fetchTeamTimesheets).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ all_pending: true }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });
});
