import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useUiStore } from '@/store/uiStore';

const ICON_MAP = {
  info: Info,
  success: CheckCircle2,
  warning: AlertCircle,
  error: AlertCircle,
};

const BORDER_MAP = {
  info: 'border-border-strong',
  success: 'border-accent-cricket/50',
  warning: 'border-accent-gold/50',
  error: 'border-accent-live/50',
};

export function ToastContainer() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-50 flex flex-col gap-2 max-w-[calc(100vw-1.5rem)] w-80 pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon = ICON_MAP[toast.variant];
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className={`pointer-events-auto rounded-xl bg-bg-elevated border ${BORDER_MAP[toast.variant]} shadow-elevated p-3.5 flex items-start gap-3`}
            >
              <Icon className="h-4 w-4 mt-0.5 shrink-0 text-accent-cricketHover" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-text-primary">{toast.title}</p>
                {toast.description && (
                  <p className="text-xs text-text-secondary mt-0.5">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-md text-text-muted hover:text-text-primary"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
