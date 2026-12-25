import { useCallback, useRef, useState } from 'react';
import type { BackendBallDto } from '@/services/matchApi';

const STORAGE_KEY = 'krikbuzz_wicket_alerts';

export type WicketNotificationPermission = NotificationPermission | 'unsupported';

function readInitialEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function readPermission(): WicketNotificationPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Manages opt-in browser/Service Worker push notifications for live wicket deliveries.
 */
export function useWicketNotifications() {
  const [permission, setPermission] = useState<WicketNotificationPermission>(readPermission);
  const [enabled, setEnabled] = useState<boolean>(() => readInitialEnabled() && readPermission() === 'granted');
  const lastNotifiedSeqRef = useRef<number>(0);

  const toggleAlerts = useCallback(async () => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setPermission('unsupported');
      setEnabled(false);
      return;
    }

    if (enabled) {
      setEnabled(false);
      try {
        window.localStorage.setItem(STORAGE_KEY, '0');
      } catch {
        // Ignore storage quota errors
      }
      return;
    }

    let currentPerm = Notification.permission;
    if (currentPerm === 'default') {
      currentPerm = await Notification.requestPermission();
    }
    setPermission(currentPerm);

    if (currentPerm === 'granted') {
      setEnabled(true);
      try {
        window.localStorage.setItem(STORAGE_KEY, '1');
      } catch {
        // Ignore storage quota errors
      }
    } else {
      setEnabled(false);
    }
  }, [enabled]);

  const notifyWicket = useCallback(
    async (ball: BackendBallDto, matchLabel: string, matchId: string) => {
      if (!enabled || permission !== 'granted' || !ball.isWicket) return;
      if (ball.seq <= lastNotifiedSeqRef.current) return;
      lastNotifiedSeqRef.current = ball.seq;

      const dismissed = ball.dismissedPlayer || ball.batter;
      const title = `WICKET! ${dismissed} OUT`;
      const body = `${ball.bowler} strikes (${ball.wicketType?.replace('_', ' ') ?? 'OUT'}) • ${matchLabel} (${ball.overNumber}.${ball.ballNumber} ov)`;
      const options: NotificationOptions & { data?: { url: string } } = {
        body,
        icon: '/images/krikbuzz-ball-logo.jpg',
        tag: `wicket-${matchId}-${ball.seq}`,
        data: { url: `/matches/${matchId}` },
      };

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          if (reg && 'showNotification' in reg) {
            await reg.showNotification(title, options);
            return;
          }
        }
        new Notification(title, options);
      } catch {
        // Ignore notification dispatch failures in restricted browser contexts
      }
    },
    [enabled, permission],
  );

  return {
    enabled,
    permission,
    supported: permission !== 'unsupported',
    toggleAlerts,
    notifyWicket,
  };
}
