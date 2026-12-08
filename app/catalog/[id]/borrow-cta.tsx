'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import BorrowButton from '@/app/(dashboard)/friends/[id]/borrow-button'
import type { CatalogBorrowState } from '@/lib/db/books'

// Borrow call-to-action on a public /catalog book page. `state` is null for
// logged-out visitors (login/signup links return here via ?next=).
export default function BorrowCta({
  state,
  bookId,
  bookTitle,
  path,
}: {
  state: CatalogBorrowState | null
  bookId: string
  bookTitle: string
  path: string
}) {
  const t = useTranslations('catalog')
  const [sent, setSent] = useState(false)
  const next = encodeURIComponent(path)

  const primary = 'inline-block px-5 py-2.5 rounded-md bg-ink text-parchment text-sm font-medium hover:bg-ink-light transition-colors'
  const secondary = 'inline-block px-5 py-2.5 rounded-md border border-ink/20 text-ink text-sm font-medium hover:bg-parchment transition-colors'

  let body: React.ReactNode
  if (!state) {
    body = (
      <>
        <p className="font-serif text-lg text-ink-light mb-1">{t('ctaHeading')}</p>
        <p className="text-sm text-walnut mb-4">{t('ctaLoggedOutText')}</p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/signup?next=${next}`} className={primary}>{t('ctaSignUp')}</Link>
          <Link href={`/login?next=${next}`} className={secondary}>{t('ctaLogIn')}</Link>
        </div>
      </>
    )
  } else if (state.kind === 'own') {
    body = (
      <>
        <p className="font-serif text-lg text-ink-light mb-3">{t('ctaOwnBook')}</p>
        <Link href={`/books/${bookId}`} className={secondary}>{t('ctaViewInMyBooks')}</Link>
      </>
    )
  } else if (state.kind === 'lent_out') {
    body = <p className="text-sm text-walnut">{t('ctaLentOut')}</p>
  } else if (state.kind === 'sell_only') {
    body = (
      <>
        <p className="text-sm text-walnut mb-3">{t('ctaSellOnly')}</p>
        <Link href="/marketplace" className={secondary}>{t('ctaViewMarketplace')}</Link>
      </>
    )
  } else if (state.kind === 'pending' || sent) {
    body = (
      <>
        <p className="text-sm text-walnut mb-3">{t('ctaPending')}</p>
        <Link href="/messages" className={secondary}>{t('ctaOpenMessages')}</Link>
      </>
    )
  } else {
    body = (
      <>
        <p className="font-serif text-lg text-ink-light mb-3">{t('ctaHeading')}</p>
        <BorrowButton
          bookId={bookId}
          bookTitle={bookTitle}
          source="catalog"
          triggerClassName={`${primary} h-auto`}
          onSent={() => setSent(true)}
        />
        {!state.isFriend && <p className="mt-3 text-xs text-walnut-mid">{t('ctaFriendNote')}</p>}
      </>
    )
  }

  return <div className="mt-2 rounded-xl border border-amber/30 bg-amber-pale px-6 py-5">{body}</div>
}
