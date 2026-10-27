import * as React from "react";
import { forwardRef, type CSSProperties, type ElementType, type HTMLAttributes, type LabelHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type TextSize = "xs" | "sm" | "md" | "lg" | "xl" | "body";
export type TextTone = "primary" | "secondary" | "muted" | "danger" | "success" | "warning" | "info" | "accent";
export type FontWeight = "regular" | "medium" | "semibold" | "bold";

export interface TextProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  size?: TextSize;
  tone?: TextTone;
  weight?: FontWeight;
  truncate?: boolean;
  align?: CSSProperties["textAlign"];
}

export const Text = forwardRef<HTMLElement, TextProps>(function Text(
  {
    as: Component = "p",
    size = "md",
    tone = "primary",
    weight = "regular",
    truncate = false,
    align,
    className,
    style,
    ...rest
  },
  ref,
) {
  return (
    <Component
      ref={ref}
      className={cn(
        "lg-text",
        `lg-text-${size}`,
        `lg-tone-${tone}`,
        `lg-weight-${weight}`,
        truncate && "lg-truncate",
        className,
      )}
      style={align ? { textAlign: align, ...style } : style}
      {...rest}
    />
  );
});

export type HeadingLevel = "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
export type HeadingSize = "xs" | "sm" | "md" | "lg" | "xl" | "section" | "display";

export interface HeadingProps extends HTMLAttributes<HTMLHeadingElement> {
  as?: HeadingLevel;
  size?: HeadingSize;
  tone?: TextTone;
  weight?: FontWeight;
  truncate?: boolean;
  align?: CSSProperties["textAlign"];
}

export const Heading = forwardRef<HTMLHeadingElement, HeadingProps>(function Heading(
  {
    as: Component = "h2",
    size = "lg",
    tone = "primary",
    weight = "bold",
    truncate = false,
    align,
    className,
    style,
    ...rest
  },
  ref,
) {
  return (
    <Component
      ref={ref}
      className={cn(
        "lg-heading",
        `lg-heading-${size}`,
        `lg-tone-${tone}`,
        `lg-weight-${weight}`,
        truncate && "lg-truncate",
        className,
      )}
      style={align ? { textAlign: align, ...style } : style}
      {...rest}
    />
  );
});

export interface LabelProps extends LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
  disabled?: boolean;
  hint?: string;
}

export const Label = forwardRef<HTMLLabelElement, LabelProps>(function Label(
  { required = false, disabled = false, hint, className, children, ...rest },
  ref,
) {
  return (
    <label
      ref={ref}
      data-disabled={disabled ? "true" : undefined}
      className={cn("lg-label", className)}
      {...rest}
    >
      <span>{children}</span>
      {required && (
        <span className="lg-label-required" aria-hidden="true">
          *
        </span>
      )}
      {hint && <span className="lg-label-hint">{hint}</span>}
    </label>
  );
});
