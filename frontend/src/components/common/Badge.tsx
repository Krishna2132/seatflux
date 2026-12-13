import { ReactNode } from 'react';

type BadgeVariant = 'accent' | 'success' | 'error' | 'warning' | 'neutral';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  accent: 'bg-sf-accent/15 text-sf-accent border-sf-accent/30',
  success: 'bg-sf-success/15 text-sf-success border-sf-success/30',
  error: 'bg-sf-error/15 text-sf-error border-sf-error/30',
  warning: 'bg-sf-warning/15 text-sf-warning border-sf-warning/30',
  neutral: 'bg-sf-elevated text-sf-muted border-sf-border',
};

export function Badge({ variant = 'neutral', children, className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
