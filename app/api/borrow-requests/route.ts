import { NextRequest, NextResponse, after } from 'next/server'
import { createClient } from '@/lib/supabase-server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { sendEmail } from '@/lib/email'
import { borrowRequestEmail, borrowRequestApprovedEmail, lenderHandoffReminderEmail } from '@/lib/email-templates'
import { sendSystemMessage } from '@/lib/send-system-message'
import { sendFeedEvent } from '@/lib/send-feed-event'
import { notifyBorrowApproved } from '@/lib/push-messages'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const { data, error } = await supabaseAdmin
    .from('borrow_requests')
    .select(`
      id, book_id, requester_id, owner_id, status,
      requester_message, owner_message, created_at, updated_at,
      book:books!borrow_requests_book_id_fkey(id, title, author, cover_url),
      requester:profiles!borrow_requests_requester_id_fkey(id, name, avatar_url)
    `)
    .eq('owner_id', user.id)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ requests: data ?? [] })
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const body = await request.json()
  const { bookId, message, requestedDays } = body
  if (!bookId) {
    return NextResponse.json({ error: 'Missing fields' }, { status: 400 })
  }

  // The owner is always derived from the book (callers from /catalog never know
  // it; a client-sent ownerId, if any, must match).
  const { data: book } = await supabaseAdmin
    .from('books')
    .select('id, title, author, cover_url, user_id, status, availability_mode')
    .eq('id', bookId)
    .maybeSingle()
  if (!book) return NextResponse.json({ error: 'Book not found' }, { status: 404 })
  const ownerId: string = book.user_id
  if (body.ownerId && body.ownerId !== ownerId) {
    return NextResponse.json({ error: 'Invalid owner' }, { status: 400 })
  }
  if (ownerId === user.id) {
    return NextResponse.json({ error: "You can't borrow your own book" }, { status: 400 })
  }
  if (book.status !== 'available' || book.availability_mode === 'sell_only') {
    return NextResponse.json({ error: 'This book is not available to borrow right now' }, { status: 409 })
  }

  // Check for existing pending request
  const { data: existing } = await supabaseAdmin
    .from('borrow_requests')
    .select('id')
    .eq('book_id', bookId)
    .eq('requester_id', user.id)
    .eq('status', 'pending')
    .maybeSingle()

  if (existing) {
    return NextResponse.json({ error: 'You already have a pending request for this book' }, { status: 409 })
  }

  const { data: req, error } = await supabaseAdmin
    .from('borrow_requests')
    .insert({
      book_id: bookId,
      requester_id: user.id,
      owner_id: ownerId,
      requester_message: message?.trim() || null,
      requested_days: requestedDays ?? null,
    })
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Always insert a borrow_request JSON message card into the thread
  const borrowCardContent = JSON.stringify({
    type: 'borrow_request',
    borrow_request_id: req.id,
    book_id: bookId,
    book_title: book?.title ?? '',
    book_author: book?.author ?? '',
    book_cover_url: book?.cover_url ?? null,
    requester_message: message?.trim() || null,
    requested_days: requestedDays ?? null,
  })

  await supabaseAdmin.from('messages').insert({
    sender_id: user.id,
    receiver_id: ownerId,
    content: borrowCardContent,
  })

  // Notify the book owner
  await supabaseAdmin.from('notifications').insert({
    user_id: ownerId,
    type: 'borrow_request',
    actor_id: user.id,
    book_id: bookId,
  })

  // Not friends yet (e.g. a request from the public /catalog)? Also send the
  // owner a friend request, so lending happens between connected users. The
  // on_friend_request DB trigger creates the owner's notification.
  let friendRequestSent = false
  const { data: friendship } = await supabaseAdmin
    .from('friendships')
    .select('id')
    .or(`and(requester_id.eq.${user.id},addressee_id.eq.${ownerId}),and(requester_id.eq.${ownerId},addressee_id.eq.${user.id})`)
    .maybeSingle()
  if (!friendship) {
    const { error: friendError } = await supabaseAdmin
      .from('friendships')
      .insert({ requester_id: user.id, addressee_id: ownerId, status: 'pending' })
    if (friendError) console.error('[borrow-requests] friend request insert failed', friendError)
    else friendRequestSent = true
  }

  // Email the book owner — awaited: an un-awaited send is dropped on serverless.
  try {
    const [requesterProfile, ownerAuth] = await Promise.all([
      supabaseAdmin.from('profiles').select('name').eq('id', user.id).single(),
      supabaseAdmin.auth.admin.getUserById(ownerId),
    ])
    const requesterName = requesterProfile.data?.name
    const ownerEmail = ownerAuth.data?.user?.email
    if (requesterName && ownerEmail) {
      const { subject, html } = borrowRequestEmail(requesterName, book.title ?? '', message?.trim() || null)
      await sendEmail({ to: ownerEmail, subject, html })
    }
  } catch (err) {
    console.error('[borrow-requests] owner email failed', err)
  }

  return NextResponse.json({ request: req, friendRequestSent })
}

