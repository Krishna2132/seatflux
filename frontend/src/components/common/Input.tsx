import { InputHTMLAttributes, forwardRef } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  helperText?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, id, className = '', ...props }, ref) => {
    const inputId = id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm font-medium text-sf-text">
          {label}
        </label>
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={`h-10 w-full rounded-lg border bg-sf-bg px-3 text-sm text-sf-text placeholder:text-sf-muted/70 transition-colors focus:border-sf-accent focus:outline-none focus:ring-1 focus:ring-sf-accent disabled:cursor-not-allowed disabled:opacity-60 ${
            error ? 'border-sf-error' : 'border-sf-border'
          } ${className}`}
          {...props}
        />
        {error && (
          <p id={`${inputId}-error`} className="text-xs text-sf-error" role="alert">
            {error}
          </p>
        )}
        {!error && helperText && <p className="text-xs text-sf-muted">{helperText}</p>}
      </div>
    );
  },
);

Input.displayName = 'Input';
