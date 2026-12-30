import * as React from "react";
import { ChevronDown, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

const control =
  "w-full rounded-xl border border-transparent bg-surface-2 px-4 text-ink placeholder:text-faint transition-[background-color,border-color,box-shadow] duration-150 focus:border-ink focus:bg-surface focus:outline-none focus:ring-1 focus:ring-ink focus:ring-offset-0 disabled:opacity-60 aria-[invalid=true]:border-danger";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(control, "h-[3.125rem]", className)} {...props} />,
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, rows = 3, ...props }, ref) => (
    <textarea ref={ref} rows={rows} className={cn(control, "resize-none py-3 leading-relaxed", className)} {...props} />
  ),
);
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <div className="relative">
      <select ref={ref} className={cn(control, "h-[3.125rem] appearance-none pr-10", className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
    </div>
  ),
);
Select.displayName = "Select";

interface FieldProps {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  optional?: boolean;
  children: React.ReactElement;
  className?: string;
}

/** Label + control + hint/error, wired up for screen readers. */
export function Field({ label, hint, error, optional, children, className }: FieldProps) {
  const id = React.useId();
  const { t } = useTranslation();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="flex items-baseline justify-between text-sm font-medium text-ink">
        <span>{label}</span>
        {optional && <span className="text-xs font-normal text-faint">{t("optional")}</span>}
      </label>
      {React.cloneElement(children, {
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {error ? (
        <p id={`${id}-error`} className="reveal text-sm text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Text input with a unit suffix, e.g. "52 lbs". */
export const UnitInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { unit: string }>(
  ({ unit, className, ...props }, ref) => (
    <div className="relative">
      <Input ref={ref} inputMode="decimal" className={cn("pr-14 tabular", className)} {...props} />
      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
    </div>
  ),
);
UnitInput.displayName = "UnitInput";

/**
 * Text box with a clear button once there is something in it. The old words dissolve
 * before they go, so it is obvious what was removed.
 */
export const ClearInput = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, "value"> & { value: string; onClear: () => void }>(
  ({ value, onClear, className, disabled, ...props }, ref) => {
    const own = React.useRef<HTMLInputElement | null>(null);
    const [going, setGoing] = React.useState(false);
    const { t } = useTranslation();
    const clear = () => {
      setGoing(true);
      window.setTimeout(() => {
        setGoing(false);
        onClear();
        own.current?.focus();
      }, 170);
    };
    return (
      <div className="relative">
        <Input
          ref={(el) => {
            own.current = el;
            if (typeof ref === "function") ref(el);
            else if (ref) ref.current = el;
          }}
          value={value}
          disabled={disabled}
          className={cn("pr-12 transition-[filter,color] duration-150 [&::-webkit-search-cancel-button]:hidden", going && "text-transparent blur-[1px]", className)}
          {...props}
        />
        {value !== "" && !disabled && (
          <button type="button" onClick={clear} aria-label={t("actions.clear")} className="reveal absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center">
            <span className="grid size-5 place-items-center rounded-full bg-muted text-bg">
              <X className="size-3" strokeWidth={3} aria-hidden />
            </span>
          </button>
        )}
      </div>
    );
  },
);
ClearInput.displayName = "ClearInput";

/** A check box whose check draws itself. The words beside it are part of the tap target. */
export function Checkbox({ checked, onCheckedChange, children, className }: { checked: boolean; onCheckedChange: (v: boolean) => void; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed", className)}>
      <span className="relative mt-px grid size-[1.375rem] shrink-0 place-items-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="peer absolute inset-0 size-full cursor-pointer appearance-none rounded-md border-[1.5px] border-faint bg-transparent transition-colors duration-150 checked:border-ink checked:bg-ink"
        />
        {checked && (
          <svg viewBox="0 0 16 16" fill="none" aria-hidden className="pointer-events-none relative size-3.5 text-bg">
            <path d="m3 8.5 3.2 3.2L13 4.8" pathLength={1} stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.22s" }} />
          </svg>
        )}
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: string;
  description?: React.ReactNode;
  disabled?: boolean;
}) {
  const id = React.useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        {description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          "relative mt-0.5 h-7 w-12 shrink-0 rounded-full before:absolute before:-inset-2 before:content-[''] transition-colors duration-200 disabled:opacity-50",
          checked ? "bg-ok" : "bg-line dark:bg-ink/25",
        )}
      >
        <span
          className={cn(
            "absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow transition-transform duration-300 ease-spring",
            checked && "translate-x-5",
          )}
        />
      </button>
    </div>
  );
}
