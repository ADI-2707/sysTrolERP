import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ApiClientError } from "../../../api";
import { SuperAdminOverrideModal } from "./SuperAdminOverrideModal";

describe("SuperAdminOverrideModal", () => {
  it("renders with security notice and disables submit when reason is empty", () => {
    render(
      <SuperAdminOverrideModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        employeeName="John Engineer"
        weekRange="Nov 23 - Nov 29"
        currentStatus="OPEN"
      />
    );

    expect(screen.getByText("Super Admin Override")).toBeInTheDocument();
    expect(screen.getByText(/Security Notice:/)).toBeInTheDocument();
    expect(screen.getByText(/John Engineer/)).toBeInTheDocument();

    const submitBtn = screen.getByTestId("confirm-override-button");
    expect(submitBtn).toBeDisabled();
  });

  it("submits target status and audit reason", () => {
    const handleConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <SuperAdminOverrideModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={handleConfirm}
        employeeName="John Engineer"
        weekRange="Nov 23 - Nov 29"
        currentStatus="OPEN"
      />
    );

    const select = screen.getByTestId("override-status-select");
    fireEvent.change(select, { target: { value: "APPROVED" } });

    const textarea = screen.getByTestId("override-reason-textarea");
    fireEvent.change(textarea, { target: { value: "Executive emergency approval." } });

    const submitBtn = screen.getByTestId("confirm-override-button");
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    expect(handleConfirm).toHaveBeenCalledWith({
      status: "APPROVED",
      reason: "Executive emergency approval.",
    });
  });

  it("calls onClose when Cancel is clicked", () => {
    const handleClose = vi.fn();

    render(
      <SuperAdminOverrideModal
        isOpen={true}
        onClose={handleClose}
        onConfirm={vi.fn()}
        employeeName="John Engineer"
        weekRange="Nov 23 - Nov 29"
        currentStatus="OPEN"
      />
    );

    fireEvent.click(screen.getByText("Cancel"));
    expect(handleClose).toHaveBeenCalled();
  });

  it("excludes current status from selectable target statuses", () => {
    render(
      <SuperAdminOverrideModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        employeeName="John Engineer"
        weekRange="Nov 23 - Nov 29"
        currentStatus="OPEN"
      />
    );

    expect(screen.queryByRole("option", { name: /OPEN/ })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /APPROVED/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /RETURNED/ })).toBeInTheDocument();
  });

  it("displays conflict message when onConfirm rejects", async () => {
    const handleConfirm = vi.fn().mockRejectedValueOnce(
      new ApiClientError(409, {
        code: "conflict",
        message: "Cannot override closed payroll week.",
        fields: {},
      })
    );
    const handleClose = vi.fn();

    render(
      <SuperAdminOverrideModal
        isOpen={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        employeeName="John Engineer"
        weekRange="Nov 23 - Nov 29"
        currentStatus="OPEN"
      />
    );

    fireEvent.change(screen.getByTestId("override-reason-textarea"), {
      target: { value: "Attempting override on closed week." },
    });
    fireEvent.click(screen.getByTestId("confirm-override-button"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Cannot override closed payroll week."
      );
    });
    expect(handleClose).not.toHaveBeenCalled();
  });
});
