import { forwardRef } from 'react';
import type {
  InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, ReactNode,
} from 'react';
import { cn } from '@/shared/lib/cn';

export interface FieldProps {
  label?: string;
  /** Pastda chiqadigan qizil xato matni */
  error?: string;
  /** Xato bo'lmaganda chiqadigan kulrang izoh */
  hint?: string;
  optional?: boolean;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}

/** Yorliq + maydon + xato/izoh uchligini bitta ustunga yig'adi. */
export function Field({ label, error, hint, optional, htmlFor, className, children }: FieldProps) {
  return (
    <div className={cn('field', className)}>
      {label ? (
        <label className="label" htmlFor={htmlFor}>
          {label}
          {optional ? <span className="label__optional">(ixtiyoriy)</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <span className="field__error" role="alert">{error}</span>
      ) : hint ? (
        <span className="field__hint">{hint}</span>
      ) : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  /** O'ng chetida turadigan kulrang qo'shimcha — masalan `so'm` yoki `qop` */
  suffix?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, suffix, className, ...rest }, ref,
) {
  const input = (
    <input ref={ref} className={cn('input', invalid && 'input--error', className)} {...rest} />
  );
  if (!suffix) return input;
  return (
    <span className="relative flex items-center">
      {input}
      <span
        className="t-small muted pointer-events-none absolute right-3"
        aria-hidden
      >
        {suffix}
      </span>
    </span>
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { invalid, className, children, ...rest }, ref,
) {
  return (
    <select ref={ref} className={cn('select', invalid && 'select--error', className)} {...rest}>
      {children}
    </select>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid, className, ...rest }, ref,
) {
  return (
    <textarea ref={ref} className={cn('textarea', invalid && 'textarea--error', className)} {...rest} />
  );
});

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, className, ...rest }, ref,
) {
  return (
    <label className={cn('row gap-2 cursor-pointer items-center', className)}>
      <input ref={ref} type="checkbox" className="checkbox" {...rest} />
      {label ? <span className="t-body">{label}</span> : null}
    </label>
  );
});

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { label, className, ...rest }, ref,
) {
  return (
    <label className={cn('row gap-2 cursor-pointer items-center', className)}>
      <input ref={ref} type="radio" className="radio" {...rest} />
      {label ? <span className="t-body">{label}</span> : null}
    </label>
  );
});

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: ReactNode;
}

export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  { label, className, ...rest }, ref,
) {
  return (
    <label className={cn('switch', className)}>
      <input ref={ref} type="checkbox" className="sr-only" {...rest} />
      <span className="switch__track" aria-hidden>
        <span className="switch__thumb" />
      </span>
      {label ? <span className="t-body">{label}</span> : null}
    </label>
  );
});

/** Olib tashlanadigan filtr belgisi. */
export function Chip({
  children, onRemove, active, onClick,
}: {
  children: ReactNode;
  onRemove?: () => void;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <span
      className={cn('chip', onRemove && 'chip--removable', onClick && 'cursor-pointer')}
      style={active ? { background: 'var(--brand-50)', borderColor: 'var(--brand-500)', color: 'var(--brand-700)' } : undefined}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      {children}
      {onRemove ? (
        <button type="button" className="chip__remove" onClick={(e) => { e.stopPropagation(); onRemove(); }} aria-label="Olib tashlash">
          ×
        </button>
      ) : null}
    </span>
  );
}
