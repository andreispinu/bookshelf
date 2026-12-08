import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { isValidIsbn, normalizeIsbn } from '@/lib/isbn'
import { CATEGORIES } from '@/lib/categories'

export const runtime = 'nodejs'

// GET /api/isbn-lookup?isbn=… — used by the barcode scanner. Queries Open
// Library and Google Books (both free, no API key) in parallel and merges them:
// Open Library is usually better for covers/publishers, Google Books for
// descriptions, language and categories. Auth-gated so it isn't an open proxy.

const TIMEOUT_MS = 6000
const HEADERS = { 'User-Agent': 'BookShelf/1.0 (+https://www.bookshelf.name)' }

type OpenLibraryBook = {
  title?: string
  subtitle?: string
  authors?: { name?: string }[]
  publishers?: { name?: string }[]
  publish_date?: string
  cover?: { large?: string; medium?: string }
}

type GoogleVolumeInfo = {
  title?: string
  subtitle?: string
  authors?: string[]
  publisher?: string
  publishedDate?: string
  description?: string
  imageLinks?: { thumbnail?: string; smallThumbnail?: string }
  language?: string
  categories?: string[]
}

export type IsbnLookupBook = {
  title: string
  author: string | null
  isbn: string
  publisher: string | null
  year: string | null
  description: string | null
  cover_url: string | null
  category: string | null
  language: string | null
}

// Open Library edition records use MARC language codes.
const LANGUAGE_BY_MARC: Record<string, string> = {
  eng: 'English', rum: 'Romanian', ron: 'Romanian', fre: 'French', fra: 'French',
  spa: 'Spanish', ger: 'German', deu: 'German', ita: 'Italian', por: 'Portuguese',
  dut: 'Dutch', nld: 'Dutch', rus: 'Russian', pol: 'Polish', swe: 'Swedish',
  nor: 'Norwegian', nob: 'Norwegian', dan: 'Danish', ara: 'Arabic', chi: 'Chinese',
  zho: 'Chinese', jpn: 'Japanese', kor: 'Korean', heb: 'Hebrew', tur: 'Turkish',
  cze: 'Czech', ces: 'Czech', hun: 'Hungarian',
}

// ISO 639-1 → names in lib/languages.ts
const LANGUAGE_BY_CODE: Record<string, string> = {
  en: 'English', ro: 'Romanian', fr: 'French', es: 'Spanish', de: 'German',
  it: 'Italian', pt: 'Portuguese', nl: 'Dutch', ru: 'Russian', pl: 'Polish',
  sv: 'Swedish', no: 'Norwegian', nb: 'Norwegian', nn: 'Norwegian', da: 'Danish',
  ar: 'Arabic', zh: 'Chinese', ja: 'Japanese', ko: 'Korean', he: 'Hebrew',
  iw: 'Hebrew', tr: 'Turkish', cs: 'Czech', hu: 'Hungarian',
}

// Google Books categories (BISAC-style) → our canonical CATEGORIES. First match wins,
// so the more specific genres come before the broad "Fiction".
const CATEGORY_RULES: [RegExp, string][] = [
  [/\b(juvenile|young adult|children)/i, 'Children & Young Adult'],
  [/\bscience fiction\b/i, 'Science Fiction'],
  [/\bfantasy\b/i, 'Fantasy'],
  [/\b(mystery|thriller|detective|crime|suspense)\b/i, 'Mystery & Thriller'],
  [/\bromance\b/i, 'Romance'],
  [/\b(biography|autobiography|memoir)/i, 'Biography & Memoir'],
  [/\bpoetry\b/i, 'Poetry'],
  [/\b(cooking|cookery)\b/i, 'Cooking'],
  [/\btravel\b/i, 'Travel'],
  [/\b(self-help|personal development|personal growth)\b/i, 'Self-Help & Personal Development'],
  [/\b(business|economics)\b/i, 'Business & Economics'],
  [/\bpsychology\b/i, 'Psychology'],
  [/\bphilosophy\b/i, 'Philosophy'],
  [/\b(religion|spirituality|bible|christian)\b/i, 'Religion & Spirituality'],
  [/\b(health|fitness|medical)\b/i, 'Health & Wellness'],
  [/\b(political|politics)\b/i, 'Governance & Politics'],
  [/\bhistory\b/i, 'History'],
  [/\b(science|technology|computers|mathematics)\b/i, 'Science & Technology'],
  [/\b(art|design|architecture|photography)\b/i, 'Art & Design'],
  [/\bfiction\b/i, 'Fiction'],
]

