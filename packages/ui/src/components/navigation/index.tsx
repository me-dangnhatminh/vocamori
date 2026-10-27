import * as React from "react";
import {
  createContext,
  forwardRef,
  useContext,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useControllableState } from "../../hooks/use-controllable-state";
import { useEscapeKey } from "../../hooks/use-escape-key";
import { useOutsideClick } from "../../hooks/use-outside-click";
import { cn } from "../../lib/cn";

/* ==========================================================================
   Tabs (Accessible WAI-ARIA Tabs with Arrow/Home/End keyboard navigation)
   ========================================================================== */

interface TabsContextValue {
  baseId: string;
  value: string;
  onValueChange: (val: string) => void;
  orientation: "horizontal" | "vertical";
  variant: "line" | "pill" | "segmented";
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext(): TabsContextValue {
  const context = useContext(TabsContext);
  if (!context) throw new Error("Tabs components must be used within <Tabs>");
  return context;
}

export interface TabsProps extends Omit<HTMLAttributes<HTMLDivElement>, "defaultValue"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  orientation?: "horizontal" | "vertical";
  variant?: "line" | "pill" | "segmented";
}

export const Tabs = forwardRef<HTMLDivElement, TabsProps>(function Tabs(
  {
    value,
    defaultValue = "",
    onValueChange,
    orientation = "horizontal",
    variant = "line",
    className,
    children,
    ...rest
  },
  ref,
) {
  const baseId = useId();
  const [selected, setSelected] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  });

  return (
    <TabsContext.Provider
      value={{
        baseId,
        value: selected,
        onValueChange: setSelected,
        orientation,
        variant,
      }}
    >
      <div
        ref={ref}
        data-orientation={orientation}
        className={cn("lg-tabs", className)}
        {...rest}
      >
        {children}
      </div>
    </TabsContext.Provider>
  );
});

export interface TabsListProps extends HTMLAttributes<HTMLDivElement> {}

export const TabsList = forwardRef<HTMLDivElement, TabsListProps>(function TabsList(
  { className, onKeyDown, ...rest },
  ref,
) {
  const { orientation, variant, onValueChange } = useTabsContext();

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const list = event.currentTarget;
    const triggers = Array.from(
      list.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)'),
    );
    if (!triggers.length) return;
    const currentIndex = triggers.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIndex === -1) return;

    const prevKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
    const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight";
    let nextIndex = -1;

    if (event.key === nextKey) {
      nextIndex = (currentIndex + 1) % triggers.length;
    } else if (event.key === prevKey) {
      nextIndex = (currentIndex - 1 + triggers.length) % triggers.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = triggers.length - 1;
    }

    if (nextIndex >= 0) {
      event.preventDefault();
      const target = triggers[nextIndex]!;
      target.focus();
      const tabValue = target.dataset.value;
      if (tabValue) onValueChange(tabValue);
    }
  }

  return (
    <div
      ref={ref}
      role="tablist"
      aria-orientation={orientation}
      data-variant={variant}
      className={cn("lg-tabs-list", className)}
      onKeyDown={handleKeyDown}
      {...rest}
    />
  );
});

export interface TabsTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
}

export const TabsTrigger = forwardRef<HTMLButtonElement, TabsTriggerProps>(function TabsTrigger(
  { value, className, onClick, children, ...rest },
  ref,
) {
  const ctx = useTabsContext();
  const isSelected = ctx.value === value;
  const triggerId = `${ctx.baseId}-tab-${value}`;
  const panelId = `${ctx.baseId}-panel-${value}`;

  return (
    <button
      ref={ref}
      id={triggerId}
      type="button"
      role="tab"
      aria-selected={isSelected}
      aria-controls={panelId}
      tabIndex={isSelected ? 0 : -1}
      data-value={value}
      data-state={isSelected ? "active" : "inactive"}
      className={cn("lg-tabs-trigger", isSelected && "active", className)}
      onClick={event => {
        onClick?.(event);
        if (!event.defaultPrevented) ctx.onValueChange(value);
      }}
      {...rest}
    >
      {children}
    </button>
  );
});

export interface TabsContentProps extends HTMLAttributes<HTMLDivElement> {
  value: string;
  forceMount?: boolean;
}

