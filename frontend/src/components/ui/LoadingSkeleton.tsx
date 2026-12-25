interface LoadingSkeletonProps {
  className?: string;
}

export function LoadingSkeleton({ className = 'h-24 w-full' }: LoadingSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-card bg-bg-surface border border-border-subtle ${className}`}
    />
  );
}
