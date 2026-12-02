import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { WelcomeBanner } from "./WelcomeBanner";

describe("WelcomeBanner", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders role-specific guidance for employees and persists dismissal", () => {
    render(<WelcomeBanner userId={42} userName="Alice Engineer" role="EMPLOYEE" />);

    expect(screen.getByTestId("welcome-banner")).toBeInTheDocument();
    expect(screen.getByText(/Welcome to Your Timesheet Workspace, Alice/i)).toBeInTheDocument();
    expect(screen.getByText(/Pick an assigned project in the bottom row/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("dismiss-welcome-btn"));

    expect(screen.queryByTestId("welcome-banner")).not.toBeInTheDocument();
    expect(localStorage.getItem("systrol_welcome_dismissed_42")).toBe("true");
  });

  it("renders admin and super admin guidance when not dismissed", () => {
    const { rerender } = render(<WelcomeBanner userId={1} role="ADMIN" />);
    expect(screen.getByText(/Welcome to Your Team & Timesheet Workspace/i)).toBeInTheDocument();

    rerender(<WelcomeBanner userId="super" role="SUPER" />);
    expect(screen.getByText(/Welcome to sysTrol ERP Administration/i)).toBeInTheDocument();
  });
});
