import * as React from "react";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { useControllableState } from "../../hooks/use-controllable-state";
import { useEscapeKey } from "../../hooks/use-escape-key";
import { useOutsideClick } from "../../hooks/use-outside-click";
import { cn } from "../../lib/cn";
export { Spinner, type SpinnerProps } from "./Spinner";

/* ==========================================================================
   Alert (Inline Feedback Banner)
   ========================================================================== */

export type AlertVariant = "info" | "success" | "warning" | "danger";

export interface AlertProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  variant?: AlertVariant;
  title?: ReactNode;
  icon?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
}

export const Alert = forwardRef<HTMLDivElement, AlertProps>(function Alert(
  {
    variant = "info",
    title,
    icon,
    onDismiss,
    dismissLabel = "Dismiss alert",
    role,
    className,
    children,
    ...rest
  },
  ref,
) {
  const resolvedRole = role ?? (variant === "danger" || variant === "warning" ? "alert" : "status");
  return (
    <div
      ref={ref}
      role={resolvedRole}
      className={cn("lg-alert", `lg-alert-${variant}`, className)}
      {...rest}
    >
      {icon && <span aria-hidden="true">{icon}</span>}
      <div style={{ flex: 1 }}>
        {title && <strong style={{ display: "block", marginBottom: children ? "0.2rem" : 0 }}>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          aria-label={dismissLabel}
          className="lg-btn lg-btn-ghost lg-btn-sm"
          onClick={onDismiss}
        >
          ×
        </button>
      )}
    </div>
  );
});

/* ==========================================================================
   Dialog (Accessible Modal Dialog)
   ========================================================================== */

export interface DialogProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  title?: ReactNode;
  description?: ReactNode;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  closeLabel?: string;
  footer?: ReactNode;
}

export const Dialog = forwardRef<HTMLDivElement, DialogProps>(function Dialog(
  {
    open,
    onOpenChange,
    title,
    description,
    closeOnBackdropClick = true,
    closeOnEscape = true,
    closeLabel = "Close dialog",
    footer,
    className,
    children,
    ...rest
  },
  ref,
) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descId = `${baseId}-desc`;

  useEscapeKey(open && closeOnEscape, () => onOpenChange?.(false));

  if (!open) return null;

  return (
    <div
      className="lg-dialog-backdrop"
      onMouseDown={event => {
        if (closeOnBackdropClick && event.target === event.currentTarget) {
          onOpenChange?.(false);
        }
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : rest["aria-labelledby"]}
        aria-describedby={description ? descId : rest["aria-describedby"]}
        className={cn("lg-dialog", className)}
        {...rest}
      >
        {(title || onOpenChange) && (
          <div className="lg-dialog-header">
            <div>
              {title && (
                <h2 id={titleId} className="lg-card-title">
                  {title}
                </h2>
              )}
              {description && (
                <p id={descId} className="lg-card-description">
                  {description}
                </p>
              )}
            </div>
            {onOpenChange && (
              <button
                type="button"
                aria-label={closeLabel}
                className="lg-btn lg-btn-ghost lg-btn-icon"
                onClick={() => onOpenChange(false)}
              >
                ×
              </button>
            )}
          </div>
        )}
        <div className="lg-dialog-body">{children}</div>
        {footer && <div className="lg-dialog-footer">{footer}</div>}
      </div>
    </div>
  );
});

/* ==========================================================================
   Popover (Accessible Anchored Popover)
   ========================================================================== */

interface PopoverContextValue {
  open: boolean;
  setOpen: (next: boolean) => void;
  popoverId: string;
}

const PopoverContext = createContext<PopoverContextValue | null>(null);

function usePopoverContext(): PopoverContextValue {
  const ctx = useContext(PopoverContext);
  if (!ctx) throw new Error("Popover components must be used within <Popover>");
  return ctx;
}

export interface PopoverProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}

