import { REVIEW_GRADES, type ReviewGrade } from '@vocamori/shared';

export interface ReviewGradeControlsProps {
  ariaLabel: string;
  className?: string;
  buttonClassName?: (grade: ReviewGrade) => string;
  labelClassName?: string;
  intervalClassName?: string;
  getLabel: (grade: ReviewGrade, position: number) => string;
  getInterval: (grade: ReviewGrade) => string;
  isDisabled?: (grade: ReviewGrade) => boolean;
  onGrade: (grade: ReviewGrade, button: HTMLButtonElement) => void;
}

export function ReviewGradeControls({
  ariaLabel,
  className,
  buttonClassName,
  labelClassName,
  intervalClassName,
  getLabel,
  getInterval,
  isDisabled,
  onGrade,
}: ReviewGradeControlsProps) {
  return (
    <div className={className} role="group" aria-label={ariaLabel}>
      {REVIEW_GRADES.map((grade, index) => (
        <button
          type="button"
          key={grade}
          className={buttonClassName?.(grade)}
          disabled={isDisabled?.(grade)}
          onClick={(event) => onGrade(grade, event.currentTarget)}
        >
          <strong className={labelClassName}>{getLabel(grade, index + 1)}</strong>
          <small className={intervalClassName}>{getInterval(grade)}</small>
        </button>
      ))}
    </div>
  );
}
