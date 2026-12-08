import { NextRequest, NextResponse } from 'next/server'
import { signup } from '@/app/(auth)/actions'

export const runtime = 'nodejs'

// Signup is called through this stable URL instead of as a Server Action.
// Server Action IDs change on every deploy: a visitor whose page (or the PWA
// service-worker cache) predates the latest deploy would post to an action the
// server no longer has, and Next.js silently hard-reloads the page — the form
// resets with no error and the account is never created. A route URL survives
// deploys.
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const result = await signup(formData)
    return NextResponse.json(result, { status: result.error ? 400 : 200 })
  } catch (err) {
    console.error('[api/auth/signup] failed', err)
    return NextResponse.json({ error: null, failed: true }, { status: 500 })
  }
}