export const TabsContent = forwardRef<HTMLDivElement, TabsContentProps>(function TabsContent(
  { value, forceMount = false, className, children, ...rest },
  ref,
) {
  const ctx = useTabsContext();
  const isSelected = ctx.value === value;
  const triggerId = `${ctx.baseId}-tab-${value}`;
  const panelId = `${ctx.baseId}-panel-${value}`;

  if (!isSelected && !forceMount) return null;

  return (
    <div
      ref={ref}
      id={panelId}
      role="tabpanel"
      aria-labelledby={triggerId}
      hidden={!isSelected}
      tabIndex={0}
      className={cn("lg-tabs-content", className)}
      {...rest}
    >
      {children}
    </div>
  );
});

/* ==========================================================================
   DropdownMenu (Accessible Menu with Escape, Outside Click & Arrow Navigation)
   ========================================================================== */

interface DropdownMenuContextValue {
  open: boolean;
  setOpen: (next: boolean) => void;
  menuId: string;
  triggerId: string;
}

const DropdownMenuContext = createContext<DropdownMenuContextValue | null>(null);

function useDropdownMenuContext(): DropdownMenuContextValue {
  const ctx = useContext(DropdownMenuContext);
  if (!ctx) throw new Error("DropdownMenu components must be used within <DropdownMenu>");
  return ctx;
}

export interface DropdownMenuProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}

export function DropdownMenu({
  open,
  defaultOpen = false,
  onOpenChange,
  className,
  children,
}: DropdownMenuProps) {
  const baseId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  });

  useEscapeKey(isOpen, () => setIsOpen(false));
  useOutsideClick(isOpen, [containerRef], () => setIsOpen(false));

  return (
    <DropdownMenuContext.Provider
      value={{
        open: isOpen,
        setOpen: setIsOpen,
        menuId: `${baseId}-menu`,
        triggerId: `${baseId}-trigger`,
      }}
    >
      <div ref={containerRef} className={cn("lg-dropdown", className)}>
        {children}
      </div>
    </DropdownMenuContext.Provider>
  );
}

export interface DropdownMenuTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {}

export const DropdownMenuTrigger = forwardRef<HTMLButtonElement, DropdownMenuTriggerProps>(
  function DropdownMenuTrigger({ className, onClick, children, ...rest }, ref) {
    const { open, setOpen, menuId, triggerId } = useDropdownMenuContext();
    return (
      <button
        ref={ref}
        id={triggerId}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className={cn("lg-btn lg-btn-outline lg-btn-md", className)}
        onClick={event => {
          onClick?.(event);
          if (!event.defaultPrevented) setOpen(!open);
        }}
        {...rest}
      >
        {children}
      </button>
    );
  },
);

export interface DropdownMenuContentProps extends HTMLAttributes<HTMLDivElement> {
  align?: "start" | "end";
}

export const DropdownMenuContent = forwardRef<HTMLDivElement, DropdownMenuContentProps>(
  function DropdownMenuContent({ align = "start", className, onKeyDown, children, ...rest }, ref) {
    const { open, setOpen, menuId, triggerId } = useDropdownMenuContext();
    if (!open) return null;

    function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;
      const items = Array.from(
        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
      );
      if (!items.length) return;
      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        items[(currentIndex + 1) % items.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        items[(currentIndex - 1 + items.length) % items.length]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1]?.focus();
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    }

    return (
      <div
        ref={ref}
        id={menuId}
        role="menu"
        aria-labelledby={triggerId}
        data-align={align}
        className={cn("lg-dropdown-content", className)}
        onKeyDown={handleKeyDown}
        {...rest}
      >
        {children}
      </div>
    );
  },
);

export interface DropdownMenuItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  danger?: boolean;
  closeOnSelect?: boolean;
}

export const DropdownMenuItem = forwardRef<HTMLButtonElement, DropdownMenuItemProps>(
  function DropdownMenuItem(
    { danger = false, closeOnSelect = true, className, onClick, children, ...rest },
    ref,
  ) {
    const { setOpen } = useDropdownMenuContext();
    return (
      <button
        ref={ref}
        type="button"
        role="menuitem"
        data-danger={danger ? "true" : undefined}
        className={cn("lg-dropdown-item", className)}
        onClick={event => {
          onClick?.(event);
          if (!event.defaultPrevented && closeOnSelect) {
            setOpen(false);
          }
        }}
        {...rest}
      >
        {children}
      </button>
    );
  },
);

export function DropdownMenuLabel({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("lg-dropdown-label", className)} {...rest}>
      {children}
    </div>
  );
}

export function DropdownMenuSeparator({ className, ...rest }: HTMLAttributes<HTMLHRElement>) {
  return <hr role="separator" className={cn("lg-separator", className)} {...rest} />;
}
