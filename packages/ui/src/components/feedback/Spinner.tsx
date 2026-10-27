import * as React from "react";
import { forwardRef, type HTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export interface SpinnerProps extends HTMLAttributes<HTMLSpanElement> {
  size?: "xs" | "sm" | "md" | "lg";
  label?: string;
}

export const Spinner = forwardRef<HTMLSpanElement, SpinnerProps>(function Spinner(
  { size = "md", label = "Loading…", className, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      role={label ? "status" : undefined}
      aria-label={label || undefined}
      aria-hidden={!label || undefined}
      className={cn("lg-spinner", `lg-spinner-${size}`, className)}
      {...rest}
    />
  );
});