export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const body = await request.json()
  const { id, action, message, approvedDays } = body
  if (!id || !action) return NextResponse.json({ error: 'Missing fields' }, { status: 400 })

  // Fetch and verify ownership
  const { data: req, error: fetchError } = await supabaseAdmin
    .from('borrow_requests')
    .select(`
      id, book_id, requester_id, owner_id, status,
      book:books!borrow_requests_book_id_fkey(title)
    `)
    .eq('id', id)
    .eq('owner_id', user.id)
    .eq('status', 'pending')
    .single()

  if (fetchError || !req) {
    return NextResponse.json({ error: 'Request not found' }, { status: 404 })
  }

  const [ownerProfile] = await Promise.all([
    supabaseAdmin.from('profiles').select('name').eq('id', user.id).single(),
  ])
  const ownerName = ownerProfile.data?.name ?? 'The owner'

  const newStatus = action === 'approve' ? 'approved' : 'rejected'

  const { error: updateError } = await supabaseAdmin
    .from('borrow_requests')
    .update({
      status: newStatus,
      owner_message: message?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)

  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 })

  if (action === 'approve') {
    await supabaseAdmin.from('loans').insert({
      book_id: req.book_id,
      lender_id: user.id,
      borrower_id: req.requester_id,
      approved_days: approvedDays ?? null,
      workflow_status: 'pending_handoff',
    })
    await supabaseAdmin
      .from('books')
      .update({ status: 'lent_out' })
      .eq('id', req.book_id)
      .eq('user_id', user.id)

  }

  // Always insert a borrow_response JSON message card into the thread
  const bookTitle = (req.book as unknown as { title: string } | null)?.title ?? ''
  const responseCardContent = JSON.stringify({
    type: 'borrow_response',
    borrow_request_id: req.id,
    book_title: bookTitle,
    status: newStatus,
    owner_message: message?.trim() || null,
  })

  await supabaseAdmin.from('messages').insert({
    sender_id: user.id,
    receiver_id: req.requester_id,
    content: responseCardContent,
  })

  // Feed event: lender lent a book
  if (action === 'approve') {
    sendFeedEvent(user.id, 'book_lent', req.book_id, {
      title: bookTitle,
      borrower_id: req.requester_id,
    }).catch(console.error)
  }

  // System message for approved/declined
  if (action === 'approve') {
    const daysNote = approvedDays ? ` for ${approvedDays} days` : ''
    await sendSystemMessage(
      user.id,
      req.requester_id,
      `📚 ${ownerName} approved your request to borrow "${bookTitle}"${daysNote}`,
    )
  } else {
    await sendSystemMessage(
      user.id,
      req.requester_id,
      `❌ ${ownerName} declined your request to borrow "${bookTitle}"`,
    )
  }

  // Notify the requester
  await supabaseAdmin.from('notifications').insert({
    user_id: req.requester_id,
    type: action === 'approve' ? 'borrow_approved' : 'borrow_rejected',
    actor_id: user.id,
    book_id: req.book_id,
  })

  // Emails + push for approval, run after the response is sent (after() keeps
  // the function alive; a bare un-awaited promise would be dropped on Vercel).
  if (action === 'approve') {
    after(() => notifyBorrowApproved(req.requester_id, ownerName, bookTitle, req.id))
    after(async () => {
      const [requesterProfile, requesterAuth, ownerProfile, ownerAuth] = await Promise.all([
        supabaseAdmin.from('profiles').select('first_name, name').eq('id', req.requester_id).single(),
        supabaseAdmin.auth.admin.getUserById(req.requester_id),
        supabaseAdmin.from('profiles').select('name, first_name').eq('id', user.id).single(),
        supabaseAdmin.auth.admin.getUserById(user.id),
      ])
      const requesterEmail = requesterAuth.data?.user?.email
      const ownerEmail = ownerAuth.data?.user?.email
      // Email requester: approval notification
      if (requesterEmail) {
        const { subject, html } = borrowRequestApprovedEmail(
          requesterProfile.data?.first_name ?? 'there',
          ownerProfile.data?.name ?? 'Your friend',
          bookTitle,
        )
        await sendEmail({ to: requesterEmail, subject, html })
      }
      // Email lender: reminder to hand off
      if (ownerEmail) {
        const { subject, html } = lenderHandoffReminderEmail(
          ownerProfile.data?.first_name ?? 'there',
          requesterProfile.data?.name ?? 'Your borrower',
          bookTitle,
          approvedDays ?? null,
        )
        await sendEmail({ to: ownerEmail, subject, html })
      }
    })
  }

  return NextResponse.json({ ok: true })
}
