"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FaEllipsisH } from "react-icons/fa";

/**
 * Compact overflow menu ("⋯") for table rows and cards.
 *
 * Replaces hover-only row actions (`opacity-0 group-hover:opacity-100`) so
 * actions stay discoverable on touch screens while keeping desktop rows
 * uncluttered. Uses semantic tokens and `.touch-target` for a 44px touch hit
 * area.
 *
 * @param {{
 *   items: Array<false | null | undefined | {
 *     key: string,
 *     label: string,
 *     icon?: React.ComponentType<{ className?: string }>,
 *     onClick: () => void,
 *     tone?: "default" | "danger",
 *     disabled?: boolean,
 *     dividerBefore?: boolean,
 *   }>,
 *   label?: string,
 *   align?: "right" | "left",
 * }} props
 */
export default function RowActionsMenu({
  items = [],
  label = "More actions",
  align = "right",
}) {
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  const visibleItems = items.filter(Boolean);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!visibleItems.length) return null;

  const toggle = () => {
    if (!open && triggerRef.current && typeof window !== "undefined") {
      const rect = triggerRef.current.getBoundingClientRect();
      setOpenUp(window.innerHeight - rect.bottom < 190);
    }
    setOpen((prev) => !prev);
  };

  return (
    <div className="relative inline-block text-left" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        className={`touch-target inline-flex h-8 w-8 items-center justify-center rounded-lg border text-xs transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-secondary-500/30 ${
          open
            ? "border-secondary-300 bg-secondary-50 text-secondary-700"
            : "border-line bg-white text-fg-4 hover:border-line-strong hover:bg-subtle hover:text-fg"
        }`}
      >
        <FaEllipsisH className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className={`absolute z-40 w-48 rounded-xl border border-line bg-white p-1.5 shadow-xl animate-dropdown ${
            align === "left" ? "left-0" : "right-0"
          } ${openUp ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}
        >
          {visibleItems.map((item, index) => {
            const Icon = item.icon;
            const isDanger = item.tone === "danger";
            return (
              <div key={item.key}>
                {item.dividerBefore && index > 0 && (
                  <div className="my-1 border-t border-line-subtle" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    isDanger
                      ? "text-danger hover:bg-danger-subtle focus-visible:bg-danger-subtle"
                      : "text-fg-3 hover:bg-secondary-50 hover:text-secondary-700 focus-visible:bg-secondary-50 focus-visible:text-secondary-700"
                  } focus-visible:outline-none`}
                >
                  {Icon && (
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isDanger ? "text-danger" : "text-fg-muted"
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
