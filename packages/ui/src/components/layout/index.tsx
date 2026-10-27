import * as React from "react";
import { forwardRef, type CSSProperties, type ElementType, type HTMLAttributes } from "react";
import { cn } from "../../lib/cn";
import { radii, spacing, type RadiusToken, type SpacingToken } from "../../tokens";

export type SurfaceVariant = "none" | "page" | "card" | "elevated" | "subtle" | "secondary" | "study";

export interface BoxProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  surface?: SurfaceVariant;
  padding?: SpacingToken;
  radius?: RadiusToken;
  bordered?: boolean;
}

export const Box = forwardRef<HTMLElement, BoxProps>(function Box(
  {
    as: Component = "div",
    surface = "none",
    padding,
    radius,
    bordered = false,
    className,
    style,
    ...rest
  },
  ref,
) {
  const inlineStyle: CSSProperties = {
    ...(padding !== undefined ? { padding: spacing[padding] } : {}),
    ...(radius !== undefined ? { borderRadius: radii[radius] } : {}),
    ...style,
  };
  return (
    <Component
      ref={ref}
      className={cn(
        "lg-box",
        surface !== "none" && `lg-surface-${surface}`,
        bordered && "lg-bordered",
        className,
      )}
      style={Object.keys(inlineStyle).length ? inlineStyle : undefined}
      {...rest}
    />
  );
});

export interface FlexProps extends BoxProps {
  direction?: CSSProperties["flexDirection"];
  align?: CSSProperties["alignItems"];
  justify?: CSSProperties["justifyContent"];
  wrap?: CSSProperties["flexWrap"];
  gap?: SpacingToken;
  inline?: boolean;
}

export const Flex = forwardRef<HTMLElement, FlexProps>(function Flex(
  {
    as: Component = "div",
    direction,
    align,
    justify,
    wrap,
    gap,
    inline = false,
    surface = "none",
    padding,
    radius,
    bordered = false,
    className,
    style,
    ...rest
  },
  ref,
) {
  const inlineStyle: CSSProperties = {
    ...(direction ? { flexDirection: direction } : {}),
    ...(align ? { alignItems: align } : {}),
    ...(justify ? { justifyContent: justify } : {}),
    ...(wrap ? { flexWrap: wrap } : {}),
    ...(gap !== undefined ? { gap: spacing[gap] } : {}),
    ...(padding !== undefined ? { padding: spacing[padding] } : {}),
    ...(radius !== undefined ? { borderRadius: radii[radius] } : {}),
    ...style,
  };
  return (
    <Component
      ref={ref}
      className={cn(
        inline ? "lg-inline-flex" : "lg-flex",
        surface !== "none" && `lg-surface-${surface}`,
        bordered && "lg-bordered",
        className,
      )}
      style={Object.keys(inlineStyle).length ? inlineStyle : undefined}
      {...rest}
    />
  );
});

export interface StackProps extends Omit<FlexProps, "direction"> {
  direction?: "vertical" | "horizontal";
}

export const Stack = forwardRef<HTMLElement, StackProps>(function Stack(
  { direction = "vertical", gap = 3, className, ...rest },
  ref,
) {
  return (
    <Flex
      ref={ref}
      direction={direction === "horizontal" ? "row" : "column"}
      gap={gap}
      className={cn("lg-stack", direction === "horizontal" && "lg-stack-horizontal", className)}
      {...rest}
    />
  );
});

export interface GridProps extends BoxProps {
  columns?: number | string;
  minItemWidth?: string;
  gap?: SpacingToken;
  align?: CSSProperties["alignItems"];
}

export const Grid = forwardRef<HTMLElement, GridProps>(function Grid(
  {
    as: Component = "div",
    columns,
    minItemWidth,
    gap = 4,
    align,
    surface = "none",
    padding,
    radius,
    bordered = false,
    className,
    style,
    ...rest
  },
  ref,
) {
  const templateColumns =
    typeof columns === "number"
      ? `repeat(${columns}, minmax(0, 1fr))`
      : columns
      ? columns
      : minItemWidth
      ? `repeat(auto-fit, minmax(${minItemWidth}, 1fr))`
      : undefined;

  const inlineStyle: CSSProperties = {
    ...(templateColumns ? { gridTemplateColumns: templateColumns } : {}),
    ...(gap !== undefined ? { gap: spacing[gap] } : {}),
    ...(align ? { alignItems: align } : {}),
    ...(padding !== undefined ? { padding: spacing[padding] } : {}),
    ...(radius !== undefined ? { borderRadius: radii[radius] } : {}),
    ...style,
  };

  return (
    <Component
      ref={ref}
      className={cn(
        "lg-grid",
        surface !== "none" && `lg-surface-${surface}`,
        bordered && "lg-bordered",
        className,
      )}
      style={Object.keys(inlineStyle).length ? inlineStyle : undefined}
      {...rest}
    />
  );
});

export interface SeparatorProps extends HTMLAttributes<HTMLHRElement> {
  orientation?: "horizontal" | "vertical";
  decorative?: boolean;
}

export const Separator = forwardRef<HTMLHRElement, SeparatorProps>(function Separator(
  { orientation = "horizontal", decorative = true, className, ...rest },
  ref,
) {
  return (
    <hr
      ref={ref}
      role={decorative ? "none" : "separator"}
      aria-orientation={!decorative && orientation === "vertical" ? "vertical" : undefined}
      data-orientation={orientation}
      className={cn("lg-separator", className)}
      {...rest}
    />
  );
});
