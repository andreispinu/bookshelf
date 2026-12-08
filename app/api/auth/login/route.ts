import { NextRequest, NextResponse } from 'next/server'
import { login } from '@/app/(auth)/actions'

export const runtime = 'nodejs'

// Stable URL instead of a Server Action, so a page cached from an older deploy
// can still sign in (see app/api/auth/signup/route.ts for the full reason).
export async function POST(req: NextRequest) {
  try {
    const result = await login(await req.formData())
    return NextResponse.json(result, { status: result.error ? 400 : 200 })
  } catch (err) {
    console.error('[api/auth/login] failed', err)
    return NextResponse.json({ error: null, failed: true }, { status: 500 })
  }
}
