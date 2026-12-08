'use client'

import { useTranslations } from 'next-intl'
import { Loader2, Sparkles } from 'lucide-react'

// Prominent "Fill in the rest with AI" call-to-action shown below the Author
// field on the add-book and add-to-wishlist forms. Disabled (with a hint)
// until the title has at least 3 characters, then turns into a solid amber
// button so users notice it right after typing the title.
export default function FillWithAIButton({
  canFill,
  loading,
  onClick,
}: {
  canFill: boolean
  loading: boolean
  onClick: () => void
}) {
  const t = useTranslations('books')

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={onClick}
        disabled={!canFill || loading}
        className={`flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-all ${
          canFill
            ? 'bg-amber text-white shadow-sm hover:bg-amber/90 active:scale-[0.99]'
            : 'cursor-not-allowed border border-dashed border-linen bg-transparent text-walnut-mid'
        } ${loading ? 'opacity-80' : ''}`}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {loading ? t('fillWithAILoading') : t('fillWithAIButton')}
      </button>
      {!canFill && <p className="text-center text-xs text-walnut-mid">{t('fillWithAIHint')}</p>}
    </div>
  )
}