export function Popover({
  open,
  defaultOpen = false,
  onOpenChange,
  className,
  children,
}: PopoverProps) {
  const popoverId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useControllableState({
    value: open,
    defaultValue: defaultOpen,
    onChange: onOpenChange,
  });

  useEscapeKey(isOpen, () => setIsOpen(false));
  useOutsideClick(isOpen, [containerRef], () => setIsOpen(false));

  return (
    <PopoverContext.Provider value={{ open: isOpen, setOpen: setIsOpen, popoverId }}>
      <div ref={containerRef} className={cn("lg-popover", className)}>
        {children}
      </div>
    </PopoverContext.Provider>
  );
}

export const PopoverTrigger = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function PopoverTrigger({ className, onClick, children, ...rest }, ref) {
    const { open, setOpen, popoverId } = usePopoverContext();
    return (
      <button
        ref={ref}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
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

export interface PopoverContentProps extends HTMLAttributes<HTMLDivElement> {
  side?: "top" | "bottom";
  align?: "start" | "end";
}

export const PopoverContent = forwardRef<HTMLDivElement, PopoverContentProps>(
  function PopoverContent({ side = "bottom", align = "start", className, style, children, ...rest }, ref) {
    const { open, popoverId } = usePopoverContext();
    if (!open) return null;

    return (
      <div
        ref={ref}
        id={popoverId}
        role="dialog"
        data-side={side}
        data-align={align}
        className={cn("lg-popover-content", className)}
        style={{ [align === "end" ? "right" : "left"]: 0, ...style }}
        {...rest}
      >
        {children}
      </div>
    );
  },
);

export const PopoverClose = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
  function PopoverClose({ className, onClick, children = "×", ...rest }, ref) {
    const { setOpen } = usePopoverContext();
    return (
      <button
        ref={ref}
        type="button"
        aria-label="Close popover"
        className={cn("lg-btn lg-btn-ghost lg-btn-sm", className)}
        onClick={event => {
          onClick?.(event);
          if (!event.defaultPrevented) setOpen(false);
        }}
        {...rest}
      >
        {children}
      </button>
    );
  },
);

/* ==========================================================================
   Toast (Lightweight Toast Notification System + Provider/Hook)
   ========================================================================== */

export type ToastVariant = "default" | "info" | "success" | "warning" | "danger";

export interface ToastItem {
  id: string;
  title?: ReactNode;
  description: ReactNode;
  variant?: ToastVariant;
  durationMs?: number;
}

export interface ToastProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  title?: ReactNode;
  description?: ReactNode;
  variant?: ToastVariant;
  onDismiss?: () => void;
}

export const Toast = forwardRef<HTMLDivElement, ToastProps>(function Toast(
  { title, description, variant = "default", onDismiss, className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      role={variant === "danger" ? "alert" : "status"}
      data-variant={variant}
      className={cn("lg-toast", variant !== "default" && `lg-alert-${variant}`, className)}
      {...rest}
    >
      <div style={{ flex: 1 }}>
        {title && <strong style={{ display: "block" }}>{title}</strong>}
        {description && <div>{description}</div>}
        {children}
      </div>
      {onDismiss && (
        <button
          type="button"
          aria-label="Dismiss notification"
          className="lg-btn lg-btn-ghost lg-btn-sm"
          onClick={onDismiss}
        >
          ×
        </button>
      )}
    </div>
  );
});

interface ToastContextValue {
  toasts: readonly ToastItem[];
  toast: (item: Omit<ToastItem, "id"> & { id?: string }) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts(current => current.filter(item => item.id !== id));
  }, []);

  const toast = useCallback(
    (item: Omit<ToastItem, "id"> & { id?: string }) => {
      const id = item.id || `lg-toast-${++counterRef.current}`;
      const durationMs = item.durationMs ?? 3000;
      setToasts(current => [...current.filter(existing => existing.id !== id), { ...item, id }]);
      if (durationMs > 0 && typeof window !== "undefined") {
        window.setTimeout(() => dismiss(id), durationMs);
      }
      return id;
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ toasts, toast, dismiss }}>
      {children}
      {toasts.length > 0 && (
        <div className="lg-toast-viewport" role="region" aria-label="Notifications">
          {toasts.map(item => (
            <Toast
              key={item.id}
              title={item.title}
              description={item.description}
              variant={item.variant}
              onDismiss={() => dismiss(item.id)}
            />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within <ToastProvider>");
  }
  return context;
}
