'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

// "Push notifications on this device" switch (Profile → Notifications).
// Subscribes this browser via the PWA service worker (production builds only —
// the SW is disabled in dev) and stores the subscription with /api/push/subscribe.

type State = 'loading' | 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function isIosNotInstalled(): boolean {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  return ios && !standalone
}

async function detectState(): Promise<State> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIosNotInstalled() ? 'ios-install' : 'unsupported'
  }
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg) return 'unsupported'
  const sub = await reg.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

export default function PushToggle({ Toggle }: { Toggle: React.ComponentType<{ checked: boolean; onChange: (v: boolean) => void }> }) {
  const t = useTranslations('profile')
  const [state, setState] = useState<State>('loading')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    detectState().then(setState).catch(() => setState('unsupported'))
  }, [])

  async function enable() {
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    if (!key) { toast.error(t('pushError')); return }
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      setState(permission === 'denied' ? 'denied' : 'off')
      return
    }
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) }))
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sub.toJSON()),
    })
    if (!res.ok) throw new Error(String(res.status))
    setState('on')
    toast.success(t('pushEnabled'))
  }

  async function disable() {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) {
      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {})
      await sub.unsubscribe()
    }
    setState('off')
  }

  async function handleChange(on: boolean) {
    if (busy) return
    setBusy(true)
    try {
      await (on ? enable() : disable())
    } catch {
      toast.error(t('pushError'))
    } finally {
      setBusy(false)
    }
  }

  const note =
    state === 'ios-install' ? t('pushIosHint') :
    state === 'denied' ? t('pushDenied') :
    state === 'unsupported' ? t('pushUnsupported') : null
  const canToggle = state === 'on' || state === 'off'

  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-stone-700">{t('pushTitle')}</p>
        <p className="text-xs text-stone-400 mt-0.5">{t('pushDesc')}</p>
        {note && <p className="text-xs text-amber-700 mt-1">{note}</p>}
      </div>
      {canToggle && (
        <div className={busy ? 'pointer-events-none opacity-60' : ''}>
          <Toggle checked={state === 'on'} onChange={handleChange} />
        </div>
      )}
    </div>
  )
}