function mapCategory(categories: string[] | undefined): string | null {
  const text = (categories ?? []).join(' / ')
  if (!text) return null
  for (const [re, cat] of CATEGORY_RULES) {
    if (re.test(text) && (CATEGORIES as readonly string[]).includes(cat)) return cat
  }
  return null
}

function stripHtml(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function fullTitle(title?: string, subtitle?: string): string | null {
  if (!title) return null
  return subtitle ? `${title}: ${subtitle}` : title
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

async function openLibrary(isbn: string): Promise<OpenLibraryBook | null> {
  const data = await fetchJson<Record<string, OpenLibraryBook>>(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
  )
  return data?.[`ISBN:${isbn}`] ?? null
}

type OpenLibraryEdition = {
  authors?: { key?: string }[]
  works?: { key?: string }[]
  languages?: { key?: string }[]
}

// The edition record carries the language, and an author key when the
// jscmd=data view has none (it falls back to the work's author).
async function openLibraryEdition(isbn: string): Promise<{ language: string | null; author: string | null }> {
  const edition = await fetchJson<OpenLibraryEdition>(`https://openlibrary.org/isbn/${isbn}.json`)
  if (!edition) return { language: null, author: null }
  const marc = edition.languages?.[0]?.key?.split('/').pop() ?? ''
  const language = LANGUAGE_BY_MARC[marc] ?? null

  let authorKey = edition.authors?.[0]?.key
  if (!authorKey && edition.works?.[0]?.key) {
    const work = await fetchJson<{ authors?: { author?: { key?: string } }[] }>(
      `https://openlibrary.org${edition.works[0].key}.json`,
    )
    authorKey = work?.authors?.[0]?.author?.key
  }
  const author = authorKey
    ? (await fetchJson<{ name?: string }>(`https://openlibrary.org${authorKey}.json`))?.name ?? null
    : null
  return { language, author }
}

// Keyless Google Books requests share one global daily quota and often get
// HTTP 429, so set GOOGLE_BOOKS_API_KEY (free, Google Cloud console) for
// reliable descriptions/categories. Without it this simply returns null.
async function googleBooks(isbn: string): Promise<GoogleVolumeInfo | null> {
  const key = process.env.GOOGLE_BOOKS_API_KEY
  const data = await fetchJson<{ items?: { volumeInfo?: GoogleVolumeInfo }[] }>(
    `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}${key ? `&key=${key}` : ''}`,
  )
  return data?.items?.[0]?.volumeInfo ?? null
}

export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const isbn = normalizeIsbn(req.nextUrl.searchParams.get('isbn') ?? '')
  if (!isValidIsbn(isbn)) return NextResponse.json({ error: 'invalid_isbn' }, { status: 400 })

  const [ol, edition, gb] = await Promise.all([openLibrary(isbn), openLibraryEdition(isbn), googleBooks(isbn)])

  const title = fullTitle(ol?.title, ol?.subtitle) ?? fullTitle(gb?.title, gb?.subtitle)
  if (!title) return NextResponse.json({ found: false, isbn })

  const olAuthors = (ol?.authors ?? []).map(a => a.name).filter(Boolean) as string[]
  const author = (olAuthors.length ? olAuthors : gb?.authors ?? []).join(', ') || edition.author || null
  const year = (ol?.publish_date ?? gb?.publishedDate ?? '').match(/\d{4}/)?.[0] ?? null
  const googleCover = (gb?.imageLinks?.thumbnail ?? gb?.imageLinks?.smallThumbnail)
    ?.replace(/^http:/, 'https:')
    .replace('&edge=curl', '')
  const description = gb?.description ? stripHtml(gb.description).slice(0, 1500) : null

  const book: IsbnLookupBook = {
    title,
    author,
    isbn,
    publisher: ol?.publishers?.[0]?.name ?? gb?.publisher ?? null,
    year,
    description,
    cover_url: ol?.cover?.large ?? ol?.cover?.medium ?? googleCover ?? null,
    category: mapCategory(gb?.categories),
    language: (gb?.language ? LANGUAGE_BY_CODE[gb.language.toLowerCase()] : null) ?? edition.language,
  }

  return NextResponse.json({ found: true, book })
}
