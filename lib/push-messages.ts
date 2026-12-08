import { supabaseAdmin } from '@/lib/supabase-admin'
import { sendPushToUser } from '@/lib/push'

// Localized push texts (EN/RO/RU by the recipient's profiles.ui_language) and
// the three triggers. Call these from after() so the user's response isn't delayed.

type Lang = 'en' | 'ro' | 'ru'

async function langOf(userId: string): Promise<Lang> {
  const { data } = await supabaseAdmin.from('profiles').select('ui_language').eq('id', userId).single()
  const l = data?.ui_language
  return l === 'ro' || l === 'ru' ? l : 'en'
}

const TEXTS = {
  wishlistMatch: {
    en: (friend: string, title: string) => ({ title: 'A friend has a book you want', body: `${friend} just added "${title}" from your wishlist.` }),
    ro: (friend: string, title: string) => ({ title: 'Un prieten are o carte pe care o vrei', body: `${friend} tocmai a adăugat „${title}” din lista ta de dorințe.` }),
    ru: (friend: string, title: string) => ({ title: 'У друга есть книга, которую вы хотите', body: `${friend} только что добавил(а) «${title}» из вашего списка желаний.` }),
  },
  borrowApproved: {
    en: (owner: string, title: string) => ({ title: 'Borrow request accepted', body: `${owner} agreed to lend you "${title}".` }),
    ro: (owner: string, title: string) => ({ title: 'Cerere de împrumut acceptată', body: `${owner} a acceptat să-ți împrumute „${title}”.` }),
    ru: (owner: string, title: string) => ({ title: 'Запрос на книгу принят', body: `${owner} согласен(на) одолжить вам «${title}».` }),
  },
  loanOverdue: {
    en: (_: string, title: string) => ({ title: 'Book overdue', body: `"${title}" is past its due date. Please return it or ask for an extension.` }),
    ro: (_: string, title: string) => ({ title: 'Carte întârziată', body: `„${title}” a depășit termenul. Te rugăm s-o returnezi sau să ceri o prelungire.` }),
    ru: (_: string, title: string) => ({ title: 'Срок возврата истёк', body: `Срок возврата «${title}» истёк. Верните книгу или попросите продление.` }),
  },
} as const

async function pushLocalized(userId: string, kind: keyof typeof TEXTS, name: string, bookTitle: string, url: string, tag: string) {
  const lang = await langOf(userId)
  const text = TEXTS[kind][lang](name, bookTitle)
  return sendPushToUser(userId, { ...text, url, tag })
}

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()
const normIsbn = (s: string | null | undefined) => (s ?? '').replace(/[-\s]/g, '')

/** A user added a book: push to accepted friends who have it on their wishlist ('wanted'). */
export async function notifyWishlistMatches(ownerId: string, book: { title: string; author: string; isbn?: string | null }) {
  try {
    const { data: friendships } = await supabaseAdmin
      .from('friendships')
      .select('requester_id, addressee_id')
      .eq('status', 'accepted')
      .or(`requester_id.eq.${ownerId},addressee_id.eq.${ownerId}`)
    const friendIds = (friendships ?? []).map(f => (f.requester_id === ownerId ? f.addressee_id : f.requester_id))
    if (!friendIds.length) return

    const { data: items } = await supabaseAdmin
      .from('wishlist')
      .select('id, user_id, title, author, isbn')
      .in('user_id', friendIds)
      .eq('status', 'wanted')
    const isbn = normIsbn(book.isbn)
    const matches = (items ?? []).filter(item =>
      (isbn && normIsbn(item.isbn) === isbn) ||
      (norm(item.title) === norm(book.title) && norm(item.author) === norm(book.author)),
    )
    if (!matches.length) return

    await supabaseAdmin.from('wishlist').update({ has_friend_copy: true }).in('id', matches.map(m => m.id))

    const { data: owner } = await supabaseAdmin.from('profiles').select('name').eq('id', ownerId).single()
    const ownerName = owner?.name ?? 'A friend'
    const recipients = [...new Set(matches.map(m => m.user_id as string))]
    await Promise.all(recipients.map(uid =>
      pushLocalized(uid, 'wishlistMatch', ownerName, book.title, '/wishlist', `wishlist-${norm(book.title)}`),
    ))
  } catch (err) {
    console.error('[push] notifyWishlistMatches failed', err)
  }
}

export async function notifyBorrowApproved(requesterId: string, ownerName: string, bookTitle: string, requestId: string) {
  await pushLocalized(requesterId, 'borrowApproved', ownerName, bookTitle, '/loans?tab=borrowed', `borrow-${requestId}`)
}

export async function notifyLoanOverdue(borrowerId: string, bookTitle: string, loanId: string) {
  await pushLocalized(borrowerId, 'loanOverdue', '', bookTitle, '/loans?tab=borrowed', `overdue-${loanId}`)
}
