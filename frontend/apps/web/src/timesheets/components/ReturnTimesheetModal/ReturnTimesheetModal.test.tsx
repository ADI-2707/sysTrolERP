import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ApiClientError } from "../../../api";
import { ReturnTimesheetModal } from "./ReturnTimesheetModal";

describe("ReturnTimesheetModal", () => {
  it("renders with employee details and disables submit when reason is empty", () => {
    render(
      <ReturnTimesheetModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        employeeName="Alice Smith"
        weekRange="Nov 23 - Nov 29"
      />
    );

    expect(screen.getByText("Return Timesheet for Correction")).toBeInTheDocument();
    expect(screen.getByText("Alice Smith")).toBeInTheDocument();
    expect(screen.getByText("Week: Nov 23 - Nov 29")).toBeInTheDocument();

    const submitBtn = screen.getByTestId("confirm-return-button");
    expect(submitBtn).toBeDisabled();
  });

  it("submits non-empty return reason", () => {
    const handleConfirm = vi.fn().mockResolvedValue(undefined);

    render(
      <ReturnTimesheetModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirm={handleConfirm}
        employeeName="Alice Smith"
        weekRange="Nov 23 - Nov 29"
      />
    );

    const textarea = screen.getByTestId("return-reason-textarea");
    fireEvent.change(textarea, { target: { value: "Please adjust Tuesday overtime." } });

    const submitBtn = screen.getByTestId("confirm-return-button");
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    expect(handleConfirm).toHaveBeenCalledWith("Please adjust Tuesday overtime.");
  });

  it("calls onClose when Cancel is clicked", () => {
    const handleClose = vi.fn();

    render(
      <ReturnTimesheetModal
        isOpen={true}
        onClose={handleClose}
        onConfirm={vi.fn()}
        employeeName="Alice Smith"
        weekRange="Nov 23 - Nov 29"
      />
    );

    fireEvent.click(screen.getByText("Cancel"));
    expect(handleClose).toHaveBeenCalled();
  });

  it("displays unwrapped validation error when onConfirm rejects", async () => {
    const handleConfirm = vi.fn().mockRejectedValueOnce(
      new ApiClientError(400, {
        code: "validation_error",
        message: "Validation failed.",
        fields: { reason: ["Reason must be at least 10 characters."] },
      })
    );
    const handleClose = vi.fn();

    render(
      <ReturnTimesheetModal
        isOpen={true}
        onClose={handleClose}
        onConfirm={handleConfirm}
        employeeName="Alice Smith"
        weekRange="Nov 23 - Nov 29"
      />
    );

    fireEvent.change(screen.getByTestId("return-reason-textarea"), {
      target: { value: "Too short" },
    });
    fireEvent.click(screen.getByTestId("confirm-return-button"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Reason must be at least 10 characters."
      );
    });
    expect(handleClose).not.toHaveBeenCalled();
  });
});
