import { Bell, Trophy, Zap } from 'lucide-react';
import type { NotificationItemData } from '@/types/cricket';

interface NotificationItemProps {
  item: NotificationItemData;
}

export function NotificationItem({ item }: NotificationItemProps) {
  const Icon =
    item.type === 'WICKET' ? Zap : item.type === 'PREDICTION_RESULT' ? Trophy : Bell;

  return (
    <div
      className={`p-3 rounded-xl border transition-colors ${
        item.isRead
          ? 'bg-bg-elevated border-border-subtle opacity-80'
          : 'bg-bg-surface border-border-strong'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <div className="h-7 w-7 rounded-lg bg-accent-cricket/15 text-accent-cricketHover flex items-center justify-center shrink-0 mt-0.5">
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-text-primary truncate">{item.title}</p>
            <span className="text-[10px] text-text-muted shrink-0">{item.timestamp}</span>
          </div>
          <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">{item.message}</p>
        </div>
      </div>
    </div>
  );
}
