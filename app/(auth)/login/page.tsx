'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'

function LoginForm() {
  const t = useTranslations('auth')
  const tc = useTranslations('common')
  const searchParams = useSearchParams()
  const next = searchParams.get('next') ?? ''
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const formData = new FormData(e.currentTarget)
    let result: { error: string | null; redirectTo?: string; failed?: boolean }
    try {
      // Route handler, not a Server Action — survives deploys (see the route).
      const res = await fetch('/api/auth/login', { method: 'POST', body: formData })
      result = await res.json()
    } catch {
      result = { error: null, failed: true }
    }

    if (result.error || result.failed || !result.redirectTo) {
      setError(result.error ?? tc('somethingWentWrong'))
      setLoading(false)
      return
    }

    // Full navigation: picks up the new session cookie and the latest deploy.
    window.location.assign(result.redirectTo)
  }

  return (
    <Card className="border-stone-200 shadow-sm">
      <CardHeader>
        <CardTitle className="text-stone-800 text-xl">{t('signInTitle')}</CardTitle>
      </CardHeader>
      <form onSubmit={handleSubmit}>
        <CardContent className="space-y-4">
          {next && <input type="hidden" name="next" value={next} />}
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
            <div className="flex items-center justify-between">
              <Label htmlFor="password" className="text-stone-700">{t('password')}</Label>
              <Link href="/forgot-password" className="text-xs text-stone-400 hover:text-stone-600 transition-colors">
                {t('forgotPassword')}
              </Link>
            </div>
            <Input
              id="password"
              name="password"
              type="password"
              placeholder="••••••••"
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
            {loading ? t('signingIn') : t('signIn')}
          </Button>
          <p className="text-sm text-stone-500 text-center">
            {t('noAccount')}{' '}
            <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'} className="text-stone-800 underline underline-offset-2">
              {t('signUp')}
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
