'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

// Only same-site relative paths (no open redirect), e.g. /catalog/<book> from a borrow CTA.
function safeNext(raw: string | null): string | null {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : null
}

// Name + email survive an unexpected reload (never the password).
const DRAFT_KEY = 'bs_signup_draft'
const DRAFT_FIELDS = ['first_name', 'last_name', 'email'] as const

export default function SignupPage() {
  const t = useTranslations('auth')
  const tc = useTranslations('common')
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // Read after mount (window isn't available during SSR); used for the post-signup target and the Sign in link.
  const [next, setNext] = useState<string | null>(null)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL on mount
    setNext(safeNext(new URLSearchParams(window.location.search).get('next')))
  }, [])

  // Restore a saved draft into the (uncontrolled) inputs.
  useEffect(() => {
    try {
      const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}') as Record<string, string>
      for (const name of DRAFT_FIELDS) {
        const input = formRef.current?.elements.namedItem(name) as HTMLInputElement | null
        if (input && draft[name] && !input.value) input.value = draft[name]
      }
    } catch { /* storage unavailable — ignore */ }
  }, [])

  function saveDraft() {
    if (!formRef.current) return
    const fd = new FormData(formRef.current)
    const draft = Object.fromEntries(DRAFT_FIELDS.map(n => [n, String(fd.get(n) ?? '')]))
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)) } catch { /* ignore */ }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const formData = new FormData(e.currentTarget)
    let result: { error: string | null; failed?: boolean }
    try {
      // Route handler, not a Server Action — see app/api/auth/signup/route.ts.
      const res = await fetch('/api/auth/signup', { method: 'POST', body: formData })
      result = await res.json()
    } catch {
      result = { error: null, failed: true }
    }

    if (result.error || result.failed) {
      setError(result.error ?? tc('somethingWentWrong'))
      setLoading(false)
      return
    }

    try { sessionStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }

    // Handle invite token if present
    const inviteToken = new URLSearchParams(window.location.search).get('invite')
    if (inviteToken) {
      try {
        const acceptRes = await fetch('/api/invitations/accept', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: inviteToken }),
        })
        if (!acceptRes.ok) {
          const body = await acceptRes.json().catch(() => ({}))
          console.error('[signup] invitation accept failed', acceptRes.status, body)
        }
      } catch (err) {
        console.error('[signup] invitation accept error', err)
      }
      router.push('/friends')
    } else {
      router.push(next ?? '/books')
    }
    router.refresh()
  }

  return (
    <Card className="border-stone-200 shadow-sm">
      <CardHeader>
        <CardTitle className="text-stone-800 text-xl">{t('createAccount')}</CardTitle>
      </CardHeader>
      <form ref={formRef} onSubmit={handleSubmit} onChange={saveDraft}>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="first_name" className="text-stone-700">{t('firstName')}</Label>
              <Input
                id="first_name"
                name="first_name"
                type="text"
                placeholder={t('yourFirstName')}
                required
                className="border-stone-200 focus-visible:ring-stone-400"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="last_name" className="text-stone-700">{t('lastName')}</Label>
              <Input
                id="last_name"
                name="last_name"
                type="text"
                placeholder={t('yourLastName')}
                className="border-stone-200 focus-visible:ring-stone-400"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-stone-700">{t('email')}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              placeholder="you@example.com"
              required
              className="border-stone-200 focus-visible:ring-stone-400"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-stone-700">{t('password')}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              placeholder="••••••••"
              minLength={6}
              required
              className="border-stone-200 focus-visible:ring-stone-400"
            />
          </div>
          {error && (
            <p className="text-sm text-red-600">{error}</p>
          )}
        </CardContent>
        <CardFooter className="flex flex-col gap-3">
          <Button
            type="submit"
            disabled={loading}
            className="w-full bg-stone-800 hover:bg-stone-700 text-white"
          >
            {loading ? t('creatingAccount') : t('createAccount')}
          </Button>
          <p className="text-sm text-stone-500 text-center">
            {t('alreadyHaveAccount')}{' '}
            <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="text-stone-800 underline underline-offset-2">
              {t('signIn')}
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  )
}
