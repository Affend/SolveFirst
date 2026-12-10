import { cn } from "cn";
import { buttonClass } from "./buttonStyles";

interface ErrorBoxProps {
  message: string;
  className?: string; // e.g. a different bottom margin
  onRetry?: () => void; // when given, a "Try again" button is shown
}

/** A plain-language error message, optionally with a "Try again" button. */
export function ErrorBox({ message, onRetry, className }: ErrorBoxProps) {
  return (
    <div
      className={cn(
        "mb-3 rounded-card border border-app-error-border bg-app-error-soft p-[18px] text-app-error",
        className,
      )}
      role="alert"
    >
      <p className="mb-3">{message}</p>
      {onRetry && (
        <button type="button" className={buttonClass()} onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
