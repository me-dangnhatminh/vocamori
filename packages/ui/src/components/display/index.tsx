import * as React from "react";
import {
  forwardRef,
  useId,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ImgHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "../../lib/cn";
import { spacing, type SpacingToken } from "../../tokens";

export type CardVariant = "surface" | "elevated" | "subtle" | "study";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  interactive?: boolean;
  padding?: SpacingToken;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { variant = "surface", interactive = false, padding, className, style, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        "lg-card",
        variant !== "surface" && `lg-card-${variant}`,
        interactive && "lg-card-interactive",
        className,
      )}
      style={padding !== undefined ? { padding: spacing[padding], ...style } : style}
      {...rest}
    />
  );
});

export const CardHeader = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function CardHeader({ className, ...rest }, ref) {
    return <div ref={ref} className={cn("lg-card-header", className)} {...rest} />;
  },
);

export const CardTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(
  function CardTitle({ className, ...rest }, ref) {
    return <h3 ref={ref} className={cn("lg-card-title", className)} {...rest} />;
  },
);

export const CardDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(
  function CardDescription({ className, ...rest }, ref) {
    return <p ref={ref} className={cn("lg-card-description", className)} {...rest} />;
  },
);

export const CardContent = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function CardContent({ className, ...rest }, ref) {
    return <div ref={ref} className={cn("lg-card-content", className)} {...rest} />;
  },
);

export const CardFooter = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  function CardFooter({ className, ...rest }, ref) {
    return <div ref={ref} className={cn("lg-card-footer", className)} {...rest} />;
  },
);

export type BadgeVariant =
  | "default"
  | "primary"
  | "secondary"
  | "outline"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "srs-new"
  | "srs-learning"
  | "srs-due"
  | "srs-review"
  | "srs-mastered";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: "sm" | "md";
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { variant = "default", size = "md", className, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      className={cn("lg-badge", `lg-badge-${size}`, `lg-badge-${variant}`, className)}
      {...rest}
    />
  );
});

export type AvatarSize = "xs" | "sm" | "md" | "lg";

export interface AvatarProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  src?: string | null;
  alt?: string;
  name?: string;
  fallback?: ReactNode;
  size?: AvatarSize;
  imgProps?: Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt">;
}

function getInitials(name?: string): string {
  if (!name || !name.trim()) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] || ""}${parts[parts.length - 1]![0] || ""}`.toUpperCase();
}

export const Avatar = forwardRef<HTMLSpanElement, AvatarProps>(function Avatar(
  { src, alt, name, fallback, size = "md", imgProps, className, ...rest },
  ref,
) {
  const [imageError, setImageError] = useState(false);
  const showImage = Boolean(src && !imageError);
  const label = alt || name || "User avatar";

  return (
    <span
      ref={ref}
      role={showImage ? undefined : "img"}
      aria-label={showImage ? undefined : label}
      className={cn("lg-avatar", `lg-avatar-${size}`, className)}
      {...rest}
    >
      {showImage ? (
        <img
          src={src!}
          alt={label}
          className="lg-avatar-img"
          onError={() => setImageError(true)}
          {...imgProps}
        />
      ) : (
        <span aria-hidden="true">{fallback ?? getInitials(name || alt)}</span>
      )}
    </span>
  );
});

export interface TooltipProps {
  content: ReactNode;
  placement?: "top" | "bottom" | "left" | "right";
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function Tooltip({
  content,
  placement = "top",
  disabled = false,
  className,
  children,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  if (disabled || content === null || content === undefined || content === "") {
    return <>{children}</>;
  }

  return (
    <span
      className={cn("lg-tooltip-wrap", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      aria-describedby={open ? tooltipId : undefined}
    >
      {children}
      {open && (
        <span id={tooltipId} role="tooltip" data-placement={placement} className="lg-tooltip">
          {content}
        </span>
      )}
    </span>
  );
}

export interface SkeletonProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: "text" | "circular" | "rectangular" | "rounded";
  width?: number | string;
  height?: number | string;
  lines?: number;
}

export const Skeleton = forwardRef<HTMLSpanElement, SkeletonProps>(function Skeleton(
  { variant = "text", width, height, lines = 1, className, style, ...rest },
  ref,
) {
  const resolvedWidth = typeof width === "number" ? `${width}px` : width;
  const resolvedHeight =
    typeof height === "number"
      ? `${height}px`
      : height ?? (variant === "text" ? "0.95rem" : "2.5rem");

  if (lines > 1) {
    return (
      <span
        ref={ref}
        aria-hidden="true"
        className={cn("lg-stack", className)}
        style={{ gap: "var(--space-2)", width: resolvedWidth, ...style }}
        {...rest}
      >
        {Array.from({ length: lines }, (_, index) => (
          <span
            key={index}
            className="lg-skeleton"
            style={{
              width: index === lines - 1 ? "75%" : "100%",
              height: resolvedHeight,
            }}
          />
        ))}
      </span>
    );
  }

  const inlineStyle: CSSProperties = {
    width: resolvedWidth ?? (variant === "circular" ? resolvedHeight : "100%"),
    height: resolvedHeight,
    ...style,
  };

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(
        "lg-skeleton",
        variant === "circular" && "lg-skeleton-circular",
        variant === "rounded" && "lg-skeleton-rounded",
        className,
      )}
      style={inlineStyle}
      {...rest}
    />
  );
});
