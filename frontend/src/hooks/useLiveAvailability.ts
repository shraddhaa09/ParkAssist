import { useCallback, useEffect, useRef, useState } from 'react';
import { reportApi } from '../api/reportApi';
import type { LiveAvailabilityResponse } from '../types';

export type LiveStatus = 'connecting' | 'live' | 'polling';

interface LiveEvent {
  type: string;
  payload?: unknown;
}

/**
 * Live facility availability. Subscribes to the authenticated WebSocket and refreshes on entry, exit, hold and
 * slot events. Falls back to polling when the socket is unavailable.
 */
export function useLiveAvailability(onEvent?: (event: LiveEvent) => void) {
  const [data, setData] = useState<LiveAvailabilityResponse | null>(null);
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const eventRef = useRef(onEvent);
  eventRef.current = onEvent;
  const refreshTimer = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      setData(await reportApi.getLiveAvailability());
      setError(null);
    } catch {
      setError('Live availability is temporarily unavailable.');
    }
  }, []);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let closed = false;
    let retry = 0;
    let poll: number | undefined;
    let reconnect: number | undefined;

    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(refresh, 250);
    };

    const startPolling = () => {
      setStatus('polling');
      window.clearInterval(poll);
      poll = window.setInterval(refresh, 20000);
    };

    const connect = () => {
      const token = localStorage.getItem('parkassist_jwt');
      if (!token || closed) return startPolling();
      const base = import.meta.env.VITE_API_URL
        ? new URL(import.meta.env.VITE_API_URL as string)
        : new URL(window.location.href);
      const protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
      try {
        socket = new WebSocket(`${protocol}//${base.host}/ws/live?token=${encodeURIComponent(token)}`);
      } catch {
        return startPolling();
      }
      socket.onopen = () => {
        retry = 0;
        window.clearInterval(poll);
        setStatus('live');
      };
      socket.onmessage = (message) => {
        try {
          const event = JSON.parse(message.data as string) as LiveEvent;
          if (event.type === 'AVAILABILITY_CHANGED' && event.payload) {
            setData(event.payload as LiveAvailabilityResponse);
          } else if (['VEHICLE_ENTERED', 'VEHICLE_EXITED', 'SLOT_UPDATED', 'HOLD_EXPIRED'].includes(event.type)) {
            scheduleRefresh();
          }
          eventRef.current?.(event);
        } catch {
          /* ignore malformed frames */
        }
      };
      socket.onclose = () => {
        if (closed) return;
        startPolling();
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        if (retry >= 10) return;
        retry += 1;
        reconnect = window.setTimeout(connect, Math.min(60000, 2000 * Math.pow(1.5, retry - 1)));
      };
    };

    refresh();
    connect();
    return () => {
      closed = true;
      window.clearInterval(poll);
      window.clearTimeout(reconnect);
      window.clearTimeout(refreshTimer.current);
      socket?.close();
    };
  }, [refresh]);

  return { data, status, error, refresh };
}
