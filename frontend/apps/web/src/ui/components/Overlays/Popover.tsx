import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Portal, computePosition, useClickOutside, useEscape, type Placement } from "../../primitives";
import styles from "./Overlays.module.css";

export interface PopoverProps {
  trigger: ReactNode;
  content: ReactNode | ((helpers: { close: () => void }) => ReactNode);
  placement?: Placement;
  className?: string;
}

function isTriggerClipped(triggerEl: HTMLElement): boolean {
  const rect = triggerEl.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return false;
  }
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  if (
    rect.bottom < 0 ||
    rect.top > viewportHeight ||
    rect.right < 0 ||
    rect.left > viewportWidth
  ) {
    return true;
  }

  let parent: HTMLElement | null = triggerEl.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    const overflowX = style.overflowX;
    if (
      overflowY === "auto" ||
      overflowY === "scroll" ||
      overflowX === "auto" ||
      overflowX === "scroll"
    ) {
      const parentRect = parent.getBoundingClientRect();
      if (parentRect.width > 0 || parentRect.height > 0) {
        if (
          rect.bottom < parentRect.top ||
          rect.top > parentRect.bottom ||
          rect.right < parentRect.left ||
          rect.left > parentRect.right
        ) {
          return true;
        }
      }
    }
    parent = parent.parentElement;
  }

  return false;
}

export function Popover({
  trigger,
  content,
  placement = "bottom-start",
  className,
}: PopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [contentNode, setContentNode] = useState<HTMLDivElement | null>(null);

  const triggerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const handleContentRef = useCallback((node: HTMLDivElement | null) => {
    contentRef.current = node;
    setContentNode(node);
  }, []);

  const updatePosition = useCallback(
    (closeIfClipped = false) => {
      if (!triggerRef.current || !contentRef.current) return;
      if (closeIfClipped && isTriggerClipped(triggerRef.current)) {
        setIsOpen(false);
        return;
      }
      const triggerRect = triggerRef.current.getBoundingClientRect();
      const contentRect = contentRef.current.getBoundingClientRect();
      const pos = computePosition(triggerRect, contentRect, placement, 6);
      setCoords((prev) =>
        prev.top === pos.top && prev.left === pos.left ? prev : pos
      );
    },
    [placement]
  );

  useLayoutEffect(() => {
    if (!isOpen || !contentNode) return;
    updatePosition(false);
  }, [isOpen, contentNode, updatePosition]);

  useEffect(() => {
    if (!isOpen || !contentNode) return;

    const handleScrollOrResize = () => {
      updatePosition(true);
    };

    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        updatePosition(false);
      });
      observer.observe(contentNode);
    }

    return () => {
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
      observer?.disconnect();
    };
  }, [isOpen, contentNode, updatePosition]);

  const toggle = () => {
    if (!isOpen && triggerRef.current) {
      const triggerRect = triggerRef.current.getBoundingClientRect();
      const fallbackRect = {
        width: 280,
        height: 280,
        top: 0,
        left: 0,
        right: 280,
        bottom: 280,
      } as DOMRect;
      setCoords(computePosition(triggerRect, fallbackRect, placement, 6));
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  useClickOutside(
    contentRef,
    (e) => {
      if (!triggerRef.current?.contains(e.target as Node)) {
        setIsOpen(false);
      }
    },
    isOpen
  );

  useEscape(() => setIsOpen(false), isOpen);

  return (
    <>
      <div
        ref={triggerRef}
        onClick={toggle}
        style={{ display: "inline-flex", cursor: "pointer" }}
      >
        {trigger}
      </div>
      {isOpen && (
        <Portal>
          <div
            ref={handleContentRef}
            className={[styles["popover-content"], className].filter(Boolean).join(" ")}
            style={{ top: coords.top, left: coords.left }}
          >
            {typeof content === "function" ? content({ close: () => setIsOpen(false) }) : content}
          </div>
        </Portal>
      )}
    </>
  );
}
