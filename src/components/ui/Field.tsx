import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

const controlBase =
  "w-full rounded-[var(--radius-control)] border border-[var(--hairline)] bg-[var(--surface)] " +
  "px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-faint)] " +
  "transition-colors focus:outline-none focus:border-[var(--orange-2)] " +
  "focus:ring-2 focus:ring-[var(--orange-2)]/30 disabled:opacity-55";

/** Label + optional hint/error wrapper. Pass an `id` down to the control. */
export interface FieldProps {
  label?: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

export function Field({ label, hint, error, htmlFor, className, children }: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--text-muted)]"
        >
          {label}
        </label>
      )}
      {children}
      {error ? (
        <span className="text-xs text-[#d8453d]">{error}</span>
      ) : hint ? (
        <span className="text-xs text-[var(--text-faint)]">{hint}</span>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={cn(controlBase, className)} {...rest} />;
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...rest }, ref) {
  return (
    <textarea ref={ref} className={cn(controlBase, "min-h-20 resize-y", className)} {...rest} />
  );
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={cn(controlBase, "cursor-pointer", className)} {...rest} />;
});

/**
 * Convenience: a labelled text input with a generated id wiring label↔control.
 * For richer cases compose `<Field>` around any control directly.
 */
export interface LabeledInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function LabeledInput({ label, hint, error, ...rest }: LabeledInputProps) {
  const id = useId();
  return (
    <Field label={label} hint={hint} error={error} htmlFor={id}>
      <Input id={id} {...rest} />
    </Field>
  );
}
