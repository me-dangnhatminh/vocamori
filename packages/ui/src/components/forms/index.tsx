import * as React from "react";
import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { useControllableState } from "../../hooks/use-controllable-state";
import { cn } from "../../lib/cn";
import { Spinner } from "../feedback/Spinner";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "link";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    leftIcon,
    rightIcon,
    fullWidth = false,
    disabled,
    type = "button",
    className,
    children,
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        "lg-btn",
        `lg-btn-${variant}`,
        `lg-btn-${size}`,
        fullWidth && "lg-btn-full",
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner size="xs" label="" /> : leftIcon}
      {children && <span>{children}</span>}
      {!loading && rightIcon}
    </button>
  );
});

export type ControlSize = "sm" | "md" | "lg";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: ControlSize;
  invalid?: boolean;
  leftAddon?: ReactNode;
  rightAddon?: ReactNode;
  wrapperClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    size = "md",
    invalid = false,
    leftAddon,
    rightAddon,
    className,
    wrapperClassName,
    ...rest
  },
  ref,
) {
  const inputElement = (
    <input
      ref={ref}
      aria-invalid={invalid || rest["aria-invalid"] || undefined}
      className={cn(
        "lg-input",
        `lg-input-${size}`,
        Boolean(leftAddon) && "lg-input-has-left",
        Boolean(rightAddon) && "lg-input-has-right",
        className,
      )}
      {...rest}
    />
  );

  if (!leftAddon && !rightAddon) {
    return inputElement;
  }

  return (
    <span className={cn("lg-input-wrap", wrapperClassName)}>
      {leftAddon && <span className="lg-input-addon-left">{leftAddon}</span>}
      {inputElement}
      {rightAddon && <span className="lg-input-addon-right">{rightAddon}</span>}
    </span>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  resize?: "none" | "vertical" | "horizontal" | "both";
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid = false, resize = "vertical", className, style, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      aria-invalid={invalid || rest["aria-invalid"] || undefined}
      className={cn("lg-textarea", className)}
      style={{ resize, ...style }}
      {...rest}
    />
  );
});

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
  description?: ReactNode;
  invalid?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, invalid = false, disabled, id, className, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const descId = description ? `${inputId}-desc` : undefined;

  const inputNode = (
    <input
      ref={ref}
      id={inputId}
      type="checkbox"
      disabled={disabled}
      aria-invalid={invalid || rest["aria-invalid"] || undefined}
      aria-describedby={descId || rest["aria-describedby"]}
      className={cn("lg-checkbox-input", !label && !description && className)}
      {...rest}
    />
  );

  if (!label && !description) return inputNode;

  return (
    <label
      htmlFor={inputId}
      data-disabled={disabled ? "true" : undefined}
      className={cn("lg-check-field", className)}
    >
      {inputNode}
      <span>
        {label && <strong>{label}</strong>}
        {description && (
          <small id={descId} style={{ display: "block", color: "var(--color-text-muted)" }}>
            {description}
          </small>
        )}
      </span>
    </label>
  );
});

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
  description?: ReactNode;
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { label, description, disabled, id, className, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const descId = description ? `${inputId}-desc` : undefined;

  const inputNode = (
    <input
      ref={ref}
      id={inputId}
      type="radio"
      disabled={disabled}
      aria-describedby={descId || rest["aria-describedby"]}
      className={cn("lg-radio-input", !label && !description && className)}
      {...rest}
    />
  );

  if (!label && !description) return inputNode;

  return (
    <label
      htmlFor={inputId}
      data-disabled={disabled ? "true" : undefined}
      className={cn("lg-radio-field", className)}
    >
      {inputNode}
      <span>
        {label && <strong>{label}</strong>}
        {description && (
          <small id={descId} style={{ display: "block", color: "var(--color-text-muted)" }}>
            {description}
          </small>
        )}
      </span>
    </label>
  );
});

export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps {
  name: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: readonly RadioOption[];
  orientation?: "vertical" | "horizontal";
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

export function RadioGroup({
  name,
  value,
  defaultValue = "",
  onValueChange,
  options,
  orientation = "vertical",
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: RadioGroupProps) {
  const [selected, setSelected] = useControllableState({
    value,
    defaultValue,
    onChange: onValueChange,
  });

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn("lg-stack", orientation === "horizontal" && "lg-stack-horizontal", className)}
      style={{ gap: "var(--space-2)" }}
    >
      {options.map(option => (
        <Radio
          key={option.value}
          name={name}
          value={option.value}
          checked={selected === option.value}
          disabled={disabled || option.disabled}
          label={option.label}
          description={option.description}
          onChange={() => setSelected(option.value)}
        />
      ))}
    </div>
  );
}

export interface SwitchProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  size?: "sm" | "md";
  label?: ReactNode;
  description?: ReactNode;
}

export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(function Switch(
  {
    checked,
    defaultChecked = false,
    onCheckedChange,
    size = "md",
    label,
    description,
    disabled,
    id,
    className,
    onClick,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const switchId = id || generatedId;
  const labelId = label ? `${switchId}-label` : undefined;
  const [isChecked, setIsChecked] = useControllableState({
    value: checked,
    defaultValue: defaultChecked,
    onChange: onCheckedChange,
  });

  const buttonNode = (
    <button
      ref={ref}
      id={switchId}
      type="button"
      role="switch"
      aria-checked={isChecked}
      aria-labelledby={labelId || rest["aria-labelledby"]}
      disabled={disabled}
      data-size={size}
      className={cn("lg-switch-btn", !label && !description && className)}
      onClick={event => {
        onClick?.(event);
        if (!event.defaultPrevented && !disabled) {
          setIsChecked(prev => !prev);
        }
      }}
      {...rest}
    >
      <span className="lg-switch-thumb" aria-hidden="true" />
    </button>
  );

  if (!label && !description) return buttonNode;

  return (
    <div
      data-disabled={disabled ? "true" : undefined}
      className={cn("lg-switch-field", className)}
    >
      {buttonNode}
      <label htmlFor={switchId} id={labelId} style={{ cursor: disabled ? "not-allowed" : "pointer" }}>
        {label && <strong>{label}</strong>}
        {description && (
          <small style={{ display: "block", color: "var(--color-text-muted)" }}>
            {description}
          </small>
        )}
      </label>
    </div>
  );
});

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  size?: ControlSize;
  invalid?: boolean;
  options?: readonly SelectOption[];
  placeholder?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { size = "md", invalid = false, options, placeholder, className, children, ...rest },
  ref,
) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || rest["aria-invalid"] || undefined}
      className={cn("lg-select", `lg-select-${size}`, className)}
      {...rest}
    >
      {placeholder && (
        <option value="" disabled>
          {placeholder}
        </option>
      )}
      {options
        ? options.map(opt => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))
        : children}
    </select>
  );
});
