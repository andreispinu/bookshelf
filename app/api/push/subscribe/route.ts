import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { supabaseAdmin } from '@/lib/supabase-admin'

// POST   { endpoint, keys: { p256dh, auth } } — save this device's push subscription
// DELETE { endpoint }                         — remove it (toggle off)
// Writes via the service role because an endpoint may move between accounts on a
// shared device (upsert on the unique endpoint re-assigns it to the current user).

type Body = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }

function validEndpoint(e: unknown): e is string {
  return typeof e === 'string' && e.startsWith('https://') && e.length < 2000
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as Body
  const p256dh = body.keys?.p256dh
  const auth = body.keys?.auth
  if (!validEndpoint(body.endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string') {
    return NextResponse.json({ error: 'invalid_subscription' }, { status: 400 })
  }

  const { error } = await supabaseAdmin.from('push_subscriptions').upsert(
    {
      user_id: user.id,
      endpoint: body.endpoint,
      keys: { p256dh, auth },
      user_agent: req.headers.get('user-agent')?.slice(0, 300) ?? null,
    },
    { onConflict: 'endpoint' },
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as Body
  if (!validEndpoint(body.endpoint)) return NextResponse.json({ error: 'invalid_endpoint' }, { status: 400 })

  await supabaseAdmin.from('push_subscriptions').delete().eq('endpoint', body.endpoint).eq('user_id', user.id)
  return NextResponse.json({ ok: true })
}
