import webpush from 'web-push'
import { supabaseAdmin } from '@/lib/supabase-admin'

// Web Push (VAPID) sender. Subscriptions live in `push_subscriptions` (one row
// per device, created from Profile → Notifications). Never throws: a failed
// push must never break the mutation that triggered it. No-op when the VAPID
// env vars are missing (local dev / preview builds).

export type PushPayload = {
  title: string
  body: string
  /** Relative app path opened when the notification is tapped. */
  url: string
  /** Same tag replaces an earlier notification instead of stacking. */
  tag?: string
}

let configured: boolean | null = null

function configure(): boolean {
  if (configured !== null) return configured
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!publicKey || !privateKey) return (configured = false)
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://www.bookshelf.name', publicKey, privateKey)
  return (configured = true)
}

type SubscriptionRow = { id: string; endpoint: string; keys: { p256dh: string; auth: string } }

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<number> {
  if (!configure()) return 0
  try {
    const { data: subs } = await supabaseAdmin
      .from('push_subscriptions')
      .select('id, endpoint, keys')
      .eq('user_id', userId)
    if (!subs?.length) return 0

    const body = JSON.stringify(payload)
    let sent = 0
    await Promise.all(
      (subs as SubscriptionRow[]).map(async sub => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, { TTL: 60 * 60 * 24 })
          sent++
          await supabaseAdmin.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id)
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode
          if (status === 404 || status === 410) {
            // Subscription expired or the user revoked permission.
            await supabaseAdmin.from('push_subscriptions').delete().eq('id', sub.id)
          } else {
            console.error('[push] send failed', status, err)
          }
        }
      }),
    )
    return sent
  } catch (err) {
    console.error('[push] sendPushToUser failed', err)
    return 0
  }
}
