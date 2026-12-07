import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { CellTimingPopover, calculateDurationHours } from "./CellTimingPopover";

describe("CellTimingPopover", () => {
  describe("calculateDurationHours", () => {
    it("calculates regular same-day shift duration correctly", () => {
      const result = calculateDurationHours("08:30", "17:30", 0, 0.25);
      expect(result).toBe("9.00");
    });

    it("calculates shift with break deduction correctly", () => {
      const result = calculateDurationHours("08:00", "19:00", 1.0, 0.25);
      expect(result).toBe("10.00");
    });

    it("handles cross-midnight overnight shift duration correctly", () => {
      const result = calculateDurationHours("22:00", "06:00", 0, 0.25);
      expect(result).toBe("8.00");
    });

    it("returns null for invalid inputs", () => {
      expect(calculateDurationHours("", "17:00")).toBeNull();
      expect(calculateDurationHours("08:00", "")).toBeNull();
    });
  });

  describe("component rendering and interaction", () => {
    it("renders trigger button and shows active label when timing exists", () => {
      render(
        <CellTimingPopover
          startTime="08:30"
          endTime="19:30"
          hours="10.00"
          isEditable={true}
          projectCode="PRJ-OMN"
          date="2026-11-23"
          onSaveTiming={vi.fn()}
        />
      );

      const trigger = screen.getByTestId("timing-trigger-PRJ-OMN-2026-11-23");
      expect(trigger).toBeInTheDocument();
      expect(trigger).toHaveAttribute("aria-label", "Shift timing: 08:30 to 19:30");
    });

    it("opens popover, allows editing time and applying to hours", () => {
      const handleSave = vi.fn();
      render(
        <CellTimingPopover
          startTime="08:00"
          endTime="17:00"
          hours="9.00"
          isEditable={true}
          projectCode="PRJ-OMN"
          date="2026-11-23"
          onSaveTiming={handleSave}
        />
      );

      const trigger = screen.getByTestId("timing-trigger-PRJ-OMN-2026-11-23");
      fireEvent.click(trigger);

      expect(screen.getByText("Shift Timing (From – To Required)")).toBeInTheDocument();

      const fromInput = screen.getByTestId("timing-from-input");
      const toInput = screen.getByTestId("timing-to-input");
      expect(fromInput).toHaveValue("08:00");
      expect(toInput).toHaveValue("17:00");

      fireEvent.change(toInput, { target: { value: "19:00" } });

      const applyBtn = screen.getByTestId("timing-apply-hours-btn");
      fireEvent.click(applyBtn);

      expect(handleSave).toHaveBeenCalledWith("08:00", "19:00", "11.00");
    });

    it("allows saving timing only without updating hours", () => {
      const handleSave = vi.fn();
      render(
        <CellTimingPopover
          startTime="08:00"
          endTime="17:00"
          hours="9.00"
          isEditable={true}
          projectCode="PRJ-OMN"
          date="2026-11-23"
          onSaveTiming={handleSave}
        />
      );

      const trigger = screen.getByTestId("timing-trigger-PRJ-OMN-2026-11-23");
      fireEvent.click(trigger);

      const saveOnlyBtn = screen.getByTestId("timing-save-only-btn");
      fireEvent.click(saveOnlyBtn);

      expect(handleSave).toHaveBeenCalledWith("08:00", "17:00");
    });

    it("clears timing when clear button is clicked", () => {
      const handleSave = vi.fn();
      render(
        <CellTimingPopover
          startTime="08:00"
          endTime="17:00"
          hours="9.00"
          isEditable={true}
          projectCode="PRJ-OMN"
          date="2026-11-23"
          onSaveTiming={handleSave}
        />
      );

      const trigger = screen.getByTestId("timing-trigger-PRJ-OMN-2026-11-23");
      fireEvent.click(trigger);

      const clearBtn = screen.getByTestId("timing-clear-btn");
      fireEvent.click(clearBtn);

      expect(handleSave).toHaveBeenCalledWith(null, null);
    });

    it("renders read-only display when not editable", () => {
      render(
        <CellTimingPopover
          startTime="08:30"
          endTime="19:30"
          hours="11.00"
          isEditable={false}
          projectCode="PRJ-OMN"
          date="2026-11-23"
          onSaveTiming={vi.fn()}
        />
      );

      const trigger = screen.getByTestId("timing-trigger-PRJ-OMN-2026-11-23");
      fireEvent.click(trigger);

      expect(screen.getByText("Recorded Shift:")).toBeInTheDocument();
      expect(screen.getByText("08:30 – 19:30")).toBeInTheDocument();
    });

    it("shows red validation error when applying without both From and To times", () => {
      const handleSave = vi.fn();
      render(
        <CellTimingPopover
          startTime={null}
          endTime={null}
          hours="0.00"
          isEditable={true}
          projectCode="PRJ-OMN"
          date="2026-11-23"
          onSaveTiming={handleSave}
        />
      );

      fireEvent.click(screen.getByTestId("timing-trigger-PRJ-OMN-2026-11-23"));
      fireEvent.click(screen.getByTestId("timing-apply-hours-btn"));

      expect(screen.getByTestId("timing-popover-error")).toHaveTextContent(
        "Please enter both From and To shift times."
      );
      expect(handleSave).not.toHaveBeenCalled();
    });
  });
});
