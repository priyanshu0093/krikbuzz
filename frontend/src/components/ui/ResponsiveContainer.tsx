import type { ReactNode } from 'react';

interface ResponsiveContainerProps {
  children: ReactNode;
  className?: string;
}

export function ResponsiveContainer({ children, className = '' }: ResponsiveContainerProps) {
  return (
    <div className={`mx-auto w-full max-w-[1440px] px-3 sm:px-5 lg:px-8 ${className}`}>
      {children}
    </div>
  );
}
