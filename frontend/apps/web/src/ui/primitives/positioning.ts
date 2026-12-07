export type Placement =
  | "top"
  | "top-start"
  | "top-end"
  | "bottom"
  | "bottom-start"
  | "bottom-end"
  | "left"
  | "left-start"
  | "left-end"
  | "right"
  | "right-start"
  | "right-end";

export interface Position {
  top: number;
  left: number;
}

export function computePosition(
  triggerRect: DOMRect,
  contentRect: DOMRect,
  placement: Placement = "bottom-start",
  offset = 8
): Position {
  let top = 0;
  let left = 0;

  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1024;
  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 768;
  const padding = 8;

  const [rawSide, align] = placement.split("-") as [string, string | undefined];
  let side = rawSide;

  if (
    side === "bottom" &&
    triggerRect.bottom + offset + contentRect.height > viewportHeight - padding &&
    triggerRect.top > viewportHeight - triggerRect.bottom
  ) {
    side = "top";
  } else if (
    side === "top" &&
    triggerRect.top - offset - contentRect.height < padding &&
    viewportHeight - triggerRect.bottom > triggerRect.top
  ) {
    side = "bottom";
  }

  switch (side) {
    case "top":
      top = triggerRect.top - contentRect.height - offset;
      break;
    case "bottom":
      top = triggerRect.bottom + offset;
      break;
    case "left":
      left = triggerRect.left - contentRect.width - offset;
      break;
    case "right":
      left = triggerRect.right + offset;
      break;
  }

  if (side === "top" || side === "bottom") {
    if (align === "start") {
      left = triggerRect.left;
    } else if (align === "end") {
      left = triggerRect.right - contentRect.width;
    } else {
      left = triggerRect.left + (triggerRect.width - contentRect.width) / 2;
    }
  } else {
    if (align === "start") {
      top = triggerRect.top;
    } else if (align === "end") {
      top = triggerRect.bottom - contentRect.height;
    } else {
      top = triggerRect.top + (triggerRect.height - contentRect.height) / 2;
    }
  }

  const maxLeft = Math.max(padding, viewportWidth - contentRect.width - padding);
  const maxTop = Math.max(padding, viewportHeight - contentRect.height - padding);

  if (left < padding) left = padding;
  if (left > maxLeft) left = maxLeft;
  if (top < padding) top = padding;
  if (top > maxTop) top = maxTop;

  return { top, left };
}
