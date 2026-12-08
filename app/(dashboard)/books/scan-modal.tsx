'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Camera, Loader2, Search } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { isValidIsbn, normalizeIsbn } from '@/lib/isbn'

type Props = {
  open: boolean
  onClose: () => void
  /** Add form to open with the looked-up fields (books or wishlist). */
  redirectTo?: string
  /** Offered when the ISBN isn't in Open Library / Google Books: open the AI cover-photo scan. */
  onSwitchToPhoto?: () => void
}

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type LookupBook = Record<string, string | null>

const SCAN_INTERVAL_MS = 250
// Fields the add forms read from the query string.
const PREFILL_FIELDS = ['title', 'author', 'isbn', 'publisher', 'year', 'description', 'cover_url', 'category', 'language']

// Native BarcodeDetector where it supports EAN-13 (Android Chrome); otherwise the
// zxing-wasm ponyfill (iPhone Safari, Firefox), with the .wasm served from our own
// domain (copied there by scripts/copy-zxing-wasm.mjs).
async function createDetector(): Promise<Detector> {
  const native = (window as unknown as { BarcodeDetector?: {
    new (o: { formats: string[] }): Detector
    getSupportedFormats(): Promise<string[]>
  } }).BarcodeDetector
  if (native) {
    try {
      if ((await native.getSupportedFormats()).includes('ean_13')) return new native({ formats: ['ean_13'] })
    } catch { /* fall through to the ponyfill */ }
  }
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill')
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith('.wasm') ? `/noprecache/zxing/${path}` : prefix + path,
    },
  })
  return new BarcodeDetector({ formats: ['ean_13'] })
}

export default function ScanModal({ open, onClose, redirectTo = '/books/add', onSwitchToPhoto }: Props) {
  const t = useTranslations('books')
  const router = useRouter()
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const busyRef = useRef(false)
  const [cameraState, setCameraState] = useState<'starting' | 'on' | 'error'>('starting')
  const [lookingUp, setLookingUp] = useState<string | null>(null)
  const [manualIsbn, setManualIsbn] = useState('')
  const [manualError, setManualError] = useState(false)
  // ISBN that was valid but not found in any catalogue (Romanian/Russian books often aren't).
  const [notFound, setNotFound] = useState<string | null>(null)

  const stopCamera = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = null
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
  }, [])

  const lookup = useCallback(async (isbn: string) => {
    busyRef.current = true
    stopCamera()
    setLookingUp(isbn)
    const params = new URLSearchParams({ isbn })
    try {
      const res = await fetch(`/api/isbn-lookup?isbn=${isbn}`)
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as { found: boolean; book?: LookupBook }
      if (data.found && data.book) {
        for (const field of PREFILL_FIELDS) {
          const value = data.book[field]
          if (value) params.set(field, value)
        }
        toast.success(t('scanFound'))
      } else {
        setLookingUp(null)
        setNotFound(isbn)
        return
      }
    } catch {
      toast.error(t('scanLookupFailed'))
    }
    onClose()
    router.push(`${redirectTo}?${params.toString()}`)
  }, [onClose, redirectTo, router, stopCamera, t])

  function continueManually() {
    if (!notFound) return
    onClose()
    router.push(`${redirectTo}?${new URLSearchParams({ isbn: notFound }).toString()}`)
  }

  // Read through a ref so the camera effect below doesn't restart (and re-ask
  // for the camera) whenever the parent re-renders with a new onClose.
  const lookupRef = useRef(lookup)
  useEffect(() => { lookupRef.current = lookup }, [lookup])

  // Start the camera + scanning loop whenever the dialog opens.
  useEffect(() => {
    if (!open) return
    // Parents mount this component only while open, so state starts fresh each time.
    let cancelled = false
    busyRef.current = false

    ;(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (cancelled) { stream.getTracks().forEach(tr => tr.stop()); return }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        const detector = await createDetector()
        if (cancelled) return
        setCameraState('on')

        timerRef.current = setInterval(async () => {
          if (busyRef.current || video.readyState < 2) return
          busyRef.current = true
          try {
            for (const code of await detector.detect(video)) {
              const isbn = normalizeIsbn(code.rawValue)
              if (isValidIsbn(isbn)) {
                navigator.vibrate?.(80)
                await lookupRef.current(isbn)
                return
              }
            }
          } catch { /* a frame failed to decode — try the next one */ }
          busyRef.current = false
        }, SCAN_INTERVAL_MS)
      } catch {
        if (!cancelled) setCameraState('error')
      }
    })()

    return () => { cancelled = true; stopCamera() }
  }, [open, stopCamera])

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault()
    const isbn = normalizeIsbn(manualIsbn)
    if (!isValidIsbn(isbn)) { setManualError(true); return }
    lookup(isbn)
  }

  function handleClose() {
    if (lookingUp) return
    stopCamera()
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={isOpen => !isOpen && handleClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-stone-800">{t('scanTitle')}</DialogTitle>
        </DialogHeader>

        {notFound ? (
          <div className="space-y-4 py-2">
            <p className="text-sm text-stone-600">{t('scanNotFound', { isbn: notFound })}</p>
            <div className="flex flex-col gap-2">
              {onSwitchToPhoto && (
                <Button className="w-full gap-2 bg-stone-800 hover:bg-stone-700 text-white" onClick={onSwitchToPhoto}>
                  <Camera className="h-4 w-4" /> {t('scanTryPhoto')}
                </Button>
              )}
              <Button variant="outline" className="w-full" onClick={continueManually}>
                {t('scanContinueManually')}
              </Button>
            </div>
          </div>
        ) : lookingUp ? (
          <div className="flex flex-col items-center gap-3 py-10 text-sm text-stone-500">
            <Loader2 className="h-6 w-6 animate-spin text-stone-400" />
            {t('scanLooking', { isbn: lookingUp })}
          </div>
        ) : (
          <div className="space-y-4">
            {cameraState !== 'error' ? (
              <div className="space-y-2">
                <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-stone-900">
                  <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                  {/* Aiming guide for a horizontal barcode */}
                  <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-lg border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  {cameraState === 'starting' && (
                    <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white/80">
                      <Loader2 className="h-4 w-4 animate-spin" /> {t('scanStarting')}
                    </div>
                  )}
                </div>
                <p className="text-xs text-stone-500 text-center">{t('scanHint')}</p>
              </div>
            ) : (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{t('scanCameraError')}</p>
            )}

            <form onSubmit={handleManualSubmit} className="space-y-1.5">
              <label htmlFor="manual-isbn" className="text-xs font-medium text-stone-600">{t('scanOrType')}</label>
              <div className="flex gap-2">
                <Input
                  id="manual-isbn"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="978…"
                  value={manualIsbn}
                  onChange={e => { setManualIsbn(e.target.value); setManualError(false) }}
                  className="border-stone-200"
                />
                <Button type="submit" variant="outline" className="shrink-0 gap-1.5">
                  <Search className="h-4 w-4" /> {t('scanLookup')}
                </Button>
              </div>
              {manualError && <p className="text-xs text-red-600">{t('scanInvalid')}</p>}
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
