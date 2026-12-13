import { AlertTriangle, Inbox } from 'lucide-react';
import { ReactNode } from 'react';
import { Button } from './Button';

export function LoadingSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="animate-pulse overflow-hidden rounded-2xl border border-sf-border bg-sf-surface"
        >
          <div className="h-44 bg-sf-elevated" />
          <div className="space-y-3 p-5">
            <div className="h-4 w-24 rounded bg-sf-elevated" />
            <div className="h-5 w-3/4 rounded bg-sf-elevated" />
            <div className="h-4 w-1/2 rounded bg-sf-elevated" />
            <div className="h-9 w-full rounded-lg bg-sf-elevated" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-sf-border bg-sf-surface/60 px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sf-elevated text-sf-accent">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="mt-4 font-display text-lg font-semibold text-sf-text">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-sf-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-2xl border border-sf-error/30 bg-sf-error/10 px-6 py-10 text-center"
    >
      <AlertTriangle className="h-8 w-8 text-sf-error" aria-hidden="true" />
      <p className="mt-3 text-sm font-medium text-sf-text">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          Try again
        </Button>
      )}
    </div>
  );
}
