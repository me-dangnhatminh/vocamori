import * as React from 'react';
import { forwardRef, useId, type HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import { markPaths } from '../../assets/mark';

export type LogoVariant = 'icon' | 'horizontal' | 'stacked';
export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
export type LogoTheme = 'auto' | 'light' | 'dark';

export interface LogoProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  /** Visual lockup variant. Defaults to `"horizontal"`. */
  variant?: LogoVariant;
  /** Preset height or custom pixel height. Defaults to `"md"`. */
  size?: LogoSize;
  /** Color adaptation mode for the wordmark. Defaults to `"auto"` (follows CSS `--color-text-primary`). */
  theme?: LogoTheme;
  /** Accessible label for screen readers. Defaults to `"VocaMori"`. */
  label?: string;
  /** Whether to show the decorative tagline in the `"stacked"` variant. Defaults to `true`. */
  showTagline?: boolean;
}

const HEIGHT_BY_VARIANT: Record<LogoVariant, Record<Exclude<LogoSize, number>, number>> = {
  icon: { xs: 20, sm: 24, md: 32, lg: 44, xl: 64 },
  horizontal: { xs: 20, sm: 26, md: 32, lg: 42, xl: 56 },
  stacked: { xs: 64, sm: 88, md: 120, lg: 160, xl: 220 },
};

const dimensions = {
  icon: [512, 512],
  horizontal: [1350, 320],
  stacked: [960, 670],
} as const;

function Wordmark({ transform, fill }: { transform: string; fill: string }) {
  return (
    <g transform={transform} fill="none" stroke={fill} strokeWidth="19" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 12L45 99L80 12" />
      <circle cx="120" cy="67" r="32" />
      <path d="M232 42A32 32 0 1 0 232 92" />
      <circle cx="293" cy="67" r="32" />
      <path d="M325 36V99M365 99V12L406 72L447 12V99" />
      <circle cx="513" cy="67" r="32" />
      <path d="M576 36V99M576 67Q576 35 608 35M639 38V99" />
      <path fill="#10B494" stroke="none" d="M627 18Q627 -8 653 -8Q653 18 627 18Z" />
    </g>
  );
}

export const Logo = forwardRef<HTMLSpanElement, LogoProps>(function Logo(
  {
    variant = 'horizontal',
    size = 'md',
    theme = 'auto',
    label = 'VocaMori',
    showTagline = true,
    className,
    style,
    ...rest
  },
  ref,
) {
  const titleId = useId();
  const height = typeof size === 'number' ? size : HEIGHT_BY_VARIANT[variant][size];
  const [width, viewHeight] = dimensions[variant];
  const text = theme === 'dark' ? '#FFF9E9' : theme === 'light' ? '#103F35' : 'var(--color-text-primary, #103F35)';
  const stacked = variant === 'stacked';

  return (
    <span
      ref={ref}
      className={cn('lg-logo', `lg-logo-${variant}`, className)}
      data-variant={variant}
      data-theme={theme}
      style={{ height: `${height}px`, ...style }}
      {...rest}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${width} ${viewHeight}`}
        width={(height * width) / viewHeight}
        height={height}
        role="img"
        aria-labelledby={titleId}
      >
        <title id={titleId}>{label}</title>
        <g
          transform={
            stacked
              ? 'translate(336 35) scale(.5625)'
              : variant === 'horizontal'
                ? 'translate(16 16) scale(.5625)'
                : undefined
          }
        >
          <rect width="512" height="512" rx="136" fill="#064D40" />
          {markPaths.map((path) => (
            <path key={path.d} {...path} />
          ))}
        </g>
        {variant !== 'icon' && (
          <Wordmark
            fill={text}
            transform={stacked ? 'translate(108 390) scale(1.14)' : 'translate(368 82) scale(1.47)'}
          />
        )}
        {stacked && showTagline && (
          <text
            x="480"
            y="604"
            textAnchor="middle"
            fill={text}
            fontFamily="Arial, sans-serif"
            fontSize="42"
            letterSpacing="1"
          >
            Grow your vocabulary naturally.
          </text>
        )}
      </svg>
    </span>
  );
});
