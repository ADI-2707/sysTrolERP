import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DropdownMenu } from "./DropdownMenu";
import { Popover } from "./Popover";
import { Tooltip } from "./Tooltip";

describe("Overlay components", () => {
  it("renders Tooltip on hover", async () => {
    render(
      <Tooltip content="Tooltip info" delay={0}>
        <button>Hover me</button>
      </Tooltip>
    );

    const btn = screen.getByRole("button", { name: "Hover me" });
    fireEvent.mouseEnter(btn.parentElement!);

    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Tooltip info");

    fireEvent.mouseLeave(btn.parentElement!);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("opens Popover on click and closes on escape", () => {
    render(
      <Popover
        trigger={<button>Open Popover</button>}
        content={<div>Popover Details</div>}
      />
    );

    const trigger = screen.getByRole("button", { name: "Open Popover" });
    fireEvent.click(trigger);
    expect(screen.getByText("Popover Details")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Popover Details")).not.toBeInTheDocument();
  });

  it("opens DropdownMenu and triggers item click", () => {
    const handleEdit = vi.fn();
    const items = [
      { key: "edit", label: "Edit Item", onClick: handleEdit },
      { key: "delete", label: "Delete Item", danger: true },
    ];

    render(
      <DropdownMenu
        trigger={<button>Actions</button>}
        items={items}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Actions" }));
    const editBtn = screen.getByRole("menuitem", { name: "Edit Item" });
    expect(editBtn).toBeInTheDocument();

    fireEvent.click(editBtn);
    expect(handleEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menuitem", { name: "Edit Item" })).not.toBeInTheDocument();
  });

  it("flips and clamps Popover within viewport bounds using actual rendered height and tracks scroll", () => {
    const origInnerHeight = window.innerHeight;
    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, "innerHeight", { value: 600, configurable: true });
    Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true });

    try {
      render(
        <Popover
          trigger={<button>Open Timing</button>}
          content={<div>Popover Body</div>}
        />
      );

      const triggerBtn = screen.getByRole("button", { name: "Open Timing" });
      const triggerWrap = triggerBtn.parentElement!;

      let currentTriggerTop = 420;
      vi.spyOn(triggerWrap, "getBoundingClientRect").mockImplementation(
        () =>
          ({
            top: currentTriggerTop,
            bottom: currentTriggerTop + 20,
            left: 300,
            right: 320,
            width: 20,
            height: 20,
          }) as DOMRect
      );

      const origGetBCR = HTMLElement.prototype.getBoundingClientRect;
      const bcrSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
        this: HTMLElement
      ) {
        if (this.textContent === "Popover Body") {
          return {
            top: 0,
            bottom: 340,
            left: 0,
            right: 280,
            width: 280,
            height: 340,
          } as DOMRect;
        }
        return origGetBCR.call(this);
      });

      fireEvent.click(triggerBtn);
      const popoverEl = screen.getByText("Popover Body").parentElement!;
      const initialTop = parseFloat(popoverEl.style.top);
      expect(initialTop + 340).toBeLessThanOrEqual(600);
      expect(initialTop).toBe(74);

      currentTriggerTop = 180;
      fireEvent.scroll(window);
      const scrolledTop = parseFloat(popoverEl.style.top);
      expect(scrolledTop).toBe(206);

      currentTriggerTop = -40;
      fireEvent.scroll(window);
      expect(screen.queryByText("Popover Body")).not.toBeInTheDocument();

      bcrSpy.mockRestore();
    } finally {
      Object.defineProperty(window, "innerHeight", { value: origInnerHeight, configurable: true });
      Object.defineProperty(window, "innerWidth", { value: origInnerWidth, configurable: true });
    }
  });
});
