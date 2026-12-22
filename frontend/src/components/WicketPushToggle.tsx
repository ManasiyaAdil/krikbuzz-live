import { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2 } from 'lucide-react';
import { api } from '../lib/api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Opt-in Wicket Web Push control.
 * - NEVER requests notification permission automatically on page load.
 * - Cleanly explains browser support or missing server VAPID configuration.
 */
export function WicketPushToggle({ matchId }: { matchId: string }) {
  const [supported, setSupported] = useState(false);
  const [vapidEnabled, setVapidEnabled] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const canPush =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(canPush);

    if (!canPush) return;

    fetch(`${api.baseUrl}/api/push/vapid-public-key`)
      .then((r) => r.json())
      .then((data: { enabled?: boolean; publicKey?: string | null }) => {
        setVapidEnabled(Boolean(data.enabled && data.publicKey));
        setPublicKey(data.publicKey ?? null);
      })
      .catch(() => setVapidEnabled(false));

    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => {});
  }, []);

  if (!supported) {
    return (
      <span className="text-[11px] text-stadium-muted">
        Push alerts unsupported in this browser.
      </span>
    );
  }

  if (vapidEnabled === false) {
    return (
      <span className="text-[11px] text-stadium-muted">
        Wicket push alerts awaiting server VAPID keys.
      </span>
    );
  }

  const toggle = async () => {
    if (busy || !publicKey) return;
    setBusy(true);
    setNote(null);

    try {
      const reg = await navigator.serviceWorker.ready;
      if (subscribed) {
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          await fetch(`${api.baseUrl}/api/push/unsubscribe`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: existing.endpoint })
          });
          await existing.unsubscribe();
        }
        setSubscribed(false);
        setNote('Wicket alerts turned off.');
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setNote('Notification permission denied in browser settings.');
          return;
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource
        });
        const res = await fetch(`${api.baseUrl}/api/push/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub.toJSON(), matchId })
        });
        if (!res.ok) throw new Error('Subscription rejected by server.');
        setSubscribed(true);
        setNote('Subscribed to wicket alerts.');
      }
    } catch {
      setNote('Unable to update push notification preference.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy || vapidEnabled === null}
        onClick={() => void toggle()}
        aria-pressed={subscribed}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
          subscribed
            ? 'border-stadium-volt/50 bg-stadium-volt/15 text-stadium-volt'
            : 'border-stadium-border bg-stadium-bg text-stadium-muted hover:text-stadium-text'
        }`}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : subscribed ? (
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {subscribed ? 'Wicket Alerts On' : 'Wicket Alerts'}
      </button>
      {note ? <span className="text-[11px] text-stadium-muted">{note}</span> : null}
    </div>
  );
}
