import React, {
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export interface RowMenuItem {
    id: string;
    label: string;
    icon?: React.ReactNode;
    onSelect: () => void;
    disabled?: boolean;
    tone?: "default" | "danger";
}

export interface RowMenuProps {
    items: RowMenuItem[];
    /** Accessible name of the trigger, e.g. "Actions for Circular Wash Loop" */
    label?: string;
    /** Keep the trigger visible instead of revealing it on row hover/focus */
    alwaysVisible?: boolean;
    className?: string;
    "data-testid"?: string;
}

const ITEM_H = 32;

/**
 * "⋯" row menu. Appears when the table row is hovered or focused (the table row
 * carries `group/row`), stays open until choice / Escape / outside click.
 * Rendered in a portal so the table's horizontal-scroll container never clips it.
 */
export const RowMenu: React.FC<RowMenuProps> = ({
    items,
    label = "Row actions",
    alwaysVisible = false,
    className = "",
    "data-testid": testId,
}) => {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState<{
        top?: number;
        bottom?: number;
        right: number;
    } | null>(null);
    const btnRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const menuId = useId();

    const openMenu = useCallback(() => {
        const r = btnRef.current?.getBoundingClientRect();
        if (!r) return;
        const estHeight = items.length * ITEM_H + 8;
        const flip = r.bottom + 4 + estHeight > window.innerHeight;
        setPos(
            flip
                ? { bottom: window.innerHeight - r.top + 4, right: window.innerWidth - r.right }
                : { top: r.bottom + 4, right: window.innerWidth - r.right }
        );
        setOpen(true);
    }, [items.length]);

    const close = useCallback((returnFocus: boolean) => {
        setOpen(false);
        if (returnFocus) btnRef.current?.focus();
    }, []);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
            setOpen(false);
        };
        const dismiss = () => setOpen(false);
        document.addEventListener("mousedown", onDown);
        window.addEventListener("resize", dismiss);
        window.addEventListener("scroll", dismiss, true);
        return () => {
            document.removeEventListener("mousedown", onDown);
            window.removeEventListener("resize", dismiss);
            window.removeEventListener("scroll", dismiss, true);
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        menuRef.current
            ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
            ?.focus({ preventScroll: true });
    }, [open]);

    const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
        // Keep Enter / Space / ArrowDown from also firing the row's own key handler.
        if (e.key === "Enter" || e.key === " ") {
            e.stopPropagation();
        } else if (e.key === "ArrowDown") {
            e.stopPropagation();
            e.preventDefault();
            openMenu();
        }
    };

    const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        e.stopPropagation();
        const nodes = Array.from(
            menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []
        );
        const idx = nodes.indexOf(document.activeElement as HTMLElement);
        if (e.key === "Escape") {
            e.preventDefault();
            close(true);
        } else if (e.key === "Tab") {
            close(false);
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            nodes[(idx + 1) % nodes.length]?.focus();
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            nodes[(idx - 1 + nodes.length) % nodes.length]?.focus();
        } else if (e.key === "Home") {
            e.preventDefault();
            nodes[0]?.focus();
        } else if (e.key === "End") {
            e.preventDefault();
            nodes[nodes.length - 1]?.focus();
        }
    };

    return (
        <span
            className={`inline-flex justify-end ${className}`}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
        >
            <button
                ref={btnRef}
                type="button"
                data-testid={testId}
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                onClick={() => (open ? close(false) : openMenu())}
                onKeyDown={onTriggerKeyDown}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-[var(--r-input)] text-[var(--ink-muted)] transition-opacity duration-150 hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] aria-expanded:opacity-100 ${alwaysVisible
                    ? ""
                    : "opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100"
                    }`}
            >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>

            {open &&
                pos &&
                createPortal(
                    <div
                        ref={menuRef}
                        id={menuId}
                        role="menu"
                        aria-label={label}
                        onKeyDown={onMenuKeyDown}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
                        className="k-float-glass fixed z-[60] min-w-[148px] p-1"
                    >
                        {items.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                role="menuitem"
                                tabIndex={-1}
                                disabled={item.disabled}
                                onClick={() => {
                                    setOpen(false);
                                    item.onSelect();
                                }}
                                className={`flex h-8 w-full items-center gap-2 rounded-[var(--r-input)] px-2 text-left text-[13px] focus:outline-none focus-visible:bg-[var(--violet-tint)] disabled:cursor-not-allowed disabled:opacity-45 ${item.tone === "danger"
                                    ? "text-[var(--critical-text)] hover:bg-[var(--critical-tint)]"
                                    : "text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                                    }`}
                            >
                                {item.icon && (
                                    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:h-4 [&>svg]:w-4">
                                        {item.icon}
                                    </span>
                                )}
                                <span>{item.label}</span>
                            </button>
                        ))}
                    </div>,
                    document.body
                )}
        </span>
    );
};