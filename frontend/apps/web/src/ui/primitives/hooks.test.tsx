import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useDebouncedValue } from "./hooks";

describe("useDebouncedValue", () => {
  it("delays updates until pause duration elapses", () => {
    vi.useFakeTimers();
    try {
      const { result, rerender } = renderHook(
        ({ value, delay }) => useDebouncedValue(value, delay),
        { initialProps: { value: "", delay: 300 } }
      );

      expect(result.current).toBe("");

      rerender({ value: "s", delay: 300 });
      rerender({ value: "sy", delay: 300 });
      rerender({ value: "sys", delay: 300 });

      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(result.current).toBe("");

      act(() => {
        vi.advanceTimersByTime(50);
      });
      expect(result.current).toBe("sys");
    } finally {
      vi.useRealTimers();
    }
  });
});
