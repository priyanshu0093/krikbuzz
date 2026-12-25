import type { ReactNode } from 'react';
import { ToastContainer } from '@/components/ui/ToastContainer';
import { Footer } from './Footer';
import { NavigationBar } from './NavigationBar';

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-bg-primary text-text-primary">
      <NavigationBar />
      <main className="flex-1 pt-14 sm:pt-16 min-h-screen pb-16">
        {children}
      </main>
      <Footer />
      <ToastContainer />
    </div>
  );
}
