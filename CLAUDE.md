# BookShelf — CLAUDE.md

## What this app does

BookShelf is a personal book library app. Users can:
- Create an account and manage their profile
- Add books they own at home
- Add friends (other users)
- Share and lend books between friends

## Language auto-detection

The app automatically detects the user's preferred language on first visit and persists it.

**Detection priority (highest to lowest):**
1. User's `ui_language` in their profile — always takes precedence; synced to cookie at login
2. `NEXT_LOCALE` cookie — set by manual language switch or auto-detection; persists 1 year
3. `x-vercel-ip-country` header — Vercel geo-detection, mapped via `COUNTRY_TO_LOCALE`
4. `Accept-Language` request header — primary language tag extracted and matched
5. Default: `'en'`

**Country → locale mapping** (`lib/locale-detection.ts`):
- `ro`: RO (Romania), MD (Moldova)
- `ru`: RU, BY, KZ, UA, KG, TJ, TM, UZ, AM, AZ, GE
- All other countries → `en`

**Auto-detection flow** (`proxy.ts`):
- Runs on every request before auth checks
- Only sets the cookie when `NEXT_LOCALE` is **absent** — never overwrites a user's manual choice
- Detects from `x-vercel-ip-country`, falls back to `Accept-Language`, defaults to `en`

**Login sync** (`app/(auth)/actions.ts`):
- If profile has `ui_language`: sets `NEXT_LOCALE` cookie to match (profile wins)
- If profile has no `ui_language`: saves current `NEXT_LOCALE` cookie to profile

**Signup** (`app/(auth)/actions.ts`):
- Reads `NEXT_LOCALE` cookie and saves it as `ui_language` on the new profile row

**Dashboard runtime sync** (`app/(dashboard)/locale-sync.tsx` + `locale-actions.ts`):
- `LocaleSync` client component renders in the dashboard layout
- If `ui_language` set but doesn't match cookie → calls `syncLocaleFromProfile()` + `router.refresh()`
- If `ui_language` null → calls `syncLocaleToProfile()` (saves cookie to profile once)
- Client-side cookie read avoids unnecessary server round-trips when already in sync

**Manual language switch** (`landing-nav.tsx`, `profile/language-section.tsx`):
- Calls `setLocale()` / `updateUiLanguage()` which update both cookie and profile
- Shows a subtle note "Language set to X — overrides auto-detection" after switching

**Files:**
- `lib/locale-detection.ts` — `COUNTRY_TO_LOCALE` map + `detectLocaleFromHeaders()`
- `proxy.ts` — auto-detect on first visit
- `app/(auth)/actions.ts` — login sync + signup lang save
- `app/(dashboard)/locale-actions.ts` — `syncLocaleFromProfile()`, `syncLocaleToProfile()`
- `app/(dashboard)/locale-sync.tsx` — client component, runs on dashboard mount
- `app/(dashboard)/layout.tsx` — fetches `ui_language`, renders `LocaleSync`

## Admin dashboard

Route: `/admin` — server-side only, no client-side access.

**Access control** (`proxy.ts`):
- Path starts with `/admin` → check `user.email`
- Not logged in → redirect to `/login`
- Email ≠ `sp_andrei@yahoo.com` → redirect to `/books`
- No other users can access this route under any circumstances

**Layout** (`app/admin/layout.tsx`): Clean white utility layout — "BookShelf Admin" wordmark + "← Back to app" link. No main app nav.

**Page** (`app/admin/page.tsx`): `export const revalidate = 300`. All data fetched server-side via `supabaseAdmin`. "Refresh data" button calls `router.refresh()`.

**Tab navigation** (`app/admin/admin-tabs.tsx`): Sticky tabs — Overview | Users | Revenue | Activity — with IntersectionObserver active-section highlighting.

**Sections:**

| Section | Key metrics |
|---------|-------------|
| Overview | Total users, paid, MRR, ARR, free→paid rate, new today/week/month |
| Users | Subscription breakdown (paid / monthly / annual / free plan / free at 10-book limit / canceled), growth, conversion & churn (free→paid, new subs, cancellations, churn, free near limit 8–9), all-users table with book counts |
| Revenue | MRR, ARR, monthly/annual subscriber counts, new subs this month, est. total revenue |
| Activity | Books, Friends & Social, Lending, Messaging, Reading & Wishlist |

**Revenue calculations** (from Supabase profiles table — NOT Stripe API):
- MRR = (monthly_active × $1) + (annual_active × $10 ÷ 12)
- ARR = MRR × 12
- Free→paid = paid (`subscription_status = 'active'`) ÷ total users. There is no trial anymore: every non-active user is on the free plan, even though most rows still carry the legacy `subscription_status = 'trialing'` value — never count "trialing" as a separate state.
- Est. total revenue = (monthly_ever_paid × $1) + (annual_ever_paid × $10), where "ever paid" uses `subscribed_at IS NOT NULL`
- `subscribed_at` column: set by Stripe webhook (`checkout.session.completed`) on first activation only (`.is('subscribed_at', null)` guard). Existing actives backfilled via `supabase/add-subscribed-at.sql`.

**Files:**
- `proxy.ts` — admin route guard (email whitelist)
- `supabase/add-subscribed-at.sql` — migration + backfill
- `app/api/stripe/webhook/route.ts` — sets `subscribed_at` on first checkout
- `app/admin/layout.tsx` — minimal admin layout
- `app/admin/admin-tabs.tsx` — sticky tab nav (client component)
- `app/admin/admin-refresh.tsx` — refresh button (client component)
- `app/admin/page.tsx` — full dashboard (server component, revalidate=300)

## Tech stack

| Layer | Tool |
|-------|------|
| Framework | Next.js 16 (App Router) |
| Database + Auth | Supabase (Postgres + Auth) |
| Styling | Tailwind CSS + shadcn/ui |
| Language | TypeScript |
| Hosting | Vercel |

## Deployment

- **Production URL:** https://bookshelf.name
- **GitHub:** https://github.com/andreispinu/bookshelf
- **Supabase project:** https://njyugygdhkegagnapbcy.supabase.co
- Vercel is connected to the `main` branch — every push to `main` triggers a redeploy

## Running locally

```bash
cd "bookshelf"
npm run dev       # http://localhost:3000 (Turbopack, PWA disabled)
npm run build     # production build (webpack, generates service worker)
```

## Project structure

```
/app
  /(auth)               → Login, signup, forgot-password, reset-password pages (public)
  /(dashboard)          → Protected pages (require session)
    /books              → My books list + lend dialog
    /books/add          → Add a book form
    /books/[id]         → Book detail page
    /books/read-with-ai → Read with AI — daily AI-generated insights
    /friends            → Friend search, requests, friends list
    /loans              → Active loans (lent out / borrowed tabs)
    /profile            → Account info, subscription status, plan selection
    /friends/[id]       → Friend's bookshelf (read-only)
    /friends/shelf      → All friends' books combined (search + sort + dedup by ISBN/title)
    /books/currently-reading → Reading progress, ratings, reviews
    /wishlist           → Wishlist (+ /wishlist/add)
    /messages           → Direct messages (?with=<userId>)
    /loans/requests     → Incoming borrow requests
    /feed               → Friend activity feed
    /support            → In-app support tickets
  /[username]           → Public profile page (no auth required)
  /catalog              → Public book catalogue (+ /catalog/[slug]-[uuid] book pages)
  /marketplace          → Public for-sale listings
  /admin                → Admin dashboard (email-gated in proxy.ts)
  /subscribe            → Paywall (outside dashboard, no redirect loop)
  / (root)              → Landing page (public, no auth required — NOT a redirect)
  /api/auth/login, /api/auth/signup → POST — login/signup route handlers (not Server Actions, see Auth conventions)
  /api/users/search     → GET endpoint for user search
  /api/extract-book     → POST multipart image → Claude vision → book data
  /api/stripe/checkout  → POST { priceId } → Stripe Checkout session URL
  /api/stripe/webhook   → Stripe webhook handler
  /api/stripe/portal    → POST → Stripe Customer Portal session URL
  /api/username/check   → GET ?username=xxx → { available: boolean } (uses supabaseAdmin)
  /api/notifications    → GET last 20 notifications | PATCH mark read
  /api/upload-book-cover → POST multipart image → resize 600px → Supabase Storage → { cover_url }
  /api/isbn-lookup      → GET ?isbn= → Open Library + Google Books lookup for the barcode scanner (auth)
  /api/push/subscribe   → POST save / DELETE remove this device's Web Push subscription (auth)
  /api/borrow-requests  → GET incoming | POST create | PATCH approve/reject
  /api/sale-requests    → GET/POST, /[id] PATCH accept/decline/complete
  /api/marketplace      → GET public for-sale listings (filters + pagination)
  /api/read-with-ai/generate → POST { readingId, bookId } → Claude generates 10-20 insights
  /api/cron/deliver-insights → GET (cron, 08:00 UTC) — delivers one insight/day per active reading
  /api/cron/message-digest   → GET (cron, 18:00 UTC) — sends daily unread message digest emails
  /api/cron/trial-emails     → GET (cron, 09:00 UTC) — book-limit nudge (once, at 9–10 books; legacy route name)
  /api/cron/overdue-loans    → GET (cron, 09:00 UTC) — marks active loans past due_date as overdue, sends email
  /api/cron/first-book-reminder     → GET (cron, 10:00 UTC) — day-after-signup nudge if 0 books
  /api/cron/invite-friends-reminder → GET (cron, 10:00 UTC) — day-5 nudge if <3 friends
  /api/cron/weekly-friend-digest    → GET (cron, Mon 09:00 UTC) — friends' new books to lapsed users
  /api/cron/add-books-reminder      → GET (cron, 10:00 UTC) — Email A (14d,<3 books) + B (30d,<5 books)
  /api/cron/invite-friends-followup → GET (cron, 10:00 UTC) — Email A (10d,<2 friends) + B (21d,<2 friends)
  /api/cron/monthly-tips            → GET (cron, 1st 10:00 UTC) — rotating tips (6) to all opted-in users
  /api/cron/upgrade-reminder        → GET (cron, 10:00 UTC) — once, 90d after a free user hits the 10-book limit
  /api/loans/workflow        → PATCH — loan lifecycle transitions (confirm_handoff, confirm_receipt, initiate_return, confirm_return, deny_return)
  /api/loan-extensions       → POST create extension request | PATCH approve/decline
  /api/loan-recalls          → POST create recall | PATCH acknowledge
/components/ui          → shadcn/ui components
/lib
  supabase.ts           → Browser client (Client Components)
  supabase-server.ts    → Server client (Server Components + Actions)
  /db
    books.ts            → getBooks()
    friends.ts          → getFriends(), searchUsers()
    loans.ts            → getLentOut(), getBorrowed()
/types/index.ts         → Book, Profile, Friendship, Friend, LoanWithDetails
/supabase/migration.sql → Full DB schema + RLS policies + trigger
/lib/stripe.ts          → Lazy Stripe singleton (getStripe())
/lib/push.ts            → sendPushToUser() (Web Push / VAPID); /lib/push-messages.ts → localized push triggers
/worker/index.js        → Custom service-worker code (push + notificationclick), bundled by next-pwa
proxy.ts                → Session refresh + route protection (Next.js 16)
```

## Database schema

### `profiles`
```sql
id                   uuid  PRIMARY KEY REFERENCES auth.users(id)
name                 text  NOT NULL  -- kept in sync as trim(first_name || ' ' || last_name) by DB trigger
first_name           text  -- nullable (populated for all users after add-first-last-name.sql migration)
last_name            text  -- nullable, optional
avatar_url           text
created_at           timestamptz DEFAULT now()
trial_ends_at        timestamptz
stripe_customer_id   text
stripe_subscription_id text
subscription_status  text DEFAULT 'trialing'
subscription_plan    text
subscription_ends_at timestamptz
username             text UNIQUE  -- ^[a-z0-9-]{3,30}$
profile_visibility   text DEFAULT 'private'  -- 'private' | 'public_minimal' | 'public_full'
country              text  -- nullable, clean country name from lib/countries.ts
city                 text  -- nullable, free-text city name
reading_ai_email_notifications  boolean DEFAULT true  -- daily insight email opt-out
message_digest_enabled          boolean DEFAULT true  -- daily message digest email opt-out
first_book_email_sent_at        timestamptz           -- set after first-book reminder sent; guards against duplicates
invite_friends_email_sent_at    timestamptz           -- set after invite-friends reminder sent; guards against duplicates
email_confirmed                 boolean DEFAULT false -- synced from auth.users.email_confirmed_at via DB trigger
book_limit_email_sent_at        timestamptz           -- set after book-limit nudge email sent (at 9 or 10 books, free tier only)
last_active_at                  timestamptz           -- updated once/day by proxy.ts (drives weekly friend digest "inactive 7d" rule)
weekly_digest_sent_at           timestamptz           -- guards weekly friend activity digest (re-send after 6 days)
add_books_reminder_a_sent_at    timestamptz           -- guards Add Books reminder A (14d, <3 books)
add_books_reminder_b_sent_at    timestamptz           -- guards Add Books reminder B (30d, <5 books)
invite_reminder_a_sent_at       timestamptz           -- guards Invite follow-up A (10d, <2 friends) — separate from invite_friends_email_sent_at
invite_reminder_b_sent_at       timestamptz           -- guards Invite follow-up B (21d, <2 friends)
last_tip_email_sent_at          timestamptz           -- timestamp of last monthly tip email
last_tip_number                 int DEFAULT 0         -- which tip (1..6) was last sent, for rotation
marketing_emails_enabled        boolean DEFAULT true  -- master opt-out for all 5 lifecycle/marketing crons
upgrade_reminder_sent_at        timestamptz           -- guards the one-time upgrade reminder (90d after hitting the 10-book limit)
```

### `books`
```sql
id          uuid    PRIMARY KEY DEFAULT gen_random_uuid()
user_id     uuid    NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
title       text    NOT NULL
author      text    NOT NULL
isbn        text
cover_url   text
status      text    NOT NULL DEFAULT 'available'  -- 'available' | 'lent_out'
created_at  timestamptz DEFAULT now()
```

### `friendships`
```sql
id             uuid  PRIMARY KEY DEFAULT gen_random_uuid()
requester_id   uuid  NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
addressee_id   uuid  NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
status         text  NOT NULL DEFAULT 'pending'  -- 'pending' | 'accepted' | 'declined'
created_at     timestamptz DEFAULT now()
UNIQUE(requester_id, addressee_id)
```

### `loans`
```sql
id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid()
book_id               uuid        NOT NULL REFERENCES books(id) ON DELETE CASCADE
lender_id             uuid        NOT NULL REFERENCES profiles(id)
borrower_id           uuid        NOT NULL REFERENCES profiles(id)
loaned_at             timestamptz DEFAULT now()
returned_at           timestamptz   -- set when workflow_status = 'completed'
due_date              timestamptz   -- set when borrower confirms receipt
handoff_confirmed_at  timestamptz
received_confirmed_at timestamptz
return_initiated_at   timestamptz
return_confirmed_at   timestamptz
workflow_status       text        NOT NULL DEFAULT 'pending_handoff'
approved_days         int           -- set at approval time
overdue_email_sent_at timestamptz
```

Run `supabase/add-lending-workflow.sql` in the Supabase SQL Editor to add these columns.

### `loan_extensions`
```sql
id             uuid        PRIMARY KEY DEFAULT gen_random_uuid()
loan_id        uuid        NOT NULL REFERENCES loans(id) ON DELETE CASCADE
requested_by   uuid        NOT NULL REFERENCES profiles(id)
requested_days int         NOT NULL
status         text        NOT NULL DEFAULT 'pending'  -- 'pending' | 'approved' | 'declined'
requester_note text
owner_note     text
created_at     timestamptz DEFAULT now()
responded_at   timestamptz
```

### `loan_recalls`
```sql
id           uuid        PRIMARY KEY DEFAULT gen_random_uuid()
loan_id      uuid        NOT NULL REFERENCES loans(id) ON DELETE CASCADE
requested_by uuid        NOT NULL REFERENCES profiles(id)
reason       text
status       text        NOT NULL DEFAULT 'pending'  -- 'pending' | 'acknowledged'
created_at   timestamptz DEFAULT now()
```

### `reading_progress`
```sql
id               uuid        PRIMARY KEY DEFAULT gen_random_uuid()
user_id          uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
book_id          uuid        NOT NULL REFERENCES books(id) ON DELETE CASCADE
status           text        NOT NULL DEFAULT 'reading'  -- 'reading' | 'finished'
progress_percent int         DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100)
rating           int         CHECK (rating >= 1 AND rating <= 5)
review           text
started_at       timestamptz DEFAULT now()
finished_at      timestamptz
created_at       timestamptz DEFAULT now()
updated_at       timestamptz DEFAULT now()
UNIQUE(user_id, book_id)
```

### `reading_ai_books`
```sql
id            uuid        PRIMARY KEY DEFAULT gen_random_uuid()
user_id       uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
book_id       uuid        NOT NULL REFERENCES books(id) ON DELETE CASCADE
status        text        NOT NULL DEFAULT 'pending'  -- 'pending' | 'generating' | 'active' | 'completed'
added_at      timestamptz DEFAULT now()
started_at    timestamptz
completed_at  timestamptz
UNIQUE(user_id, book_id)
```

### `reading_ai_insights`
```sql
id           uuid        PRIMARY KEY DEFAULT gen_random_uuid()
reading_id   uuid        NOT NULL REFERENCES reading_ai_books(id) ON DELETE CASCADE
user_id      uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
book_id      uuid        NOT NULL REFERENCES books(id) ON DELETE CASCADE
position     int         NOT NULL
title        text        NOT NULL
insight      text        NOT NULL
extract      text        NOT NULL
delivered_at timestamptz           -- null = not yet delivered by cron
read_at      timestamptz           -- null = unread by user
created_at   timestamptz DEFAULT now()
```

## Coding conventions

- **Always use TypeScript** — no `any` types unless absolutely necessary
- **Server Actions over API routes** — use Next.js server actions for all data mutations
- **Supabase server client** — always use the server-side Supabase client in server components and actions (never the browser client for sensitive operations)
- **Row Level Security (RLS)** — all tables must have RLS enabled in Supabase; users can only read/write their own data
- **Error handling** — all server actions return `{ data, error }` — never throw, always return
- **Component naming** — PascalCase for components, camelCase for functions and variables
- **File naming** — kebab-case for files (e.g. `add-book-form.tsx`)
- **Co-location** — keep components close to the page that uses them; only move to `/components` if used in 2+ places
- **Translations — ALWAYS add to all three files simultaneously** — every new UI string must be added to `messages/en.json`, `messages/ro.json`, AND `messages/ru.json` at the same time. Never add a key to only one file. JSON does not support comments, so this rule lives here. Namespaces: `auth` (login/signup), `books`, `friends`, `messages`, `loans`, `profile`, `notifications`, `nav`, `common`, `landing` (landing page + public profile page).

## Auth conventions

- Supabase Auth handles sign up, login, and session management
- Protected routes live under `/app/(dashboard)` and check for a session in the layout
- The current user is accessed via `supabase.auth.getUser()` — never trust the client-side session for server operations
- After sign up, a `profiles` row is created automatically via a Supabase database trigger
- **Login and signup go through route handlers, not Server Actions** — the forms `fetch('/api/auth/login' | '/api/auth/signup')`, which call `login()` / `signup()` from `app/(auth)/actions.ts`. Server Action IDs change on every deploy; a page cached from an older deploy (common with the PWA service worker) posting to a missing action makes Next.js silently hard-reload the page — the form resets with no error (seen in a PostHog recording: a visitor could not sign up). `login()` returns `{ error, redirectTo }` and the page does `window.location.assign(redirectTo)`. Both forms show `common.somethingWentWrong` on any failure; signup keeps a name/email draft in `sessionStorage` (never the password). Use the same pattern for any other public, unauthenticated form.

### Forgot password flow
1. User clicks "Forgot password?" on the login page → `/forgot-password`
2. They enter their email; the page calls `supabase.auth.resetPasswordForEmail(email, { redirectTo: 'https://bookshelf.name/reset-password' })` using the **browser client** (`lib/supabase.ts`)
3. Always shows success message regardless of whether the email exists (security)
4. Supabase emails a magic link → user clicks it → lands on `/reset-password` with a recovery token in the URL hash
5. The browser Supabase client picks up the token automatically; the page calls `supabase.auth.updateUser({ password })` to set the new password
6. On success: shows a toast and redirects to `/books`

**Supabase dashboard setup (one-time):**
- Authentication → URL Configuration → Add `https://bookshelf.name/reset-password` to allowed redirect URLs
- Authentication → Email Templates → Reset Password: confirm the `{{ .ConfirmationURL }}` variable is present (default template is fine)

**Files:**
- `app/(auth)/forgot-password/page.tsx` — email form, calls resetPasswordForEmail
- `app/(auth)/reset-password/page.tsx` — new password form, calls updateUser

### Change password (logged in)
Logged-in users change their password from the **Password** section on `/profile` (below Notifications). Separate from the forgot/reset flow — no email round-trip.

1. User enters current password, new password, and confirm new password
2. Client validates: new password ≥ 8 chars and matches confirm (else a sonner toast)
3. Calls the `changePassword(currentPassword, newPassword)` server action (`profile/actions.ts`)
4. The action **verifies the current password** by re-authenticating: `supabase.auth.signInWithPassword({ email: user.email, password: currentPassword })` — Supabase has no dedicated verify-password endpoint. On failure returns `{ error: 'wrong_current_password' }`
5. Re-auth issues a fresh session for the same user (harmless / expected). Then calls `supabase.auth.updateUser({ password: newPassword })`
6. Returns the standard `{ error }` shape — error codes `wrong_current_password`, `password_too_short` are mapped to localized toasts client-side; on success the fields clear and a "Password changed" toast shows

No DB migration — Supabase Auth stores the password.

**Files:**
- `app/(dashboard)/profile/password-section.tsx` — client form (3 password inputs)
- `app/(dashboard)/profile/actions.ts` — `changePassword()` server action
- `app/(dashboard)/profile/page.tsx` — renders `<PasswordSection />` below Notifications
- i18n keys in the `profile` namespace of `messages/{en,ro,ru}.json`: `passwordSection`, `currentPassword`, `newPasswordLabel`, `confirmPasswordLabel`, `changePassword`, `passwordChanged`, `wrongCurrentPassword`, `passwordTooShort`, `passwordMismatch`

## Subscription system

### Plans
| Plan | Price | Stripe Price ID env var |
|------|-------|------------------------|
| Free | $0 / forever | — |
| Monthly | $1/month | `STRIPE_MONTHLY_PRICE_ID` |
| Annual | $10/year | `STRIPE_ANNUAL_PRICE_ID` |

**Free tier:** permanent, full access to all features, limited to 10 books in library. No trial expiry.

### How it works
1. On signup, the DB trigger sets `trial_ends_at = now() + 14 days` and `subscription_status = 'trialing'` (kept for DB compat but no longer used for access control)
2. All users with `subscription_status != 'active'` are on the free tier — full access, 10-book limit
3. Book limit enforced in `addBook()` and `addBookForce()` server actions — returns `{ error: 'book_limit_reached' }` when count ≥ 10
4. UI shows a modal "You've reached your free shelf limit" with an upgrade CTA
5. Free users see a book usage indicator on the books page (at 8+ books) and a progress bar on the profile page
6. User upgrades via Stripe Checkout → `subscription_status → 'active'` → unlimited books
7. `trial_ends_at` is no longer used for access control. Expired trial users had it set to `2099-01-01` via `supabase/free-tier-migration.sql`

### Access control (dashboard layout)
No redirect to `/subscribe`. All authenticated users can access the dashboard. Book limit only enforced at insert time.

### Files
- `lib/stripe.ts` — Stripe server client (API version `2026-05-27.dahlia`)
- `app/subscribe/page.tsx` — Upgrade page (reached from book limit modal). Two plan cards (Monthly / Annual).
- `app/api/stripe/checkout/route.ts` — `POST { priceId }` → creates Stripe Checkout session → returns `{ url }`
- `app/api/stripe/webhook/route.ts` — handles `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`

### Stripe setup (one-time)
1. Create two products in the Stripe dashboard with recurring prices ($1/month and $10/year)
2. Copy the price IDs into env vars
3. Create a webhook endpoint pointing to `https://bookshelf.name/api/stripe/webhook`
4. Subscribe to events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
5. Copy the webhook signing secret into `STRIPE_WEBHOOK_SECRET`

### Webhook note
`current_period_end` moved to `subscription.items.data[0].current_period_end` in Stripe API v2026 (was previously on the top-level subscription object).

### Database fields (profiles table)
Run `supabase/add-subscription-fields.sql`:
- `trial_ends_at` — timestamptz, set by trigger on signup
- `stripe_customer_id` — text
- `stripe_subscription_id` — text
- `subscription_status` — text DEFAULT 'trialing' (`trialing` | `active` | `canceled` | `past_due`)
- `subscription_plan` — text (`monthly` | `annual` | null)
- `subscription_ends_at` — timestamptz (current billing period end)

## Features

### Add book button
The "Add a book ⌄" button on `/books` opens a dropdown with two options:
- **Add manually** (pencil icon) — navigates to `/books/add`
- **Add with AI** (camera icon, dark background) — opens the photo/AI scan modal

**File:** `app/(dashboard)/books/photo-button.tsx` — exports `AddBookButton`, owns both the dropdown state and the photo modal open/close state. No new dependencies — uses lucide-react icons and an inline click-outside handler.

### Add book by photo (AI scan)
Allows users to scan a book cover (and optionally the back cover/verso) to extract book details with Claude.

**Flow:**
1. User clicks "Add a book" → "Add with AI"
2. Modal shows two slots side by side: **Front cover** (required) and **Back cover (optional)**
3. Each slot has "Take photo" (rear camera) + "Upload" buttons; back cover shows a ✕ to remove once added
4. Both images are resized client-side to max 1024px (canvas + `toBlob`) before upload
5. `POST /api/extract-book` sends `coverImage` (required) + `versoImage` (optional) as multipart
6. On success: navigates to `/books/add?title=...&author=...` with pre-filled form
7. On failure: toast "Couldn't read the cover, please fill in manually" + opens empty form

**Files:**
- `app/api/extract-book/route.ts` — receives multipart `coverImage` + optional `versoImage`, calls Anthropic, returns JSON
- `app/(dashboard)/books/photo-modal.tsx` — two-slot dialog UI, resizes both images, handles navigation
- `app/(dashboard)/books/photo-button.tsx` — owns the photo modal open/close state
- `app/(dashboard)/books/add/add-book-form.tsx` — form client component, reads `useSearchParams()` for pre-fill

**AI model:** `claude-opus-4-5` via `@anthropic-ai/sdk`

**Single cover prompt:** extracts title, author, ISBN, publisher, year, category, language, description from Claude's knowledge.

**Dual cover prompt (front + verso):** extracts same fields but with enhanced context:
- ISBN from barcode on back cover (more reliable than front)
- Description from back cover blurb (up to 100 words, in the book's language)
- Category inferred from the blurb text (more accurate than cover alone)
- Language detected from both covers

**Error handling:** JSON parse failures and API errors both fall through to an empty form with a sonner toast.

### ISBN barcode scan
Third option in the "Add a book" dropdown (My Books and Wishlist): **Scan barcode** (`ScanBarcode` icon). Opens `ScanModal` (`app/(dashboard)/books/scan-modal.tsx`), mounted by the parent only while open.

**Flow:**
1. Rear camera via `getUserMedia` (`facingMode: environment`), live preview with an aiming box; a frame is decoded every 250 ms (EAN-13 only)
2. **Decoder:** native `BarcodeDetector` when it supports `ean_13` (Android Chrome); otherwise the `barcode-detector/ponyfill` (zxing-wasm) — needed for iPhone Safari/Firefox. Loaded with a dynamic import, so it's a separate chunk
3. A detected code is validated with `lib/isbn.ts` (`normalizeIsbn`, `isValidIsbn` — ISBN-10 or 978/979 ISBN-13 with check digit), phone vibrates, camera stops
4. `GET /api/isbn-lookup?isbn=` → on `found`, navigates to the add form (`/books/add` or `/wishlist/add`) with the fields as query params (same prefill mechanism as the AI photo scan); toast suggests Fill with AI for anything missing
5. **Not found** (common for Romanian/Russian editions): the modal shows "Take a cover photo (AI)" — closes the scanner and opens the existing `PhotoModal` (`onSwitchToPhoto`) — or "Continue manually" (add form with just the ISBN)
6. Camera denied/unavailable → amber message; a manual ISBN input + "Look up" is always shown below the camera

**Lookup route** (`app/api/isbn-lookup/route.ts`, auth-gated, 6 s timeout per call, all in parallel):
- **Open Library** `api/books?jscmd=data` → title(+subtitle), authors, publisher, date, cover (`cover.large`)
- **Open Library edition** `isbn/{isbn}.json` → language (MARC code → `lib/languages.ts` name); author via the work record when the data view has none
- **Google Books** `volumes?q=isbn:` → description (HTML stripped, ≤1500 chars), language (ISO 639-1), categories mapped to our `CATEGORIES` by keyword rules (`CATEGORY_RULES`). **Keyless requests share a global daily quota and often return 429** — set `GOOGLE_BOOKS_API_KEY` (free, Google Cloud → Books API) for reliable results; without it Google is simply skipped
- Open Library wins for title/author/publisher/cover; Google fills description/category; returns `{ found: false, isbn }` when no title anywhere

**Self-hosted decoder `.wasm`:** `scripts/copy-zxing-wasm.mjs` copies `zxing-wasm/reader/zxing_reader.wasm` (~0.9 MB) to `public/noprecache/zxing/` (gitignored) via the `predev` / `prebuild` npm scripts; the ponyfill's `locateFile` points there instead of the jsDelivr CDN. `public/noprecache/` is excluded from the PWA precache by next-pwa, so the file is only downloaded when someone opens the scanner.

**i18n:** `books.scan*` keys in en/ro/ru (the Wishlist menu reads its two labels from `books` too).

### Cover photo from scan
When a book is added via photo scan, the front cover image is uploaded as the book's cover:
- Server receives the front cover (already resized to 1024px by the client)
- `sharp` resizes it to max 400px wide on the server
- Uploaded to Supabase Storage bucket `book-covers` under `{userId}/{timestamp}.jpg`
- Public URL saved to `cover_url` field and pre-filled in the add form
- The verso image is never used as the cover — only for data extraction
- Upload uses `supabaseAdmin` (service role) so no storage write policies are needed

**Storage bucket:** `book-covers` — public bucket. Run `supabase/create-book-covers-bucket.sql` in the SQL editor to create it.

### Duplicate detection
Before any book is saved (`addBook` server action), a case-insensitive check queries for an existing book with the same `title` AND `author` for the current user. If found:
- Server action returns `{ duplicate: true }` instead of inserting
- The add form detects this and shows a dialog: "You already have this book on your shelf"
- "Add anyway" calls `addBookForce()` which skips the check and inserts directly
- "Cancel" dismisses the dialog and returns to the form

### Share my shelf
A "Share my shelf" button (ghost style, `Share2` icon) sits next to "Add a book" in the top-right of `/books`. Icon-only on mobile, icon + text on desktop.

**Flow:**
1. Click → check if `profile.username` is set
2. **No username** → "Set up your public profile first" modal: username input with 500ms debounced availability check (same regex/API as profile page), "Save & continue" calls `updateUsername()`, then advances to the share modal
3. **Username exists** → Share modal directly

**Share modal:**
- Preview card: `[Name]'s BookShelf` / `bookshelf.name/[username]` / book count
- If `profile_visibility === 'private'`: amber warning + "Make public & share" button (calls `updateProfileVisibility('public_full')`, updates local state immediately)
- Copy link button: copies `https://bookshelf.name/[username]`, shows "Copied!" for 2s
- Facebook button (`#1877F2`): opens `https://www.facebook.com/sharer/sharer.php?u=<encoded-url>` in new tab
- LinkedIn button (`#0A66C2`): opens `https://www.linkedin.com/sharing/share-offsite/?url=<encoded-url>` in new tab
- Share buttons only shown when visibility is public (private → show make-public CTA instead)

**Files:**
- `app/(dashboard)/books/share-shelf-button.tsx` — self-contained client component with both modals
- `app/(dashboard)/books/page.tsx` — fetches `profiles.username, profile_visibility, name`; renders `<ShareShelfButton>` next to `<AddBookButton>`

### Book list actions
Each row in the book list shows: status badge, **View** button (navigates to detail page), and **⋯** button. The ⋯ dropdown contains:
- **Lend** — disabled/grayed when `status === 'lent_out'`
- **Edit** — opens edit dialog inline
- **Delete** — red text, disabled while deleting

Implemented as a `BookMenu` component inside `book-list.tsx` using a local `open` state and a click-outside `useEffect`. No external dropdown library.

### Book detail page
Route: `/books/[id]` — dedicated page for a single book.

Shows:
- Large cover image (if available) alongside title, author, status badge
- If lent out: borrower name and date lent
- Publisher, year, ISBN in a metadata grid
- Full description
- Edit (opens dialog) and Delete buttons

**Files:** `app/(dashboard)/books/[id]/page.tsx` (server), `app/(dashboard)/books/[id]/book-detail-actions.tsx` (client — edit dialog + delete)

### Profile page
Route: `/profile` — account info and subscription management.

**Sections:**
1. **Account** — avatar circle (initials), name, email, Edit name button (dialog, calls `updateName` server action)
2. **Subscription status** — one of two states (keyed on `subscription_status === 'active'`):
   - **Free plan** (green "Active" badge): book usage progress bar (`N/10`, amber when at the limit), "Upgrade for unlimited" button (scrolls to plans section)
   - **Paid** (green "Active" badge): plan name (Monthly/Annual), next billing date, amount, "Manage subscription →" button (calls `/api/stripe/portal` → redirects to Stripe Customer Portal)
   - (Legacy `freeTrial` / `trialExpiredMessage` keys still exist in `messages/*.json` but are no longer rendered.)
3. **Plans** — two cards (Monthly $1/mo, Annual $10/yr with "Best value" badge), both "Get unlimited". Subscribe buttons call `/api/stripe/checkout`. Buttons are disabled while subscribed; the current plan shows "Current plan".
4. **Password** — change password form (see "Change password (logged in)" under Auth conventions)

The page also renders Public Profile / username, Location, Language, and Notifications (push switch + email toggles) sections (each documented in its own feature section).

**Files:**
- `app/(dashboard)/profile/page.tsx` — server component, fetches full profile + passes price IDs from server env
- `app/(dashboard)/profile/profile-client.tsx` — all interactive UI
- `app/(dashboard)/profile/actions.ts` — `updateName()` server action
- `app/api/stripe/portal/route.ts` — POST → creates Stripe billing portal session → returns `{ url }`

**Nav:** Avatar in the top-right nav is now a dropdown with "Profile" and "Sign out" (click-outside to close).

### Public profile & username
Users can set a username and choose a visibility level to share their profile publicly.

**Database fields** (run `supabase/add-username-visibility.sql`):
- `username` — text UNIQUE, nullable, format `^[a-z0-9-]{3,30}$`, indexed
- `profile_visibility` — text DEFAULT `'private'` (`'private'` | `'public_minimal'` | `'public_full'`)

**Profile page — Public Profile section** (`username-section.tsx`):
- Username input with 500ms debounced availability check via `GET /api/username/check`
- Live indicator: spinner while checking, green ✓ if available, red ✗ if taken/invalid
- Once saved: shows `bookshelf.name/[username]` with copy and open buttons
- Visibility selector — three radio-style cards (auto-save on click, no separate button):
  - **Private** (lock icon) — no public page, 404 if visited
  - **Public minimal** (eye icon) — shows name, avatar, book count only
  - **Public full** (library icon) — shows name, avatar, full book list with covers and status

**Public profile page** (`app/[username]/page.tsx`):
- Outside `(dashboard)`, no auth required
- Fetches profile + books via `supabaseAdmin` (bypasses RLS)
- `private` → `notFound()` (404)
- `public_minimal` → name, avatar initials, book count sentence
- `public_full` → same 2-col card / list layout as friend shelf page
- Page title: `[Name]'s BookShelf`
- Footer: "Powered by BookShelf"
- Route catches any single-segment path not matched by a specific route

**Files:**
- `supabase/add-username-visibility.sql` — migration
- `app/(dashboard)/profile/username-section.tsx` — client component
- `app/(dashboard)/profile/actions.ts` — `updateUsername()`, `updateProfileVisibility()`
- `app/api/username/check/route.ts` — availability check endpoint
- `app/[username]/page.tsx` — public profile page

### Friend's book detail
Route: `/friends/[id]/books/[bookId]` — full detail view of a single book from a friend's shelf.

Verifies accepted friendship first (same check as `/friends/[id]`). Fetches profile + book via `supabaseAdmin` in parallel. Shows: large cover, title/author, status badge, "Currently lent out" note if lent, "Request to borrow" BorrowButton if available, metadata grid (publisher, year, ISBN, language, category), description. Back link: "← Back to {name}'s shelf".

**File:** `app/(dashboard)/friends/[id]/books/[bookId]/page.tsx`

### Friend's bookshelf
Route: `/friends/[id]` — read-only view of an accepted friend's book collection.

**Access control:** Verifies an accepted friendship row exists before rendering. Returns 404 if not friends or friendship is pending/declined. The existing RLS policy on `books` already allows accepted friends to read each other's books.

**Layout:**
- Header: avatar circle (initials), friend's name, "Member since" date
- Book count subtitle
- Responsive list: 2-column card grid on mobile (`grid grid-cols-2`), horizontal list rows on desktop (`sm:block sm:divide-y`)
- Each book: cover image or 📖 placeholder, title, author, status badge
- "Request to borrow" button on available books — shows a "Coming soon" toast (borrow requests not yet built)

**Friends list:** Accepted friend rows now have:
- Name + avatar wrapped in a `<Link href="/friends/[id]">` (hover effect)
- "View shelf" text link next to each accepted friend

**Files:**
- `app/(dashboard)/friends/[id]/page.tsx` — server component, friendship check + profile + books fetch
- `app/(dashboard)/friends/[id]/borrow-button.tsx` — client component for the "Request to borrow" toast
- `app/(dashboard)/friends/friend-list.tsx` — updated to add links

### Landing page
Route: `/` — public marketing page, no auth required. Replaces the old redirect to `/books`. Fully multilingual (EN/RO/RU).

**Cache strategy (ISR):** `export const revalidate = 300` at the top of `app/page.tsx` — Next.js regenerates the page in the background every 5 minutes as a safety net. Additionally, `addBook()` and `addBookForce()` server actions call `revalidatePath('/')` after a successful insert, so the landing page is invalidated immediately whenever any user adds a book. The two approaches complement each other: on-demand revalidation for instant freshness, time-based revalidation as a fallback.

**Sections (in order):**
1. **Nav** — "BookShelf" logo left; center links: Books (#recent-books), Features, How it works, Install, Pricing; "Log in" + "Start for free" right. If user is already logged in, shows "Go to my shelf" instead.
2. **Hero** — badge, headline, subheadline, two CTAs ("Start for free" dark primary, "See how it works" ghost scrolls to `#how-it-works`).
3. **Recently Added Books** — only shown if ≥ 3 books with a cover exist. Fetches up to 1000 most recent books from **all** users regardless of `profile_visibility` via `supabaseAdmin` (bypasses RLS). Shows only cover image, title, category pill, and availability badge — **no author, no owner name, no link to owner** (privacy preserved). Client component (`app/recently-added-client.tsx`) handles category filtering: pills for categories with ≥ 5 books, sorted by count descending, horizontally scrollable on mobile. "All (N)" pill shows total count. Selecting a category shows up to 10 most recent books in it; if a category has < 10 books (but ≥ 5), all are shown. No pills shown if no category has ≥ 5 books.
4. **Features** — 3-column grid (stacked mobile): Add your library (AI scan), Lend to friends (track loans), Always with you (PWA).
4. **How it works** (`id="how-it-works"`) — Three-column layout on desktop (`lg:grid-cols-3`), stacked on mobile. Each column in a stone-100 card. Sub-section 1 "Build your library" (BookOpen icon): 4 steps — Create account, Add books, Organise by category, Share your shelf. Sub-section 2 "Lend & borrow with friends" (ArrowLeftRight icon): 5 steps — Add friends, Browse their shelves, Request to borrow, Coordinate the handoff, Return smoothly. Sub-section 3 "Buy & sell with friends" (Tag icon): 4 steps — Mark books for sale, Friends see your listing, Send a buy request, Transfer the book. Driven by `LIBRARY_STEP_KEYS`, `LEND_STEP_KEYS`, and `BUY_SELL_STEP_KEYS` arrays in `page.tsx`; each key maps to `s_${key}_title` and `s_${key}_desc` translation keys in the `landing` namespace.
5. **Pricing** — 3 cards: Free ($0 forever, up to 10 books, no credit card), Monthly ($1/mo, unlimited books), Annual ($10/yr, unlimited, "Best value" badge). All CTAs link to `/signup`.
6. **Footer** — "BookShelf" branding, links (Log in, Sign up, bookshelf.name), `© {year} BookShelf` (dynamic, never hardcoded).

**Files:**
- `app/page.tsx` — server component, checks Supabase session to conditionally show "Go to my shelf" vs sign-up buttons. Features grid (12 cards) and steps array built dynamically from translation keys. Should be kept in sync when new features are added.
- `app/recently-added-client.tsx` — client component for Recently Added Books section; handles category filter pills and book display
- `app/landing-nav.tsx` — `'use client'` component. Includes EN/RO/RU language switcher (pill buttons). Accepts `currentLocale` prop from `page.tsx` (via `getLocale()`). Calls `setLocale()` server action on language change.
- `app/landing-actions.ts` — `setLocale(lang)` server action: sets `NEXT_LOCALE` cookie, also saves `ui_language` to DB if user is logged in. Works without authentication (cookie-only fallback).

**Language switcher behavior:** Always sets `NEXT_LOCALE` cookie. If user is logged in, also saves to their `profiles.ui_language`. `router.refresh()` triggers re-render with new locale.

### All Friends' Bookshelves
Route: `/friends/shelf` — combined view of every book owned by all accepted friends.

**Tab strip** (`friends-tabs.tsx`): appears at the top of both `/friends` and `/friends/shelf`, styled as pill tabs (active = `bg-stone-100`). Server component, receives `active: 'friends' | 'shelf'` prop.

**Data flow (server component `shelf/page.tsx`):**
1. Fetch accepted friends via `getFriends()`
2. Query `books` with `.in('user_id', friendIds)` — RLS allows reading friends' books
3. Group books by dedup key: `isbn:<value>` if ISBN present, else `title:<normalized>|<author_normalized>` (lowercase + trimmed)
4. A group with 2+ copies means multiple friends own the same book
5. Pass `BookGroup[]` to `ShelfClient`

**`ShelfClient` (client component `shelf/shelf-client.tsx`):**
- Search bar: filters by title or author (case-insensitive)
- Sort dropdown: Recently added (default) | Title A–Z | Most popular (most copies first)
- For single-owner book: avatar + name + status badge inline
- For multi-owner book: stacked avatars (max 3 shown) + "X friends have this" toggle button → expands to list each friend with their own status badge

**Types** (exported from `shelf-client.tsx`): `FriendInfo`, `BookCopy`, `BookGroup`

**Empty states:**
- No accepted friends → "Add friends to see their books here"
- Friends exist but no books → "Your friends haven't added any books yet"
- No search matches → "No books match your search"

**Files:**
- `app/(dashboard)/friends/friends-tabs.tsx` — shared tab strip
- `app/(dashboard)/friends/shelf/page.tsx` — server component (data fetch + grouping)
- `app/(dashboard)/friends/shelf/shelf-client.tsx` — client component (search, sort, render)
- `app/(dashboard)/friends/page.tsx` — updated to include FriendsTabs

### People you may know (friend suggestions)
A "People you may know" section appears at the bottom of `/friends` (below the friends list) when there is at least 1 suggestion. Hidden entirely when empty.

**Algorithm (`getFriendSuggestions` in `lib/db/friends.ts`):**
1. Fetch all my friendships (any status) → build exclusion set (myself + anyone I've ever connected with) + accepted friend list
2. Fetch all accepted friendships of my accepted friends via `supabaseAdmin` (bypasses RLS which only allows users to see their own friendships)
3. For each friendship row, if one side is my friend and the other is not excluded → increment mutual count for the other person
4. Sort by mutual count desc, take top 10, join with profiles

**Display (`suggestions-client.tsx`):**
- Responsive grid: `grid-cols-2 sm:grid-cols-3`
- Each card: avatar, name, country flag+name, "N mutual friend(s)", "Add friend" button
- After clicking "Add friend": button immediately switches to "Pending" (disabled) — tracked via local `pendingIds` Set
- Calls existing `sendFriendRequest()` server action

**Files:**
- `lib/db/friends.ts` → `getFriendSuggestions(userId)` + exported `FriendSuggestion` type
- `app/(dashboard)/friends/suggestions-client.tsx` — card grid client component
- `app/(dashboard)/friends/page.tsx` — fetches suggestions in parallel with friends, renders section

**Translation keys added to `friends` namespace:** `peopleYouMayKnow`, `mutualFriends` (ICU plural)

### In-app notifications
Users receive notifications for friend activity. A bell icon in the nav shows the unread count and opens a dropdown panel.

**Database table: `notifications`** (run `supabase/add-notifications.sql`):
```sql
id         uuid        PRIMARY KEY DEFAULT gen_random_uuid()
user_id    uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
type       text        NOT NULL  -- 'friend_request' | 'friend_accepted' | 'friend_new_book'
actor_id   uuid        REFERENCES profiles(id)   -- who triggered it
book_id    uuid        REFERENCES books(id)       -- nullable, only for friend_new_book
read       boolean     DEFAULT false
created_at timestamptz DEFAULT now()
```

**Triggers (automatic, no app code needed):**
| Trigger | Event | Recipient | Type |
|---------|-------|-----------|------|
| `on_friend_request` | INSERT friendships (status=pending) | addressee_id | `friend_request` |
| `on_friend_accepted` | UPDATE friendships (pending→accepted) | requester_id | `friend_accepted` |
| `on_new_book` | INSERT books | all accepted friends of book owner | `friend_new_book` |
| `on_new_message` | INSERT messages | receiver_id | `new_message` — skips borrow_request JSON; upserts (bumps created_at if unread notification from same actor already exists) |

**Nav bell** (`app/(dashboard)/notifications-bell.tsx`):
- Polls `GET /api/notifications` every 60 seconds + on mount
- Red badge shows unread count (capped at "9+")
- Dropdown (320px, max-h 384px scrollable): avatar, message text, time ago, unread dot + amber highlight
- Clicking a notification: marks read (optimistic), navigates to `/friends` or `/friends/[actorId]` for new books
- "Mark all as read" button clears all unread

**API route** (`app/api/notifications/route.ts`):
- `GET` — returns last 20 notifications with joined actor (name, avatar_url) and book (title)
- `PATCH { id }` — marks single notification read
- `PATCH { all: true }` — marks all as read

**Files:**
- `supabase/add-notifications.sql` — table + RLS + 3 trigger functions
- `app/api/notifications/route.ts` — GET + PATCH
- `app/(dashboard)/notifications-bell.tsx` — bell icon + dropdown client component
- `app/(dashboard)/nav.tsx` — imports NotificationsBell, placed between nav links and account menu

### Public profile CTA
At the bottom of every public profile page (`app/[username]/page.tsx`), above the "Powered by BookShelf" footer, there is a subtle CTA card:
- Heading: "Discover your own bookshelf"
- Subtext: "Track your books, connect with friends, and lend your favourites."
- Button: "Try BookShelf free" → `https://bookshelf.name`

### Location (country & city)
Users can set their country and city on their profile.

**Database fields** (run `supabase/add-location.sql`):
- `country` — text, nullable, clean name from `lib/countries.ts`
- `city` — text, nullable, free-text

**Profile page — Location section** (`location-section.tsx`):
- Searchable country dropdown: type to filter the full world country list, click to select, ✕ to clear
- City text input: appears after a country is selected; free-text, placeholder shows the country name
- "Save location" button — disabled until a change is made, success toast on save
- Server action: `updateLocation(country, city)` in `profile/actions.ts`

**Country list** (`lib/countries.ts`):
- Sourced from `country-list` npm package (ISO 3166-1), cleaned up with `OVERRIDES` map for user-friendly names
- Exports `COUNTRIES: string[]` (sorted A–Z) and `COUNTRY_FLAGS: Record<string, string>` (country name → flag emoji via Unicode regional indicators)
- `codeToFlag(code)` — converts ISO alpha-2 code to flag emoji

**Public profile page** (`app/[username]/page.tsx`):
- Shows `City, Country 🏳️` below the book count if either field is set (public_minimal and public_full)
- Uses `MapPin` icon from lucide-react

**Friends list** (`friend-list.tsx`):
- Shows the country flag emoji next to the accepted friend's name if their country is set
- Uses `COUNTRY_FLAGS` from `lib/countries.ts`

### Book language field
Books have an optional `language` field from a fixed list of 21 languages.

**Predefined list** (`lib/languages.ts`): English, Romanian, French, Spanish, German, Italian, Portuguese, Dutch, Russian, Polish, Swedish, Norwegian, Danish, Arabic, Chinese, Japanese, Korean, Hebrew, Turkish, Czech, Hungarian

**Database** (run `supabase/add-language.sql`): `ALTER TABLE books ADD COLUMN IF NOT EXISTS language text`

Language appears in:
- Add book form: dropdown after Category, pre-filled from AI scan
- Edit book dialog: dropdown alongside Category (side-by-side grid)
- AI book scan: Claude detects language from cover text/title/author
- Fill with AI: Claude identifies language from title/author knowledge
- Description generation: always written in the book's language (if known), else English

### Fill with AI (inline — add form)
The manual add book form (`/books/add`) has a "Fill with AI" button inline next to the Title field label. It appears always but is only active (clickable) when the title has ≥ 3 characters. Clicking it calls `POST /api/fill-book-title` with `{ title, author? }`. Claude returns `{ author, isbn, publisher, year, category, language, description, cover_url }`. Only empty fields are filled; already-typed values are never overwritten. Shows a Sparkles icon (Loader2 spinner while loading). Toast feedback: "Fields filled by AI — review before saving", "Couldn't find this book — please fill in manually", or "Add more details to the title for better results". The form uses controlled state (useState `fields` object) to enable programmatic updates.

**Files:**
- `app/api/fill-book-title/route.ts` — POST `{ title, author? }` → calls Claude → returns `{ suggested }` or `{ error: 'not_found' | 'ambiguous' }`

### Fill with AI (book detail — ⋯ menu)
Each book's ⋯ menu has a "Fill with AI" option that uses Claude to look up missing metadata.

**Flow:**
1. Click "Fill with AI" → dialog opens with spinner ("Looking up book details…")
2. `POST /api/fill-book` is called with `{ bookId }`
3. Server fetches book (ownership check), calls Claude with title + author + isbn
4. Response: suggestions for isbn, publisher, year, category, language, description, cover_url
5. Dialog shows each suggested field with:
   - Field label (all caps, small)
   - Current value (strikethrough, muted) if one exists
   - New suggested value (bold)
   - Checkbox: auto-checked if field is currently empty, unchecked if it would override existing data
6. "Apply N fields" button saves only the checked suggestions via `fillBookFields()` server action
7. Book list updates optimistically; no page redirect

**Cover URL strategy:**
- If ISBN is known (from book or from Claude's response): always use OpenLibrary: `https://covers.openlibrary.org/b/isbn/{ISBN}-L.jpg`
- If no ISBN: Claude suggests a URL if confident; null otherwise
- Cover preview renders in the dialog (with `onError` hiding broken images)

**Files:**
- `app/api/fill-book/route.ts` — POST handler, calls Claude, applies OpenLibrary logic
- `app/(dashboard)/books/actions.ts` → `fillBookFields(bookId, fields)` — partial update, no redirect

### AI book scanning — enhanced prompt
`app/api/extract-book/route.ts` now extracts all fields from the cover image:
- title, author, isbn, publisher, year, category, language, description, cover_url
- **Cover priority:** ISBN extracted → OpenLibrary URL; Claude suggests URL for well-known books; uploaded photo as last fallback
- Description written in the book's language (detected from cover), or English
- Language detected from cover text, title, and author name

### Book categories
Books have an optional `category` field chosen from a fixed list of 22 genres.

**Predefined list** (`lib/categories.ts`):
Fiction, Non-Fiction, Science Fiction, Fantasy, Mystery & Thriller, Biography & Memoir, History, Science & Technology, Self-Help & Personal Development, Business & Economics, Philosophy, Psychology, Romance, Children & Young Adult, Travel, Art & Design, Poetry, Religion & Spirituality, Health & Wellness, Cooking, Governance & Politics, School Books

**Database** (run `supabase/add-category.sql`): `ALTER TABLE books ADD COLUMN IF NOT EXISTS category text`

**Category translation:** Category values are **always stored in English** in the database (e.g. `"Fiction"`). Only the display label is translated. Use the `translateCategory(category, t)` helper from `lib/translate-category.ts`, passing a `t` function from `useTranslations('categories')` (client) or `await getTranslations('categories')` (server). Translation keys live in `messages/*/categories` namespace with the English name as the key. This ensures AI auto-assignment and filtering logic work regardless of UI language.

**AI auto-assignment:** The Claude prompt in `app/api/extract-book/route.ts` instructs Claude to pick exactly one category from the list. The category is returned in the JSON response alongside title/author/etc., passed via URL param `?category=...` to the add form, and pre-selected in the dropdown (user can change it).

**Forms:**
- Add book form (`/books/add`): category dropdown with "No category" blank option at top
- Edit book dialog (`book-list.tsx`): same dropdown, pre-filled with existing category
- Server action (`books/actions.ts`): `extractFields()` reads `category` from FormData, saves as null if blank

**Books page filter:** When ≥1 book has a category, a pill filter bar appears above the list. Pills show "All (N)" + one pill per category with count, e.g. "Fiction (3)" (ordered by the canonical CATEGORIES list). Count is shown in muted `text-stone-400` (or `opacity-75` when pill is active). Active pill: `bg-stone-800 text-white`. Clicking active pill deselects (returns to All).

**Category badge:** Shows as a muted `text-xs text-stone-400` line under the author name on:
- My Books list (`book-list.tsx`) — also has category filter pills with counts
- Friend's bookshelf (`/friends/[id]`) — `FriendShelfClient` handles category filter pills with counts (client component, created to enable interactivity on the server-rendered page)
- Public profile (`/[username]`) — `PublicShelf` client component has category filter pills with counts
- Combined shelf (`/friends/shelf`) — also has category filter pills

### Description field
Books now have an optional `description` field (text). Added to:
- `books` table via `supabase/add-description.sql`
- Add book form (pre-filled by photo scan or typed manually)
- Edit book dialog

### Messaging
Users can send direct messages to friends.

**Database table: `messages`** (run `supabase/add-messages-borrow-requests.sql`):
```sql
id          uuid        PRIMARY KEY DEFAULT gen_random_uuid()
sender_id   uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
receiver_id uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
content     text        NOT NULL
read        boolean     DEFAULT false
created_at  timestamptz DEFAULT now()
```
RLS: participant read (sender OR receiver), sender insert, receiver update.

**Page:** `/messages` — two-panel layout (conversation list left, chat right). On mobile: full-screen chat when a conversation is open, back arrow returns to list. The active conversation is tracked via `?with=<userId>` URL param.
- Conversations list shows avatar, name, last message, time ago, unread badge
- Chat shows message bubbles: sent = stone-800 right, received = stone-100 left
- Optimistic send; polls every 10 seconds; marks received messages read on open
- Enter to send (Shift+Enter for newline)

**New message flow:**
- "New message" button (SquarePen icon) sits in the conversation list header — icon only on mobile, icon + text on desktop
- Clicking it opens a modal overlay with a searchable list of all accepted friends
- Friends are fetched server-side in `page.tsx` via `getFriends()`, filtered to `status === 'accepted'`, and passed as a `friends` prop to `MessagesClient`
- Selecting a friend closes the modal and navigates to `?with=<friendId>` — opens an existing conversation if one exists, or starts a new empty chat
- Chat panel header always shows recipient avatar, name, and country flag (if set) — even for brand-new conversations with no messages. Header info is resolved from the `friends` prop first (`FriendForCompose` includes country); falls back to `activeConv` data for conversations with ex-friends who are no longer in the friends list
- Empty conversations state also shows a "Start a conversation" button that opens the same modal
- Modal closes on backdrop click or X button; search is cleared on close

**Nav badge:** "Messages" link shows red badge with unread count, polled every 30s via `/api/nav-counts`.

**API routes:**
- `GET /api/messages?with=<userId>` — fetch conversation messages
- `POST /api/messages` — send `{ receiverId, content }`
- `PATCH /api/messages` — mark read `{ senderId }`
- `GET /api/messages/conversations` — grouped conversation list
- `GET /api/nav-counts` — `{ unreadMessages, pendingRequests }` for nav badges

**Files:**
- `app/(dashboard)/messages/page.tsx` — server wrapper (Suspense for useSearchParams)
- `app/(dashboard)/messages/messages-client.tsx` — full UI client component
- `app/(dashboard)/messages/borrow-card.tsx` — `BorrowRequestCard`, `BorrowResponseCard`, `parseBorrowPayload`

**Borrow message cards:** Borrow-related messages are stored as JSON in `messages.content`. `parseBorrowPayload()` detects them (fast-path: `content.startsWith('{')`). Two card types:
- `type: 'borrow_request'` — shows book cover, title/author, pending badge, Approve/Decline buttons for the owner (hidden if already responded or it's the requester's own view)
- `type: 'borrow_response'` — shows green (approved) or red (declined) outcome card

Owner can approve/reject directly from the chat by clicking the card buttons, which calls `PATCH /api/borrow-requests`. The `respondedRequestIds` set (computed via `useMemo`) tracks which requests already have a response so the action buttons are hidden.

### Borrow requests
Users can request to borrow a specific book from a friend's shelf. Owners can approve or decline.

**Database table: `borrow_requests`** (same migration file):
```sql
id                uuid        PRIMARY KEY DEFAULT gen_random_uuid()
book_id           uuid        NOT NULL REFERENCES books(id) ON DELETE CASCADE
requester_id      uuid        NOT NULL REFERENCES profiles(id)
owner_id          uuid        NOT NULL REFERENCES profiles(id)
status            text        NOT NULL DEFAULT 'pending'  -- 'pending' | 'approved' | 'rejected'
requester_message text        -- optional message from requester
owner_message     text        -- optional message from owner on approve/reject
created_at        timestamptz DEFAULT now()
updated_at        timestamptz DEFAULT now()
```
RLS: participant read, requester insert, owner update.

**Requester flow:**
1. Click "Request to borrow" on any available book on a friend's shelf
2. Modal opens with optional message field
3. POST /api/borrow-requests → creates row + sends notification to owner
4. Success toast

**Owner flow:**
1. Receives `borrow_request` notification (bell) → navigate to `/loans/requests`
2. Nav "Loans" link shows pending count badge
3. `/loans/requests` page: list of pending incoming requests with book cover, requester avatar, optional message
4. Approve → creates loan + sets book to `lent_out` + notifies requester (`borrow_approved`)
5. Decline → updates status + notifies requester (`borrow_rejected`)

**Loans page tabs:** "Lent out" | "Borrowed" | "Requests" — Requests tab shows all sent requests with status badges (Pending/Approved/Declined). Link to `/loans/requests` for incoming.

**Notification types added:** `borrow_request` (→ `/loans/requests`), `borrow_approved` (→ `/loans?tab=requests`), `borrow_rejected` (→ `/loans?tab=requests`), `new_message` (→ `/messages?with={actorId}`)

**API route:** `app/api/borrow-requests/route.ts` — GET pending incoming, POST create, PATCH approve/reject. **POST derives the owner from the book** (`ownerId` from the client is optional and must match), rejects own books and books that are lent out or `sell_only`, and — when requester and owner aren't connected yet (e.g. a request from `/catalog`) — also inserts a pending `friendships` row (requester → owner; the DB trigger notifies the owner); returns `{ request, friendRequestSent }`. The owner email is awaited. Uses `supabaseAdmin` for all DB operations. POST always inserts a `borrow_request` JSON card into `messages`; PATCH always inserts a `borrow_response` JSON card. PATCH with `action = 'approve'` also sends the approval email (requester) + handoff reminder (lender) and a push notification, all inside `after()`.

**Files:**
- `app/(dashboard)/friends/[id]/borrow-button.tsx` — modal with book props (bookId, bookTitle, ownerId)
- `app/(dashboard)/loans/requests/page.tsx` + `requests-client.tsx` — incoming requests UI
- `app/(dashboard)/loans/loan-list.tsx` — updated with Requests tab + `sentRequests` prop
- `app/(dashboard)/loans/page.tsx` — fetches sent requests, passes `defaultTab` from searchParams

### Lending workflow

The loan lifecycle follows a strict 8-status workflow managed via the `workflow_status` field on `loans`.

**Statuses:**
`pending_handoff` → `pending_receipt` → `active` → (`overdue` / `extension_requested` / `recall_requested`) → `pending_return` → `completed`

**Transitions:**
| Action | Actor | From → To |
|--------|-------|-----------|
| Approve borrow request | Lender | — → `pending_handoff` (loan created) |
| confirm_handoff | Lender | `pending_handoff` → `pending_receipt` |
| confirm_receipt | Borrower | `pending_receipt` → `active` (sets `due_date`) |
| Cron runs | System | `active` (past due) → `overdue` |
| Request extension | Borrower | `active`/`overdue` → `extension_requested` |
| Approve extension | Lender | `extension_requested` → `active` (new due_date) |
| Decline extension | Lender | `extension_requested` → `active`/`overdue` |
| Request recall | Lender | `active`/`overdue` → `recall_requested` |
| Acknowledge recall | Borrower | stays `recall_requested` (status updated on recall row) |
| initiate_return | Borrower | `active`/`overdue`/`recall_requested` → `pending_return` |
| confirm_return | Lender | `pending_return` → `completed` |
| deny_return | Lender | `pending_return` → `active`/`overdue` |

**Duration selector:** Borrow request modal shows 7/14/30/60/custom days selector. Stored as `requested_days` on `borrow_requests`. Lender can override when approving (`approved_days`). Due date is set = `received_confirmed_at + approved_days`.

**Loans page UI:**
- Lent out / Borrowed tabs show status badge per loan with contextual action buttons
- Loans sorted: action-needed statuses first (extension_requested, recall_requested, pending_return, etc.)
- Extension modal: borrower picks days (7/14/30/60/custom) + optional note → POST /api/loan-extensions
- Recall modal: lender optionally adds reason → POST /api/loan-recalls
- All mutations call `router.refresh()` after success to re-fetch server data

**API routes:**
- `PATCH /api/loans/workflow` — `{ loanId, action }` — handles all workflow transitions
- `POST /api/loan-extensions` — borrower creates extension request
- `PATCH /api/loan-extensions` — lender approves or declines extension
- `POST /api/loan-recalls` — lender creates recall
- `PATCH /api/loan-recalls` — borrower acknowledges recall
- `GET /api/cron/overdue-loans` — daily cron at 09:00 UTC, sets active loans past due_date to overdue, sends email once

**Cron:** `0 9 * * *` — `overdue_email_sent_at` guards against duplicate emails

**Email notifications (10 templates):**
- `lenderHandoffReminderEmail` — after lender approves borrow request
- `borrowerReceiptConfirmEmail` — after lender confirms handoff
- `loanStartedEmail` — after borrower confirms receipt
- `loanOverdueEmail` — sent by overdue cron (once per loan)
- `extensionRequestEmail` — to lender when borrower requests extension
- `extensionApprovedEmail` — to borrower when lender approves
- `extensionDeclinedEmail` — to borrower when lender declines
- `recallRequestEmail` — to borrower when lender recalls
- `returnInitiatedEmail` — to lender when borrower initiates return
- `returnConfirmedEmail` — to borrower when lender confirms return

**DB migration:** Run `supabase/add-lending-workflow.sql` in the Supabase SQL Editor.

**Files:**
- `supabase/add-lending-workflow.sql` — migration (ALTER TABLE loans, borrow_requests; CREATE TABLE loan_extensions, loan_recalls)
- `app/api/loans/workflow/route.ts` — workflow transitions
- `app/api/loan-extensions/route.ts` — extension CRUD
- `app/api/loan-recalls/route.ts` — recall CRUD
- `app/api/cron/overdue-loans/route.ts` — daily overdue check
- `app/(dashboard)/loans/loan-list.tsx` — fully workflow-aware loan list with modals (all buttons use optimistic UI updates with success toasts)
- `app/(dashboard)/loans/page.tsx` — fetches extensions + recalls, merges with loans
- `app/(dashboard)/friends/[id]/borrow-button.tsx` — duration selector added
- `app/(dashboard)/messages/borrow-card.tsx` — `requested_days` display + `approved_days` input
- `lib/email-templates.ts` — 10 new templates

### System messages in chat

Every workflow action automatically posts a system event message to the messages thread between the lender and borrower.

**Format:** Content is stored in the `messages` table with a `SYSTEM:` prefix (e.g. `SYSTEM:🤝 Alice confirmed handing over "Dune". Please confirm you received it.`).

**Detection:** `content.startsWith('SYSTEM:')` — no separate DB column needed.

**Chat UI rendering** (`messages-client.tsx`): System messages are rendered as a centered pill — `text-xs text-stone-400 bg-stone-100 px-3 py-1 rounded-full` — with no sender avatar. Regular and borrow-card messages are unaffected.

**Conversation list preview** (`formatPreview`): SYSTEM: prefix is stripped and the text is shown as-is in italic muted style.

**No notification triggered:** The DB trigger `notify_new_message()` skips messages starting with `SYSTEM:`. Run `supabase/update-message-notification-trigger.sql` to apply this rule.

**Helper:** `lib/send-system-message.ts` → `sendSystemMessage(senderId, receiverId, text)` — inserts via `supabaseAdmin`, safe to call from any server context.

**12 workflow events that trigger system messages:**

| # | Event | File | Sender → Receiver | Message |
|---|-------|------|-------------------|---------|
| 1 | Borrow request sent | borrow-requests POST | — | (existing borrow_request card, no change) |
| 2 | Request approved | borrow-requests PATCH | lender → borrower | 📚 [Lender] approved your request to borrow "[Book]" for N days |
| 3 | Request declined | borrow-requests PATCH | lender → borrower | ❌ [Lender] declined your request to borrow "[Book]" |
| 4 | Handoff confirmed | loans/workflow confirm_handoff | lender → borrower | 🤝 [Lender] confirmed handing over "[Book]". Please confirm you received it. |
| 5 | Receipt confirmed | loans/workflow confirm_receipt | borrower → lender | ✅ [Borrower] confirmed receiving "[Book]". Loan is active — due back by [date]. |
| 6 | Loan overdue | cron/overdue-loans | lender → borrower | ⏰ "[Book]" was due on [date] and is now overdue. Please return it or request an extension. |
| 7 | Extension requested | loan-extensions POST | borrower → lender | 🔄 [Borrower] is requesting N more days for "[Book]"[. Note: "..."] |
| 8 | Extension approved | loan-extensions PATCH | lender → borrower | ✅ [Lender] approved the extension. New due date: [date]. |
| 9 | Extension declined | loan-extensions PATCH | lender → borrower | ❌ [Lender] declined the extension request. Please return "[Book]" by [date]. |
| 10 | Recall requested | loan-recalls POST | lender → borrower | 📬 [Lender] needs "[Book]" back.[If reason: Reason: "..."] |
| 11 | Return initiated | loans/workflow initiate_return | borrower → lender | 📦 [Borrower] says they've returned "[Book]". Please confirm you received it. |
| 12 | Return confirmed | loans/workflow confirm_return | lender → borrower | 🎉 [Lender] confirmed receiving "[Book]" back. Loan complete! |

### Email notifications
Transactional emails are sent via **Resend** (domain: bookshelf.name, from: noreply@bookshelf.name).

**Always `await` the send inside a `try/catch` in route handlers and server actions** — do the mutation/insert first, then await the email at the end, catching errors so a mail failure never breaks the main flow. Do **not** fire-and-forget (`sendEmail(...).catch(console.error)` without `await`): on Vercel serverless the execution context is frozen the moment the response is returned, so an un-awaited promise is dropped and the email is never actually sent. (This was the cause of support-reply / invitation / sale-request emails silently not arriving.) The app has no `waitUntil`, so `await` is the correct approach; if truly deferred sending is ever needed, use `waitUntil` from `@vercel/functions` instead.

**Files:**
- `lib/email.ts` — `sendEmail({ to, subject, html })` wrapper around the Resend SDK
- `lib/email-templates.ts` — template functions returning `{ subject, html }`:
  - `welcomeEmail(firstName, confirmationUrl)` — EN welcome + email confirmation link, sent on signup
  - `welcomeEmailRo(firstName, confirmationUrl)` — Romanian version
  - `welcomeEmailRu(firstName, confirmationUrl)` — Russian version
  - `friendRequestEmail(senderName)`
  - `friendRequestAcceptedEmail(acceptorName, acceptorUsername)` — to the requester when their friend request is accepted (+ `…Ro` / `…Ru` localized variants). Primary CTA → acceptor's public shelf (`/[username]`, falls back to `/friends` if no username), secondary → `/friends`.
  - `newMessageEmail(senderName, preview)`
  - `borrowRequestEmail(requesterName, bookTitle, message?)`
  - `borrowRequestApprovedEmail(firstName, ownerName, bookTitle)` — sent to requester when owner approves
  - `messageDigestEmail(firstName, conversations[])` — daily digest (see Daily message digest below)
  - `dailyInsightEmail(firstName, bookTitle, bookAuthor, insightTitle, insightText, extract, position, total)` — sent by deliver-insights cron
  - `invitationEmail(inviterName, token)`
  - `lenderHandoffReminderEmail(firstName, borrowerName, bookTitle, approvedDays)` — to lender after approving request
  - `borrowerReceiptConfirmEmail(firstName, lenderName, bookTitle)` — to borrower after lender confirms handoff
  - `loanStartedEmail(firstName, lenderName, bookTitle, dueDate)` — to borrower after confirming receipt
  - `loanOverdueEmail(firstName, bookTitle, lenderName, dueDateStr)` — to borrower from overdue cron
  - `extensionRequestEmail(firstName, borrowerName, bookTitle, days, note?)` — to lender
  - `extensionApprovedEmail(firstName, lenderName, bookTitle, newDueDateStr)` — to borrower
  - `extensionDeclinedEmail(firstName, lenderName, bookTitle)` — to borrower
  - `recallRequestEmail(firstName, lenderName, bookTitle, reason?)` — to borrower
  - `returnInitiatedEmail(firstName, borrowerName, bookTitle)` — to lender
  - `returnConfirmedEmail(firstName, lenderName, bookTitle)` — to borrower
  - **Lifecycle/marketing templates** (take an `EmailLang` param `'en'|'ro'|'ru'`, wrapped by `marketingWrapper()` which adds a "manage preferences" footer link → `/profile`):
    - `weeklyFriendDigestEmail(firstName, books: DigestBook[], lang)` — up to 5 friend books added this week
    - `addBooksReminderAEmail(firstName, categories[], lang)` — 14d nudge with popular-category suggestions
    - `addBooksReminderBEmail(firstName, bookCount, lang)` — 30d nudge
    - `inviteReminderAEmail(firstName, lang)` — 10d invite nudge
    - `inviteReminderBEmail(firstName, username|null, lang)` — 21d invite nudge (CTA → shelf link, falls back to `/profile`)
    - `monthlyTipEmail(firstName, tipNumber, username|null, lang)` — one of `MONTHLY_TIP_COUNT` (6) rotating tips
    - `bookLimitNudgeEmail(firstName, bookCount, lang)` — at 9–10 books (free tier)
    - `upgradeReminderEmail(firstName, bookCount, lang)` — 90 days after hitting the 10-book limit
- Templates use inline HTML/CSS with the BookShelf stone brand (Georgia serif, stone-800 background CTA button, warm grey palette)
- Recipient email fetched via `supabaseAdmin.auth.admin.getUserById(userId)` (only auth.users has email)

**Transactional triggers** (all **awaited** in a `try/catch` — see the "await the send" rule above; never fire-and-forget):

| Event | File | Recipient | Debounce |
|-------|------|-----------|----------|
| Signup (welcome + confirm email) | `app/(auth)/actions.ts` → `signup()` | New user | None — fires once per signup. Confirmation link via `supabaseAdmin.auth.admin.generateLink({ type: 'signup', email, password })`. Language chosen from `NEXT_LOCALE` cookie (EN/RO/RU). |
| Friend request sent | `app/(dashboard)/friends/actions.ts` → `sendFriendRequest()` | Addressee | None |
| Friend request accepted | `app/(dashboard)/friends/actions.ts` → `respondToRequest()` (accept) | Requester | None — localized by requester's `ui_language` (ro/ru/en) |
| Message sent | `app/api/messages/route.ts` → POST | Receiver | Skip if unread `new_message` notification from same sender already exists |
| Borrow request created | `app/api/borrow-requests/route.ts` → POST | Book owner | None |
| Borrow request approved | `app/api/borrow-requests/route.ts` → PATCH (approve) | Requester | None |
| Sale request created | `app/api/sale-requests/route.ts` → POST | Seller | None |
| Sale request accepted / declined / completed | `app/api/sale-requests/[id]/route.ts` → PATCH | Buyer | None |
| Invitation sent / resent | `app/api/invitations/route.ts` + `resend/route.ts` | Invitee | Resend: 24h cooldown |
| Support ticket created | `app/api/support/route.ts` → POST | Admin | None |
| Support admin reply | `app/api/admin/support/[id]/route.ts` → POST | Ticket owner | None |
| Support ticket resolved | `app/api/admin/support/[id]/route.ts` → PATCH (`status='resolved'`) | Ticket owner | None |

**Message email debounce:** Before sending, checks if a `new_message` notification already exists (`read = false`, same `actor_id`) — if so, user is likely actively chatting and email is skipped. Also skips JSON borrow card messages (content starts with `{`).

### Push notifications (PWA, Web Push)
Native push notifications via the **Web Push API with VAPID keys** (`web-push` package) — no third-party push service.

**Status:** live in production since Dec 2026 — `add-push-subscriptions.sql` has been run and the three VAPID vars are set in Vercel Production. The VAPID public key is inlined into the client bundle at build time, so changing it requires a redeploy, and **rotating the keys invalidates every existing subscription** (users must re-enable the switch) — don't regenerate them casually.

**Opt-in:** `/profile` → Notifications → "Push notifications on this device" (`profile/push-toggle.tsx`). Per device/browser: `Notification.requestPermission()` → `navigator.serviceWorker.ready` → `pushManager.subscribe({ userVisibleOnly, applicationServerKey: NEXT_PUBLIC_VAPID_PUBLIC_KEY })` → `POST /api/push/subscribe`. Off → `DELETE` + `unsubscribe()`. Shows hints instead of the switch for: iPhone/iPad not installed to the Home Screen (iOS 16.4+ only supports push for installed PWAs), permission denied, unsupported browser. **Only works in production builds** — the service worker is disabled in `npm run dev`.

**Triggers** (all run in `after()` so they never delay the response; texts localized EN/RO/RU by the recipient's `ui_language` in `lib/push-messages.ts`):
| Event | Where | Recipient | Opens |
|-------|-------|-----------|-------|
| Friend adds a book that's on your wishlist (`status='wanted'`, match by ISBN or title+author, case-insensitive) — also sets `wishlist.has_friend_copy = true` | `addBook()` / `addBookForce()` in `books/actions.ts` → `notifyWishlistMatches` | wishlist owner | `/wishlist` |
| Borrow request approved | `PATCH /api/borrow-requests` (approve) → `notifyBorrowApproved` | requester | `/loans?tab=borrowed` |
| Loan overdue | `cron/overdue-loans` (once, with the overdue email) → `notifyLoanOverdue` | borrower | `/loans?tab=borrowed` |

**Sending** (`lib/push.ts` → `sendPushToUser(userId, { title, body, url, tag })`): reads the user's rows from `push_subscriptions` (service role), sends to each, deletes rows the push service reports gone (404/410), updates `last_used_at`. Never throws; no-op when the VAPID env vars are missing.

**Service worker:** `worker/index.js` (plain JS) holds the `push` (showNotification) and `notificationclick` (focus/navigate an open window, else `openWindow`) handlers. next-pwa bundles it automatically to `public/worker-<hash>.js` (gitignored) and `importScripts` it from `sw.js`.

**Database:** run `supabase/add-push-subscriptions.sql` — `push_subscriptions (id, user_id, endpoint UNIQUE, keys jsonb {p256dh, auth}, user_agent, created_at, last_used_at)`, RLS owner read/insert/delete; the API writes via the service role (upsert on `endpoint`).

**Files:** `worker/index.js`, `lib/push.ts`, `lib/push-messages.ts`, `app/api/push/subscribe/route.ts`, `app/(dashboard)/profile/push-toggle.tsx`, `supabase/add-push-subscriptions.sql`; i18n `profile.push*` keys.

### Daily message digest
A daily cron collects unread messages and sends one digest email per user instead of spamming per-message notifications.

**Cron schedule** (`vercel.json`): `0 18 * * *` — runs every day at 18:00 UTC.

**Cron route:** `GET /api/cron/message-digest`
- Secured by `Authorization: Bearer {CRON_SECRET}` header
- Finds all `receiver_id`s with unread, non-borrow-card messages (`content NOT LIKE '{%'`) in the past 24 hours
- Filters to users with `message_digest_enabled = true`
- For each recipient: groups messages by sender, fetches sender names, sends one digest email
- Non-overlapping windows: cron runs at the same time daily so each message is covered by exactly one 24h window — no dedup logic needed
- Returns `{ ok: true, sent, errors }`

**Opt-out:**
- `profiles.message_digest_enabled` — boolean DEFAULT true (run `supabase/add-message-digest-field.sql`)
- Toggle on `/profile` → Notifications section (`app/(dashboard)/profile/notifications-section.tsx`)
- Server action: `updateMessageDigestEnabled(enabled)` in `profile/actions.ts`

**Files:**
- `app/api/cron/message-digest/route.ts` — cron handler
- `app/(dashboard)/profile/notifications-section.tsx` — toggle UI
- `supabase/add-message-digest-field.sql` — migration

### Wishlist (formerly Bookstore)
Users can maintain a wishlist of books they want to read or buy. When adding a book, the app immediately checks if any accepted friend owns it.

**Route:** `/wishlist` (old `/bookstore` and `/bookstore/*` URLs permanently redirect to `/wishlist` via `next.config.ts` `redirects()`). Nav label uses the `nav.wishlist` translation key (EN "Wishlist", RO "Listă de dorințe", RU "Список желаний"); feature strings live in the `wishlist` translation namespace. A `<BookMarked>` icon links to `/wishlist` in the mobile top bar (next to the notifications bell).

**Database table: `wishlist`** (run `supabase/add-wishlist.sql`):
```sql
id              uuid        PRIMARY KEY DEFAULT gen_random_uuid()
user_id         uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
title           text        NOT NULL
author          text        NOT NULL
isbn            text
cover_url       text
category        text
language        text
description     text
status          text        NOT NULL DEFAULT 'wanted'  -- 'wanted' | 'borrowed' | 'purchased'
has_friend_copy boolean     NOT NULL DEFAULT false
created_at      timestamptz DEFAULT now()
```
RLS: user can read/insert/update/delete only their own rows.

**Add flow:**
1. "Add a book" dropdown: Add manually (`/wishlist/add`) or Add with AI (photo scan → `/wishlist/add?params`)
2. User fills/reviews form (title, author, ISBN, category, language, description)
3. On submit: `addToWishlistAndCheck(data)` inserts row AND checks friend availability
4. If any friend owns the book: sets `has_friend_copy = true` on the row
5. Shows result modal immediately — either "Added\! No friends have this yet" or friend list with borrow buttons

**Friend availability check (`checkFriendAvailability` in actions.ts):**
- Fetches accepted friend IDs from `friendships` via `supabaseAdmin`
- Queries all books owned by those friends via `supabaseAdmin`
- Matches by ISBN (strips dashes) OR exact title+author (case-insensitive, trimmed)
- Returns list of `FriendMatch`: bookId, ownerId, ownerName, ownerAvatar, status (available/lent_out)
- Available friends get a "Request to borrow" button → calls `/api/borrow-requests` inline

**Wishlist list:**
- Same row layout as My Books (cover thumbnail, title, author, category, status badge)
- Status badges: Wanted (stone), Borrowed (amber), Purchased (green)
- Teal "A friend has this\!" badge on items where `has_friend_copy = true` — clicking it re-runs the check and shows the friend modal
- ⋯ menu: Edit, Mark as purchased, Check friends again, Delete
- "Check friends again" re-runs the availability check and updates `has_friend_copy`

**Add with AI:** reuses `PhotoModal` with `redirectTo="/wishlist/add"` prop (added to PhotoModal signature)

**Files:**
- `supabase/add-wishlist.sql` — migration
- `types/index.ts` — `WishlistItem` and `FriendMatch` types
- `app/(dashboard)/wishlist/page.tsx` — server component, fetches wishlist
- `app/(dashboard)/wishlist/wishlist-client.tsx` — list UI, edit/delete/check dialogs
- `app/(dashboard)/wishlist/photo-button.tsx` — add dropdown (reuses PhotoModal with redirectTo)
- `app/(dashboard)/wishlist/actions.ts` — `addToWishlistAndCheck`, `checkFriendAvailability`, `updateWishlistItem`, `markAsPurchased`, `deleteWishlistItem`
- `app/(dashboard)/wishlist/add/page.tsx` — add page wrapper (Suspense)
- `app/(dashboard)/wishlist/add/add-wishlist-form.tsx` — add form with Fill with AI, friend availability modal
- `app/(dashboard)/books/photo-modal.tsx` — added `redirectTo?: string` prop (defaults to `/books/add`)

### Read with AI
Users can add up to 3 books to a daily AI reading program. Claude generates 10–20 insights per book; a daily cron delivers one insight per day per book. Users can mark insights as read and opt out of email notifications.

**Flow:**
1. From the ⋯ menu on any book → "Add to Read with AI" (calls `addToReadWithAI(bookId)`)
2. An amber "Reading" badge appears on the book row
3. Navigate to `/books/read-with-ai` — shows up to 3 book slots
4. Click "Start Reading" on a pending book → `POST /api/read-with-ai/generate` calls Claude, inserts 10–20 insights, marks first as delivered, sets status → `active`
5. Daily cron (08:00 UTC) delivers the next undelivered insight for each active reading
6. User sees the latest delivered insight on the read-with-ai page; can click "Mark as read"
7. Once all insights are delivered, reading status → `completed`
8. Email notification per insight if `reading_ai_email_notifications = true`

**Generation (`POST /api/read-with-ai/generate`):**
- Verifies ownership + status = `pending` OR `generating` (retry from stale) before calling Claude
- If retrying from `generating`: deletes any partial insights first (cleanup)
- Sets status → `generating`, calls `claude-opus-4-5` with prompt for 10–20 JSON insights
- Each insight: `{ title, insight, extract }` — title 5–8 words, insight 2–4 sentences, extract a relevant quote
- First insight gets `delivered_at = now()` immediately (no wait for cron)
- On error: reverts status → `pending`; `maxDuration = 120`

**Real-time generation status (`GET /api/read-with-ai/status?readingId={id}`):**
- Returns `{ status, insightsCount, latestInsight }` for the given reading
- Protected: verifies reading belongs to the current user
- `latestInsight` — the highest-position delivered insight (ORDER BY position DESC LIMIT 1); only included when status is `active` or `completed`
- Used by the client for polling during generation; also called after generate returns to get the first insight

**Client-side generation UX (`reading-client.tsx` → `ReadingBookCard` component):**
- Each book card is a self-contained component managing its own generation state
- **Polling**: `useEffect` starts a `setInterval` (every 3s) whenever `status === 'generating'`; stops when status changes or 10 consecutive failures → shows "Something went wrong" error
- **Stale detection**: if the page loads with a book already in `generating` state (previous session crashed), `generatingStartedAt` is set to `Date.now() - 5min` so `isStale = true` immediately → shows "Retry" button
- **Timeout**: after 30s in a fresh generation session, shows "Taking longer than expected" message
- **Animated progress bar**: indeterminate shimmer animation (`rw-shimmer` CSS keyframe) in amber while generating
- **Cycling messages**: 4 messages cycle every 2s (Analyzing → Extracting → Quotes → Preparing)
- **Completion animation**: when polling/fetch detects `active`, fills progress bar to 100% (emerald), shows "✓ N insights ready!", then reveals insight card after 1s
- **Retry flow**: clicking Retry resets `generatingStartedAt` to `Date.now()` (clears stale flag), calls generate endpoint again
- **Race guard**: `transitioned` ref prevents double-call to `transitionToActive` if both polling and the generate fetch complete at the same time

**Cron (`GET /api/cron/deliver-insights`, 08:00 UTC):**
- Fetches all `status = 'active'` readings with joined book + profile
- For each reading: finds next insight with `delivered_at IS NULL` ordered by position
- If none: marks reading `completed`
- If found: sets `delivered_at = now()`, sends `dailyInsightEmail` if `reading_ai_email_notifications = true`
- Secured by `CRON_SECRET`; `maxDuration = 60`

**Database** (run `supabase/add-reading-ai.sql`):
- `reading_ai_books` — one row per user+book, tracks status and timestamps
- `reading_ai_insights` — one row per insight, `delivered_at` and `read_at` timestamps
- `profiles.reading_ai_email_notifications` — boolean DEFAULT true

**Books page integration:**
- `⋯` menu: "Add to Read with AI" / "Remove from Read with AI" (toggles based on current state)
- Amber "Reading" badge on books that are in Read with AI
- Subtitle link "Read with AI (N)" when there are active readings

**Files:**
- `supabase/add-reading-ai.sql` — migration
- `app/(dashboard)/books/read-with-ai/actions.ts` — `addToReadWithAI`, `removeFromReadWithAI`, `markInsightRead`, `updateReadingAiNotifications`
- `app/(dashboard)/books/read-with-ai/page.tsx` — server page, fetches readings + delivered insights
- `app/(dashboard)/books/read-with-ai/reading-client.tsx` — client UI: book cards, start/generating/active/completed states, notification toggle
- `app/api/read-with-ai/generate/route.ts` — Claude generation endpoint (also handles retry from `generating` state)
- `app/api/read-with-ai/status/route.ts` — GET polling endpoint; returns `{ status, insightsCount, latestInsight }`
- `app/api/cron/deliver-insights/route.ts` — daily delivery cron
- `lib/email-templates.ts` → `dailyInsightEmail()`

### Buy & Sell
Users can mark books for sale and buy books from friends. Built on top of the existing borrow/messaging infrastructure.

**Database migration:** Run `supabase/add-buy-sell.sql`.

**New columns on `books` table:**
```sql
sale_price       decimal(10,2)
sale_currency    text DEFAULT 'EUR'
condition_note   text
availability_mode text DEFAULT 'lend_only'  -- 'lend_only' | 'sell_only' | 'lend_and_sell'
```

**New `sale_requests` table:**
```sql
id            uuid PRIMARY KEY DEFAULT gen_random_uuid()
book_id       uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE
buyer_id      uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
seller_id     uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
message       text
sale_price    decimal(10,2)
sale_currency text DEFAULT 'EUR'
status        text NOT NULL DEFAULT 'pending'  -- 'pending' | 'accepted' | 'declined' | 'completed'
created_at    timestamptz DEFAULT now()
updated_at    timestamptz DEFAULT now()
```
RLS: participants can read, buyer can insert, participants can update.

**Currency formatting** (`lib/format-currency.ts`):
- Supported: `EUR` (€), `USD` ($), `GBP` (£), `RON` (lei), `MDL` (L)
- EUR/USD/GBP: symbol prefix (e.g. `€10`, `$5`, `£8`)
- RON/MDL: symbol suffix (e.g. `150 lei`, `200 L`)
- `CURRENCIES` exported const array; `Currency` exported type; `formatPrice(amount, currency)` exported function

**Seller flow:**
1. ⋯ menu on any book → "Book availability" → `AvailabilityModal`
2. 3 radio-style cards: Lend only / Sell only / Lend & sell
3. Sell modes show price input, currency selector, condition note textarea
4. Saves via `updateBookAvailability()` server action (ownership-checked); clears sale fields for lend_only
5. Book list shows "For sale · €10" label (grid view) / price badge (list view) when not lend_only

**Buyer flow:**
1. On friend's shelf: BorrowButton hidden when `availability_mode === 'sell_only'`; BuyButton shown when `sell_only` or `lend_and_sell`
2. BuyButton shows book price; clicking opens modal with title, price, condition note, optional message textarea
3. Submit: `POST /api/sale-requests` → creates request, inserts `SALE_REQUEST:{json}` message in thread, sends `buy_request` notification + email to seller

**Message cards in chat** (`messages-client.tsx`):
- `SALE_REQUEST:{json}` → shows book cover thumbnail, title/author, price, condition note, Accept/Decline buttons for seller (hidden if `respondedSaleRequestIds` already has a response)
- `SALE_RESPONSE:{json}` → shows accepted (green) or declined (stone) outcome card
- `formatPreview()` strips these prefixes for conversation list previews
- `respondedSaleRequestIds` useMemo mirrors the existing borrow request pattern

**Sale request lifecycle** (`app/api/sale-requests/[id]/route.ts` — PATCH):
- `accept` → updates status, inserts `SALE_RESPONSE:{json}` message, creates `buy_accepted` notification + email to buyer
- `decline` → same but `buy_declined`
- `complete` ("Confirm sold") → transfers book: inserts copy for buyer (`availability_mode: 'lend_only'`), deletes original from seller; creates `book_transferred` notification + email to buyer

**Sales tab on Loans page:**
- "Sales" TabsTrigger with pending count badge
- Selling sub-section: pending/accepted requests with Accept / Decline / Confirm sold buttons
- Buying sub-section: status display for outgoing requests

**Notification types added:** `buy_request` (→ `/loans?tab=sales`), `buy_accepted` (→ `/loans?tab=sales`), `buy_declined` (→ `/loans?tab=sales`), `book_transferred` (→ `/books`)

**Email templates added** (`lib/email-templates.ts`):
- `buyRequestEmail(sellerFirstName, buyerName, bookTitle, message?)` — to seller
- `buyAcceptedEmail(buyerFirstName, sellerName, bookTitle)` — to buyer
- `buyDeclinedEmail(buyerFirstName, sellerName, bookTitle)` — to buyer
- `bookTransferredEmail(buyerFirstName, sellerName, bookTitle)` — to buyer on complete

**Admin dashboard:** "Buy & Sell" section in Activity with 3 metrics: Sale Requests Sent, Accepted (%), Completed Sales (%).

**Files:**
- `supabase/add-buy-sell.sql` — migration (ALTER books + CREATE sale_requests + RLS)
- `lib/format-currency.ts` — `CURRENCIES`, `Currency`, `formatPrice()`
- `types/index.ts` — `Book` type updated (sale_price, sale_currency, condition_note, availability_mode); new `SaleRequest` type
- `app/(dashboard)/books/actions.ts` — `updateBookAvailability()` server action
- `app/(dashboard)/books/availability-modal.tsx` — modal with 3 radio cards + price/currency/condition inputs
- `app/(dashboard)/books/book-list.tsx` — "Book availability" menu item + sale price display
- `app/(dashboard)/friends/[id]/buy-button.tsx` — buy modal + POST /api/sale-requests
- `app/(dashboard)/friends/[id]/friend-shelf-client.tsx` — BuyButton shown/hidden by availability_mode
- `app/(dashboard)/friends/shelf/shelf-client.tsx` — BuyButton in combined shelf
- `app/(dashboard)/friends/shelf/page.tsx` — selects availability_mode, sale_price, sale_currency, condition_note
- `app/(dashboard)/loans/loan-list.tsx` — Sales tab with Selling/Buying sections
- `app/(dashboard)/loans/page.tsx` — parallel sale_requests queries (as seller + as buyer)
- `app/(dashboard)/messages/messages-client.tsx` — SALE_REQUEST/SALE_RESPONSE card rendering
- `app/(dashboard)/notifications-bell.tsx` — 4 new notification types
- `app/api/sale-requests/route.ts` — GET list, POST create
- `app/api/sale-requests/[id]/route.ts` — PATCH accept/decline/complete
- `app/admin/page.tsx` — Buy & Sell metrics section

### Public Marketplace
A public, no-auth `/marketplace` page that lists **all** for-sale books across all users (the Buy & Sell feature is friends-only; the marketplace makes for-sale listings public). Built entirely on the existing Buy & Sell infrastructure — no new tables.

**"For sale" definition:** There is **no `for_sale` column**. A book is for sale when `availability_mode IN ('sell_only','lend_and_sell')` AND `status = 'available'`. The marketplace uses exactly that predicate everywhere.

**Database** (run `supabase/add-marketplace.sql`):
- Adds an anon SELECT policy on `books` for sale-enabled, available books (defense-in-depth; the API uses the service role so it works regardless).
- **No `profiles` anon policy.** A blanket `profiles ... TO anon USING(true)` would expose every profile column (stripe ids, trial dates, etc.) to the public anon key, since RLS is row-level not column-level. Instead seller info is read server-side via `supabaseAdmin`, selecting only safe columns — same pattern as the public profile page (`app/[username]/page.tsx`).

**API route** `GET /api/marketplace` (`app/api/marketplace/route.ts`) — public, uses `supabaseAdmin`, inner-joins the seller profile.
- Query params: `q` (ilike on title+author), `category`, `country` (seller, ilike), `city` (seller, ilike), `language`, `currency` (sale_currency), `max_price`, `page` (default 1), `limit` (default 24, max 60)
- `q` is sanitized (strips `,()*`) before being put in the PostgREST `or()` filter.
- Returns `{ books, total, page, limit, totalPages }`. Each book: `id, title, author, cover_url, category, language, sale_price, sale_currency, seller: { name, avatar_url, city, country, username }`.

**Page** `app/marketplace/page.tsx` (public, no auth — not in `proxy.ts` protected prefixes). SEO metadata (title "BookShelf Marketplace — Buy books from readers near you", canonical `/marketplace`, og:website). Server checks session to show "Go to my shelf" vs Log in/Sign up in the header. Hero header + `<MarketplaceClient>`.

**Client** `app/marketplace/marketplace-client.tsx`:
- Filter state lives in the URL (`useSearchParams` + `router.push`) so views are shareable/bookmarkable. Text search debounced 400ms.
- Filters: category, country (dropdown from `lib/countries.ts`), city (text), language, currency, max price + "Clear all filters". Desktop sidebar / mobile drawer.
- Results grid (2 cols mobile / 4 desktop), numbered windowed pagination (24/page), empty state, "Showing N of M books" count.
- Card: cover (or category-color background), title/author, amber price badge, seller avatar+name+location (links to `/[username]` if the seller has a username), "Buy this book".
- Buy: not logged in → `Link` to `/login?next=/marketplace`; logged in → modal that `POST`s to `/api/sale-requests` with just `{ bookId, message }` (reuses the existing sale-request flow).

**`/login?next=` support:** `app/(auth)/login/page.tsx` reads `next` from the query (wrapped in `<Suspense>`), passes it as a hidden field; `login()` in `app/(auth)/actions.ts` redirects to `next` when it's a safe relative path (starts with `/`, not `//`), else `/books`.

**`POST /api/sale-requests` hardening:** `sellerId` is now derived from the book's owner (client `sellerId`, if sent, must match); rejects buying your own book. Backward-compatible with the friend BuyButton.

**Entry points:**
- Landing nav: "Marketplace" link → `/marketplace` (desktop + mobile) in `app/landing-nav.tsx`.
- Landing teaser section (below hero, above How it works) in `app/page.tsx`: heading/subtext/CTA + up to 6 for-sale book covers (ISR `revalidate=300`, fetched via `supabaseAdmin`).
- Dashboard nav (`app/(dashboard)/nav.tsx`): "Marketplace" link in the desktop nav bar + in the account dropdown (`sm:hidden`) for mobile reach.

**Translations:** `nav.marketplace`, `landing.navMarketplace` + `landing.marketplaceTeaser*`, and the full `marketplace.*` namespace — all in en/ro/ru.

**Files:**
- `supabase/add-marketplace.sql`
- `app/api/marketplace/route.ts`
- `app/marketplace/page.tsx`, `app/marketplace/marketplace-client.tsx`
- `app/(auth)/login/page.tsx`, `app/(auth)/actions.ts` (next redirect)
- `app/api/sale-requests/route.ts` (seller derived from book)
- `app/landing-nav.tsx`, `app/page.tsx` (nav link + teaser)
- `app/(dashboard)/nav.tsx` (dashboard link)
- `messages/{en,ro,ru}.json`

### Currently Reading
Users can track books they are currently reading, log progress (0–100%), and mark books as finished with a star rating and optional review.

**Database migration:** Run `supabase/add-reading-progress.sql`.

**`reading_progress` table:**
```sql
id               uuid PRIMARY KEY DEFAULT gen_random_uuid()
user_id          uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
book_id          uuid NOT NULL REFERENCES books(id) ON DELETE CASCADE
status           text NOT NULL DEFAULT 'reading'  -- 'reading' | 'finished'
progress_percent int  DEFAULT 0  -- 0–100
rating           int  CHECK (rating >= 1 AND rating <= 5)
review           text
started_at       timestamptz DEFAULT now()
finished_at      timestamptz
created_at       timestamptz DEFAULT now()
updated_at       timestamptz DEFAULT now()
UNIQUE(user_id, book_id)
```
RLS: own rows full access; accepted friends can SELECT.

**Flow:**
1. Book ⋯ menu → "Currently reading" → calls `startReading(bookId)` (upsert with status='reading')
2. Badge: sky-colored "Currently reading" badge on book card (grid overlay / list badge)
3. Subtitle link "Currently reading (N)" on My Books page → `/books/currently-reading`
4. Currently Reading page: two sections — "In progress" and "Finished"
5. "In progress": progress slider (debounced 800ms → `updateProgress()`), "✓ I've finished this book" button → finish modal
6. Finish modal: star rating (1–5) + optional review textarea; "Skip" saves without rating
7. "Finished" section: shows star rating, review, finished date, "↺ Read again" button
8. `finishBook()`: if rating >= 4, creates `friend_finished_book` notifications for all accepted friends
9. "Read again": resets to status='reading', clears rating/review/finished_at

**Friend visibility:**
- `/friends` page: shows "Reading: [Title]" in sky color under each friend's name
- `/friends/[id]` (friend shelf): "Currently Reading" section at top with progress bars
- `/friends/shelf` (combined shelf): "Currently reading (N)" filter pill in sky style; "Reading" badge on cards
- Public profile: "Currently reading" section above the book shelf (for any public visibility level)

**Notification:** `friend_finished_book` type → links to `/friends/[actorId]`; triggered when `finishBook()` called with rating >= 4

**Admin:** Currently Reading section in Activity tab — Currently Reading count, Books Finished, Books Rated, Avg Rating

**Files:**
- `supabase/add-reading-progress.sql` — migration + RLS
- `types/index.ts` — `ReadingProgress` type
- `app/(dashboard)/books/currently-reading/actions.ts` — `startReading()`, `updateProgress()`, `finishBook()`, `readAgain()`
- `app/(dashboard)/books/currently-reading/page.tsx` — server page (fetches reading_progress with book data)
- `app/(dashboard)/books/currently-reading/reading-client.tsx` — client UI (sliders, star rating, finish modal)
- `app/(dashboard)/books/book-list.tsx` — "Currently reading" menu item; sky badge; `readingProgressMap` prop
- `app/(dashboard)/books/page.tsx` — fetches reading_progress; "Currently reading (N)" subtitle link
- `app/(dashboard)/friends/friend-list.tsx` — `readingMap` prop; "Reading: [Title]" under name
- `app/(dashboard)/friends/page.tsx` — fetches most-recent reading book per friend
- `app/(dashboard)/friends/[id]/page.tsx` — "Currently Reading" section at top
- `app/(dashboard)/friends/shelf/page.tsx` — fetches `readingBookIds` from reading_progress
- `app/(dashboard)/friends/shelf/shelf-client.tsx` — "Currently reading" filter pill; "Reading" badge on cards
- `app/[username]/page.tsx` — fetches currently reading (up to 3); renders section above shelf
- `app/(dashboard)/notifications-bell.tsx` — `friend_finished_book` type + message + href
- `app/admin/page.tsx` — Currently Reading metrics section

### Invite friends by email
Users can invite friends who aren't yet on BookShelf via email.

**Invite CTA banner** (`app/(dashboard)/friends/invite-cta.tsx`): shown at the top of `/friends`, below the page heading. Encourages users to invite 5 friends. Shows amber card with `UserPlus` icon, heading, subtext, 5-dot progress indicator (filled amber = sent, empty stone = remaining), and "Invite a friend" button that scrolls to and focuses the invite email input. Auto-disappears (returns null) once `count >= 5` — no dismiss button. Uses optimistic UI: listens for `invite-sent` custom DOM event dispatched by `InviteSection` on successful send. Also syncs with `initialCount` prop via `useEffect` so `router.refresh()` keeps it accurate. `InviteSection` has `id="invite-section"` on its root div and `id="invite-email-input"` on the email `<Input>`.

**Database table: `invitations`** (run `supabase/add-invitations.sql`):
```sql
id               uuid        PRIMARY KEY DEFAULT gen_random_uuid()
inviter_id       uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE
email            text        NOT NULL
status           text        NOT NULL DEFAULT 'pending'  -- 'pending' | 'accepted'
token            text        NOT NULL UNIQUE DEFAULT gen_random_uuid()::text
accepted_user_id uuid        REFERENCES profiles(id)
created_at       timestamptz DEFAULT now()
updated_at       timestamptz DEFAULT now()
UNIQUE(inviter_id, email)
```
RLS: inviter can read/insert/update their own invitations.

**Invite flow:**
1. Friends page → "Invite a friend" section: email input + "Send invite" button
2. `POST /api/invitations` checks if email already exists in `auth.users` (via `supabaseAdmin.schema('auth').from('users')`):
   - **Already registered**: returns `{ exists: true, profile }` — UI shows "Already on BookShelf, add as friend?" with Add Friend button
   - **Already invited**: returns `{ alreadyInvited: true }` — UI shows note
   - **New user**: inserts invitation row, sends email via Resend, returns `{ sent: true }`
3. Email: "[Name] invited you to join BookShelf" with CTA → `https://bookshelf.name/signup?invite={token}`
4. New user signs up at `/signup?invite={token}` → after signup, client calls `POST /api/invitations/accept` → marks invitation accepted, auto-creates pending friend request from inviter to new user → redirects to `/friends`
5. Sent invitations list on friends page: email, status badge (Invited/Accepted), date, Resend button (disabled for 24h after last send based on `updated_at`)

**API routes:**
- `POST /api/invitations` — check email, create invitation, send email
- `POST /api/invitations/accept` — accept by token, auto friend request from inviter
- `POST /api/invitations/resend` — resend email, update `updated_at`, 24h cooldown enforced

**Signup with invite token:**
- Signup action no longer calls `redirect()` — returns `{ error: null }` on success
- Signup page reads `?invite=` from `window.location.search` in the submit handler
- After successful signup: calls `/api/invitations/accept` (wrapped in try/catch with error logging), then `router.push('/friends')`
- Without invite: `router.push('/books')`

**Invitation acceptance flow (`POST /api/invitations/accept`):**
- Requires auth (`getUser()`). If session isn't ready, returns 401 — logged as `[invitations/accept] no authenticated user`
- Finds pending invitation by token, verifies `status === 'pending'`
- Updates `status = 'accepted'`, `accepted_user_id = user.id`, `updated_at = now()`
- DB errors are checked and returned as 500 (not silently swallowed)
- Auto-creates a pending friend request from inviter → new user (if no existing friendship)
- `accepted_user_id` column already exists in the `invitations` table (in `add-invitations.sql`)

**Sent invitations display** (`invite-section.tsx`):
- Pending: shows email, date sent, amber "Invited" badge, Resend button
- Accepted: shows accepted user's avatar + name, date joined, green "Joined BookShelf" badge (no Resend button)
- The accepted user's profile is fetched via the `accepted_user:accepted_user_id(id, name, avatar_url)` FK join in the page query

**Files:**
- `supabase/add-invitations.sql` — table + RLS
- `app/api/invitations/route.ts` — POST create/check
- `app/api/invitations/accept/route.ts` — POST accept by token
- `app/api/invitations/resend/route.ts` — POST resend with cooldown
- `app/(dashboard)/friends/invite-section.tsx` — client component (form + list)
- `app/(dashboard)/friends/page.tsx` — fetches invitations, renders InviteSection
- `lib/email-templates.ts` — `invitationEmail(inviterName, token)`

### Invite friends reminder email (Vercel cron)
Sent 5 days after signup if the user has fewer than 3 accepted friends. Personalised with their book count. Multilingual — sent in the user's `ui_language` if set, otherwise English.

**Vercel cron schedule** (`vercel.json`): `0 10 * * *` — runs every day at 10:00 UTC.

**Cron route:** `GET /api/cron/invite-friends-reminder`
- Secured by `Authorization: Bearer {CRON_SECRET}` header
- Finds profiles where `created_at` between `now - 132h` and `now - 108h` (4.5–5.5 days) AND `invite_friends_email_sent_at IS NULL`
- Batch-fetches accepted friendships for those profile IDs and counts per user
- Keeps only users with fewer than 3 accepted friends
- Batch-fetches book counts for personalization
- For each eligible user: sends email, sets `invite_friends_email_sent_at = now()`

**Database field** (run `supabase/add-invite-friends-email-field.sql`):
- `invite_friends_email_sent_at` — timestamptz, nullable, guards against duplicate sends

**Email content (EN/RO/RU):**
- Subject (EN): "BookShelf is better with friends — invite yours"
- Subject (RO): "BookShelf e mai bun cu prietenii — invită-i pe ai tăi"
- Subject (RU): "BookShelf лучше с друзьями — пригласите своих"
- Personalised opening: if `bookCount > 0`, mentions how many books they've added
- Lists 4 benefits of connecting with friends
- Three invite options: email invite, search by name, share shelf link
- CTA: "Invite my friends →" → `https://bookshelf.name/friends`

**Templates** (`lib/email-templates.ts`):
- `inviteFriendsReminderEmail(firstName, bookCount)` — English
- `inviteFriendsReminderEmailRo(firstName, bookCount)` — Romanian
- `inviteFriendsReminderEmailRu(firstName, bookCount)` — Russian (with correct RU plural forms for книга/книги/книг)

**Files:**
- `supabase/add-invite-friends-email-field.sql` — migration
- `app/api/cron/invite-friends-reminder/route.ts` — cron handler
- `lib/email-templates.ts` — three template functions
- `vercel.json` — cron schedule added

### First book reminder email (Vercel cron)
Sent the day after signup if the user has added no books yet. Multilingual — sent in the user's `ui_language` if set, otherwise English.

**Vercel cron schedule** (`vercel.json`): `0 10 * * *` — runs every day at 10:00 UTC.

**Cron route:** `GET /api/cron/first-book-reminder`
- Secured by `Authorization: Bearer {CRON_SECRET}` header
- Finds all profiles where `created_at` is between `now - 28h` and `now - 20h` AND `first_book_email_sent_at IS NULL`
- Batch-fetches books for those profile IDs to find users with 0 books
- For each user with no books: sends email, sets `first_book_email_sent_at = now()`

**Database field** (run `supabase/add-first-book-email-field.sql`):
- `first_book_email_sent_at` — timestamptz, nullable, guards against duplicate sends

**Email content (EN/RO/RU):**
- Subject (EN): "Your BookShelf is empty — let's add your first book 📚"
- Subject (RO): "Raftul tău BookShelf este gol — hai să adăugi prima carte 📚"
- Subject (RU): "Ваша полка BookShelf пуста — добавьте первую книгу 📚"
- Two options: AI photo scan (5 steps) + manual add (3 steps)
- Lists what they can do once books are added (share shelf, lend/sell, Read with AI)
- CTA: "Add my first book →" → `https://bookshelf.name/books`
- Footer note: "You're receiving this because you recently joined BookShelf."

**Templates** (`lib/email-templates.ts`):
- `firstBookReminderEmail(firstName)` — English
- `firstBookReminderEmailRo(firstName)` — Romanian
- `firstBookReminderEmailRu(firstName)` — Russian

**Files:**
- `supabase/add-first-book-email-field.sql` — migration (ADD COLUMN first_book_email_sent_at)
- `app/api/cron/first-book-reminder/route.ts` — cron handler
- `lib/email-templates.ts` — three template functions
- `vercel.json` — cron schedule added

### Book-limit nudge email (Vercel cron)
Sent **once** when a free user reaches 9 or 10 books, pointing them to the $1/month or $10/year upgrade. (The cron route is still named `trial-emails` for historical reasons — the 14-day trial and its 5-day / 1-day / expired emails were removed when the free tier replaced the trial; the old `trial_*_sent_at` columns are unused.)

**Vercel cron schedule** (`vercel.json`): `0 9 * * *` — runs every day at 09:00 UTC.

**Cron route:** `GET /api/cron/trial-emails`
- Secured by `Authorization: Bearer {CRON_SECRET}` header (Vercel sends this automatically)
- Finds profiles with `subscription_status != 'active'`, `marketing_emails_enabled = true`, `book_limit_email_sent_at IS NULL`, and 9–10 books
- Sends `bookLimitNudgeEmail(firstName, bookCount, lang)` in the user's `ui_language` (EN/RO/RU, falls back to EN), marketing wrapper with the preferences footer; CTA → `/profile#plans`
- Sets `book_limit_email_sent_at` (migration: `supabase/add-book-limit-email-field.sql`); returns `{ ok, sent, errors }`

The follow-up 90 days after hitting the limit is the `upgrade-reminder` cron (see Lifecycle & marketing email crons).

### Lifecycle & marketing email crons
Five re-engagement/education email crons. All localized EN/RO/RU by `profiles.ui_language`, all respect the master opt-out `profiles.marketing_emails_enabled` (default true), and all use `marketingWrapper()` templates whose footer links to `/profile` ("manage email preferences"). Migration: `supabase/add-lifecycle-emails.sql` (adds tracking fields + `last_active_at` + `marketing_emails_enabled`, backfills `last_active_at = now()` and the opt-out to true).

**Activity tracking:** `proxy.ts` writes `profiles.last_active_at` at most once/day per device, throttled by a `bs_active=YYYY-MM-DD` cookie (no read on the hot path; relies on the `profiles: owner update` RLS policy). This is the source of truth for the weekly digest's "inactive" rule.

**Opt-out UI:** `/profile` → Notifications → "Tips & updates" toggle (`notifications-section.tsx` → `updateMarketingEmailsEnabled()`), alongside the existing message-digest toggle.

| Cron | Schedule | Recipients | Guard flag |
|------|----------|-----------|------------|
| `weekly-friend-digest` | `0 9 * * 1` (Mon) | ≥1 friend, inactive 7d, not sent in 6d; up to 5 friend books added in past 7d — **skips (no flag write) if no fresh books** | `weekly_digest_sent_at` |
| `add-books-reminder` | `0 10 * * *` | Email A: ~14d signup & <3 books (with popular-category suggestions). Email B: ~30d signup, <5 books, A already sent | `add_books_reminder_a_sent_at`, `add_books_reminder_b_sent_at` |
| `invite-friends-followup` | `0 10 * * *` | Email A: ~10d signup & <2 friends. Email B: ~21d signup, <2 friends, A sent. **Separate sequence** from the day-5 `invite-friends-reminder` cron (own flags) | `invite_reminder_a_sent_at`, `invite_reminder_b_sent_at` |
| `upgrade-reminder` | `0 10 * * *` | Free users (`subscription_status != 'active'`) who reached the 10-book limit **≥90 days ago** and still haven't upgraded. "Limit reached" = `created_at` of the user's 10th book (no tracking column). Sent **once**. Pitch: $10/year (<$1/month) keeps the independent, ad-free project running — hosting, AI, email | `upgrade_reminder_sent_at` |
| `monthly-tips` | `0 10 1 * *` (1st) | All opted-in users; rotates through 6 tips via `last_tip_number`. 25-day guard makes it retry-safe. Collects all candidates first, then sends in bounded-concurrency batches (avoids mutate-while-paginate skips + fits the 60s cap) | `last_tip_email_sent_at`, `last_tip_number` |

**Vercel Hobby plan constraints (this project runs on Hobby):** crons run **at most once per day** (weekly/monthly schedules are fine; sub-daily would fail deploy), fire within a ±59 min window, and functions are capped at **`maxDuration = 60`s**. `monthly-tips` is the only cron that iterates *all* users, so it batches sends (`CONCURRENCY = 10`); if a very large user base can't be cleared in 60s, the unreached users keep their flag unset and are picked up next month. 100 crons/project are allowed on all plans, so cron count is not a concern.

**Files:**
- `supabase/add-lifecycle-emails.sql` — migration
- `proxy.ts` — throttled `last_active_at` write
- `lib/email-templates.ts` — `EmailLang` type, `marketingWrapper()`, `weeklyFriendDigestEmail`, `addBooksReminder{A,B}Email`, `inviteReminder{A,B}Email`, `monthlyTipEmail`, `MONTHLY_TIP_COUNT`, `DigestBook`
- `app/api/cron/{weekly-friend-digest,add-books-reminder,invite-friends-followup,monthly-tips,upgrade-reminder}/route.ts`
- `supabase/add-upgrade-reminder.sql` — adds `profiles.upgrade_reminder_sent_at`
- `lib/email-templates.ts` → `upgradeReminderEmail(firstName, bookCount, lang)` (CTA → `/profile#plans`)
- `app/(dashboard)/profile/notifications-section.tsx` + `actions.ts` (`updateMarketingEmailsEnabled`) + `page.tsx`
- `messages/{en,ro,ru}.json` — `profile.marketingEmails` + `profile.marketingEmailsDesc`
- `vercel.json` — 5 cron entries

### In-app support system
Users can contact support via a floating button present on every dashboard page. Conversations are tracked in dedicated DB tables. Admin replies from the admin panel.

**Support bot:** Fixed UUID `00000000-0000-0000-0000-000000000001` — exists in both `auth.users` and `profiles` as "BookShelf Support".

**Flow:**
1. User clicks floating `?` button (bottom-right on all dashboard pages) → navigates to `/support`
2. `/support` has two tabs: "New message" (type pills + subject + textarea) and "My messages" (ticket list + thread)
3. Submitting a new ticket: creates `support_tickets` row + inserts initial message into `support_replies` + inserts `SUPPORT:{...}` stub into `messages` table for nav preview + sends admin email
4. Admin opens `/admin/support` → sees all tickets with status badges
5. Admin clicks ticket → `/admin/support/[id]` → replies via `POST /api/admin/support/[id]`
6. Admin reply: inserts into `support_replies`, inserts `SUPPORT_REPLY:[ticketId]` stub into `messages` (for unread badge), creates `support_reply` notification, sends email to user
7. Admin can change ticket status: `open` → `in_progress` → `resolved` (sends email on resolve)
8. User's messages page shows the support bot conversation with special card rendering for SUPPORT:/SUPPORT_REPLY: messages + "Go to Support to reply →" instead of input

**Message format in `messages` table:**
- User creates ticket: `SUPPORT:{"ticketId":"...","type":"...","subject":"..."}\n[preview text]`
- Admin reply: `SUPPORT_REPLY:[ticketId]\n[reply preview text]`
- These are stubs only — actual thread lives in `support_replies` table

**Unread badge:**
- Floating support button: polls `/api/nav-counts` → `unreadSupportReplies` (from_admin replies with read_at IS NULL)
- `read_at` is set when user opens the ticket thread (`GET /api/support/[id]`)

**Email notifications:** New ticket → admin (`newTicketAdminEmail`); admin reply → ticket owner (`adminReplyEmail`); ticket resolved → owner (`ticketSolvedEmail`). All are **awaited** in their route handlers (see the email "await the send" rule — un-awaited sends were silently dropped on serverless and never reached the user). Support emails are English-only (not localized).

**Known gap:** a **user** replying to an existing ticket (`app/api/support/[id]` POST) sends **no email to the admin** — there's no template for it yet. The admin only learns of the reply from the panel / unread badge.

**Database tables** (run `supabase/add-support.sql`):
- `support_tickets`: id, user_id, type, subject, status (open/in_progress/resolved), created_at, updated_at
- `support_replies`: id, ticket_id, from_admin, content, read_at, created_at

**Files:**
- `supabase/add-support.sql` — migration + bot profile creation
- `app/api/support/route.ts` — GET list, POST create ticket
- `app/api/support/[id]/route.ts` — GET thread (marks admin replies read), POST user reply
- `app/api/admin/support/route.ts` — GET all tickets (admin only)
- `app/api/admin/support/[id]/route.ts` — GET ticket, PATCH status, POST admin reply
- `app/(dashboard)/support/page.tsx` — server page, fetches tickets
- `app/(dashboard)/support/support-client.tsx` — tabbed UI (new message + ticket list + thread)
- `app/(dashboard)/support-button.tsx` — floating button with unread dot, polls nav-counts
- `app/admin/support/page.tsx` — admin ticket list
- `app/admin/support/[id]/page.tsx` — admin ticket detail (server)
- `app/admin/support/[id]/admin-support-client.tsx` — admin reply + status management (client)
- `lib/email-templates.ts` — `newTicketAdminEmail`, `adminReplyEmail`, `ticketSolvedEmail`

## Analytics (PostHog)

Product analytics, error tracking and AI-call observability via **PostHog, EU region** (`https://eu.i.posthog.com`). Added with the PostHog setup wizard. Every piece is a no-op when the env vars are missing (local dev without them, preview builds), so the app never breaks because of PostHog.

**Browser** (`instrumentation-client.ts`, Next.js client instrumentation hook):
- `posthog.init()` with `defaults: "2026-08-30"` (pageviews + autocapture) and `capture_exceptions: true`
- `app/global-error.tsx` also sends uncaught render errors via `posthog.captureException`
- **Identify:** `app/(dashboard)/nav.tsx` calls `posthog.identify(user.id, { email, name })` on dashboard mount (props passed from `(dashboard)/layout.tsx`); `posthog.reset()` on sign-out. Note: email + name go to PostHog → must be covered by the privacy policy (EU users).

**Custom events** (`posthog.capture` in client components) — keep names snake_case, past tense:
| Event | Where | Properties |
|-------|-------|-----------|
| `book_details_filled_with_ai` | `books/add/add-book-form.tsx` | — |
| `book_finished` / `book_read_again` | `books/currently-reading/reading-client.tsx` | `rating` |
| `borrow_request_sent` | `friends/[id]/borrow-button.tsx` (also used by `/catalog`), `wishlist/add/add-wishlist-form.tsx` | `source` (`friend_shelf` / `catalog` / `wishlist_friend_match`), `requested_days` |
| `borrow_request_approved` / `borrow_request_rejected` | `loans/requests/requests-client.tsx` | `approved_days` |
| `friend_invitation_sent` / `friend_request_sent` | `friends/invite-section.tsx` | — |
| `subscription_checkout_started` | `profile/profile-client.tsx` | `plan` |
| `wishlist_item_added` | `wishlist/add/add-wishlist-form.tsx` | `category`, `language`, `has_friend_match` |

**AI observability** (`lib/posthog-ai.ts`): exports a wrapped `anthropic` client (`@posthog/ai/anthropic`) that records each Claude call (model, tokens, cost, latency). Use it instead of `new Anthropic()` in API routes, spread `...aiObservabilityContext(user.id, sessionId?)` into the `messages.create` params, and `await flushAiObservability()` afterwards (serverless). Used by `extract-book`, `fill-book`, `fill-book-title`, `read-with-ai/generate`. **`privacyMode: true`** — prompt/response content (incl. users' cover photos) is deliberately NOT sent; don't turn it off.

**Server logs** (`lib/posthog-logs.ts`, loaded from `instrumentation.ts` on the Node runtime): OpenTelemetry logger exporting to PostHog Logs. `posthogLog?.emit({ body, severityNumber, attributes })` + `after(flushPosthogLogs)`. Currently emits `subscription_checkout_session_created/failed` (`api/stripe/checkout`) and `read_with_ai_generation_completed/failed` (`api/read-with-ai/generate`).

**Env vars:** `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` (`phc_…`) and `NEXT_PUBLIC_POSTHOG_HOST`. Public by design (the token can only ingest events) → in Vercel add them as type **Config**, not Secret — Vercel refuses to save a `NEXT_PUBLIC_` variable as Secret. Set for Production + Preview.

## Build order (phases)

- [x] Phase 1 — Foundation: Next.js setup, Supabase connection, auth (login/signup), protected routes
- [x] Phase 2 — Books: add book, list books, edit/delete
- [x] Phase 3 — Friends: search users, send/accept/decline friend requests
- [x] Phase 4 — Sharing: offer book, track loans, mark as returned
- [x] Phase 5 — PWA: add next-pwa, manifest.json, app icon, offline support (installable on iOS + Android)

## Environment variables

All must be set in Vercel project → Settings → Environment Variables (Production scope). Preview builds (non-`main` branches) only get variables that are also ticked for **Preview** — without the Supabase vars a preview build fails at "Collecting page data" with `supabaseUrl is required` (`lib/supabase-admin.ts` creates its client at module load). An existing Secret variable can't be switched to Config; delete and re-add it.

```
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://njyugygdhkegagnapbcy.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_OjZw6dEXgxUM3sD8qfQAvA_uU_Ek48L
SUPABASE_SERVICE_ROLE_KEY=<secret — see Supabase dashboard>

# Anthropic
ANTHROPIC_API_KEY=<secret — from console.anthropic.com>

# Stripe
STRIPE_SECRET_KEY=<sk_live_...>
STRIPE_WEBHOOK_SECRET=<whsec_...>
STRIPE_MONTHLY_PRICE_ID=<price_...>
STRIPE_ANNUAL_PRICE_ID=<price_...>
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=<pk_live_...>
NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID=<price_...>
NEXT_PUBLIC_STRIPE_ANNUAL_PRICE_ID=<price_...>

# PostHog (analytics, EU region) — Vercel type "Config" (public by design)
NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=<phc_...>
NEXT_PUBLIC_POSTHOG_HOST=https://eu.i.posthog.com

# Google Books (optional — ISBN scan descriptions/categories; keyless calls hit a shared quota)
GOOGLE_BOOKS_API_KEY=<optional>

# Web Push (VAPID) — generate once with `npx web-push generate-vapid-keys`
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key — Vercel type Config>
VAPID_PRIVATE_KEY=<private key — Vercel type Secret>
VAPID_SUBJECT=https://www.bookshelf.name

# Resend (transactional email)
RESEND_API_KEY=<secret — from resend.com dashboard>

# Vercel cron security
CRON_SECRET=<random 32+ char string — set same value in Vercel env vars>
```

Note: `STRIPE_SECRET_KEY` must NOT be initialized at module load time — use `getStripe()` from `lib/stripe.ts` (lazy singleton) to avoid Next.js build crashes when the var is absent.

## Design system

- **Component library** — shadcn/ui (base-ui variant, not Radix — no `asChild` prop)
- **Visual identity** — warm "library" palette (parchment + ink + amber), Playfair Display headings (see the **Design System** section below)
- **Dark mode** — off (a `.dark` block remains in `globals.css` only for shadcn compatibility)
- **Design principle** — warm, readable, minimal. Think a physical library, not a tech product.
- To add a shadcn component: `npx shadcn@latest add <name>`
- `buttonVariants` must be used with `<Link>` instead of `<Button asChild>` — this version of shadcn uses `@base-ui/react` which does not support `asChild`

## Design System (visual identity)

The BookShelf brand is a warm, paper-inspired "library" look. **Tailwind v4 (CSS-first)** — there is **no `tailwind.config.ts`**; all design tokens live in `@theme` blocks in `app/globals.css`, which auto-generates the utility classes (`bg-parchment`, `text-ink`, `border-linen`, `font-serif`, …). Do NOT create a `tailwind.config.ts` — add tokens to `@theme` instead.

### Color tokens (`app/globals.css` → `@theme`)
| Token / utility | Hex | Role |
|------|-----|------|
| `parchment` | `#faf6f0` | page background |
| `parchment-card` | `#fdfaf6` | card / navbar background |
| `ink` | `#2c1a0e` | primary text, CTA button bg |
| `ink-light` | `#1e1008` | headings |
| `walnut` | `#7a5c3e` | muted / secondary text |
| `walnut-mid` | `#9c7a5b` | placeholder, labels, secondary links |
| `amber` | `#c4852a` | accent, highlights, active states, **AI Reading** badge |
| `amber-light` | `#f5e6d0` | tag / pill backgrounds |
| `amber-pale` | `#faf0dc` | subtle tints |
| `forest` / `forest-light` | `#4a6741` / `#d0e8cc` | **Available** status / success |
| `navy` / `navy-light` | `#2c4a6e` / `#c8d8f0` | info, **For sale** badge |
| `linen` | `#e8ddd0` | borders |
| `rust` / `rust-light` | `#7a3b3b` / `#f5d0d0` | **Lent out** / warning |

Use as `bg-*`, `text-*`, `border-*` (e.g. `bg-forest-light text-forest`). Opacity modifiers work: `border-forest/30`.

**shadcn semantic mapping** (`:root` in `globals.css`, plain hex): `background`→parchment, `card`→parchment-card, `foreground`/`primary`→ink, `primary-foreground`→parchment, `secondary`→amber-light, `muted-foreground`→walnut, `accent`/`ring`→amber, `destructive`→rust, `border`/`input`→linen. So shadcn `<Button>`, `<Input>`, `<Card>` etc. pick up the palette automatically.

### Typography
- **Headings** — Playfair Display (serif). Loaded via `next/font/google` in `app/layout.tsx` as the `--font-playfair` variable; exposed as `font-serif` and applied to `h1–h4` globally in the `@layer base` block of `globals.css` (weight 600, color `ink-light`). Headings with an explicit `text-*` class keep that colour; the global rule only sets the default.
- **Body / UI** — Inter (`--font-inter`), exposed as `font-sans`, applied to `body`. Both are variable fonts (no `weight` array) so `font-medium`/`font-semibold`/`font-bold` render without faux-bold.
- Wordmarks use `font-serif text-xl/2xl font-semibold text-ink` next to the icon.
- (Geist Mono kept as `--font-mono` / `font-mono`.)

### Icons
- **Source:** `public/icon.svg` — the stacked-books mark (amber / navy / forest / cream spines + amber bookmark ribbon). Used inline in navbars (`<img src="/icon.svg">`).
- **Generated:** `scripts/generate-icons.mjs` (run `node scripts/generate-icons.mjs`, uses `sharp`) produces, in `public/`: `favicon-16x16.png`, `favicon-32x32.png` (transparent), `apple-touch-icon.png` (180), `icon-192x192.png`, `icon-512x512.png` (icon centered ~65% on a rounded `#2c1a0e` square), and `favicon.ico` (multi-size 16+32, PNG-encoded, built manually — `sharp` can't emit ICO). **Re-run the script whenever `icon.svg` changes.**
- `app/layout.tsx` metadata: `icons: { icon: '/favicon-32x32.png', apple: '/apple-touch-icon.png' }`, `viewport.themeColor: '#2c1a0e'`. `public/manifest.json`: `theme_color`/`background_color` `#2c1a0e`, icons → `/icon-192x192.png` + `/icon-512x512.png`.
- The old `public/icons/*` files are superseded (no longer referenced).

### Book card spines (`lib/category-color.ts`)
`getCategoryColor(category?: string | null): string` maps a book category (canonical English value from `lib/categories.ts`) to a spine colour, defaulting to ink (`#2c1a0e`). When a book has **no `cover_url`**, book cards render a colored spine in that colour with the title in light serif text instead of a grey placeholder. Applied in: `app/(dashboard)/books/book-list.tsx` (grid + list), `app/recently-added-client.tsx` (landing), `app/[username]/public-shelf.tsx` (public profile).

### Status badges (palette)
Available → `bg-forest-light text-forest`; Lent out → `bg-rust-light text-rust`; AI Reading → `bg-amber-light text-amber`; For sale → `bg-navy-light text-navy` (the shared `components/price-pill.tsx`). Applied across the book grids (My Books, landing recently-added, public profile, friend shelves). Other secondary surfaces (loan-list workflow badges, etc.) still use their prior colors and inherit the new tokens/typography — extend with the same palette as needed.

### Adding new branded UI
Prefer the semantic tokens (`bg-parchment`, `text-ink`, `border-linen`, `text-walnut` for muted, `text-amber` for accent). Headings get Playfair automatically. Keep "BookShelf" capitalized exactly.

## Next.js 16 specifics

- **`proxy.ts` instead of `middleware.ts`** — Next.js 16 renamed the middleware convention. The exported function must be named `proxy` (not `middleware`). The `config.matcher` export still works the same way.
- **Turbopack is the default** — `npm run dev` uses Turbopack. `npm run build` uses `--webpack` because `@ducanh2912/next-pwa` is a webpack plugin and is incompatible with Turbopack.
- **`turbopack: {}`** in `next.config.ts` silences the webpack/Turbopack conflict warning during dev (PWA is disabled in dev anyway).
- **`asChild` not supported** — shadcn/ui in this project uses `@base-ui/react/button` instead of Radix. Use `buttonVariants({ className })` on a `<Link>` instead.

## PWA setup

- Package: `@ducanh2912/next-pwa` (maintained fork of next-pwa, supports Next.js 13+)
- Service worker is generated at build time into `public/sw.js` — this file is gitignored
- **Custom SW code** lives in `worker/index.js` (Web Push `push` + `notificationclick` handlers). next-pwa bundles it to `public/worker-<hash>.js` (gitignored, also ESLint-ignored) and `importScripts` it from `sw.js` — no config needed. Add any future SW event listeners there, in plain JS.
- PWA is disabled in development (`disable: process.env.NODE_ENV === 'development'`)
- Icons: `public/icon-192x192.png`, `icon-512x512.png`, `apple-touch-icon.png` — generated by `scripts/generate-icons.mjs` (see **Icons** under Design System). The old `public/icons/` folder is superseded.
- Manifest: `public/manifest.json` — theme/background color `#2c1a0e` (ink), start URL `/books`
- `viewport-fit=cover` is set in `app/layout.tsx` (`viewportFit: "cover"` in the `Viewport` export) — required for `env(safe-area-inset-bottom)` to work on both iPhone and Android PWAs

### PWA update & refresh strategy

**Problem:** Service workers cache aggressively. After a Vercel deploy, installed PWAs serve stale cached content until the user manually refreshes.

**Solution (three layers):**

1. **NetworkFirst cache strategy** (`next.config.ts` `workboxOptions.runtimeCaching`): All runtime requests use NetworkFirst — the SW always tries the network first and falls back to cache only when offline. This prevents stale pages on subsequent visits.

2. **Automatic update detection** (`app/pwa-updater.tsx`): A client component mounted in `app/layout.tsx` listens for SW `updatefound` events. When a new SW installs and waits (`registration.waiting`), a persistent Sonner toast appears: "A new version of BookShelf is available" with an "Update now" button. Clicking it sends `SKIP_WAITING` to the waiting SW; the `controllerchange` event then triggers `window.location.reload()`.

3. **Manual refresh button** (`app/(dashboard)/nav.tsx`): A `RefreshCw` icon button (mobile-only, `sm:hidden`) sits between the bell and avatar in the top bar. Tapping it:
   - Spins the icon for 1 second (`animate-spin`)
   - Sends `SKIP_WAITING` if a SW update is queued
   - Calls `window.location.reload()` after 1s

**Version indicator:** `process.env.NEXT_PUBLIC_BUILD_ID` is set in `next.config.ts` to the build date (`YYYY-MM-DD`). Shown at the bottom of `/profile` so users can confirm they have the latest version.

## Mobile navigation

Mobile (below 640px breakpoint) uses a **bottom navigation bar** instead of the top nav links. This matches the native app convention for PWAs installed from Safari (iPhone) and Chrome (Android).

**Top bar on mobile:**
- Keeps: BookShelf wordmark (left), bell icon with badge, avatar dropdown (right)
- Hides: all navigation links (Books, Friends, Messages, Loans)
- Height: 52px; background: stone-50
- Bell and avatar behavior identical to desktop

**Bottom nav bar ():**
- Fixed to bottom of screen, `sm:hidden` (invisible on desktop)
- 4 tabs: Books (BookOpen), Friends (Users), Messages (MessageSquare), Loans (ArrowLeftRight) — from lucide-react
- Active tab: stone-900 (#1c1917) + strokeWidth 2; inactive: stone-400 (#a8a29e) + strokeWidth 1.5
- Red dot badge (8px, no count) on Messages when `unreadMessages > 0`, on Loans when `pendingRequests > 0`
- Polls `/api/nav-counts` every 30 seconds (same endpoint as top nav)
- Added in `app/(dashboard)/layout.tsx` so it appears on every dashboard page

**Safe area handling (PWA on iPhone and Android):**
- `padding-bottom: max(14px, env(safe-area-inset-bottom))` applied to the bottom nav
- iPhone home indicator: `env(safe-area-inset-bottom)` ≈ 34px → nav extends below tabs
- Android gesture navigation: `env(safe-area-inset-bottom)` ≈ 24px → same handling
- Requires `viewport-fit=cover` (set above) for the env() variable to work

**Content area bottom padding:**
- `pb-24 sm:pb-8` on the dashboard `<main>` element gives 96px bottom clearance on mobile, 32px on desktop
- Prevents page content from being obscured by the bottom nav

## SEO & GEO

Search engine optimization and Generative Engine Optimization (for AI search like ChatGPT, Perplexity, Gemini, Claude). Only public pages are indexable — everything behind auth is `noindex`.

### Indexability map
| Area | Indexable? | How |
|------|-----------|-----|
| `/` landing | ✅ yes | full metadata + JSON-LD |
| `/[username]` public profiles | ✅ yes (unless `private`) | dynamic `generateMetadata` + JSON-LD |
| `/catalog` catalogue index | ✅ yes — plain, `?category=`, `?page=` | `generateMetadata` (filter-aware canonical) + `CollectionPage` JSON-LD |
| `/catalog?author=…` / `?status=available` | ❌ noindex,follow | near-duplicate filter views (see Public book catalogue) |
| `/catalog/[id]` book pages | ✅ yes | dynamic `generateMetadata` + `Book` JSON-LD |
| `(auth)` login/signup/forgot/reset | ❌ noindex,nofollow | `metadata` in `app/(auth)/layout.tsx` |
| `(dashboard)` all protected pages | ❌ noindex,nofollow | `metadata` in `app/(dashboard)/layout.tsx` |
| `/admin` | ❌ noindex,nofollow | `metadata` in `app/admin/layout.tsx` |
| `/subscribe` | ❌ noindex,nofollow | `metadata` in `app/subscribe/layout.tsx` (client page, so a server `layout` carries the metadata) |

### Metadata architecture
- **Canonical host is `www`.** Production serves on `https://www.bookshelf.name`; the apex `bookshelf.name` **307-redirects** to www. So every canonical / sitemap / OG / JSON-LD URL must use www — otherwise canonicals point at a redirecting URL. The single source of truth is **`lib/site.ts` → `SITE_URL = 'https://www.bookshelf.name'`**; import it, never hardcode a host. (Functional/auth links like the password-reset `redirectTo` and share-shelf URLs are separate and must match whatever is whitelisted in Supabase/Stripe — don't blindly swap those.)
- **`app/layout.tsx`** sets `metadataBase: new URL('https://www.bookshelf.name')`, a title template `"BookShelf — %s | Your personal library"` (default `"BookShelf — Your personal library"`), and default OpenGraph/Twitter tags.
- **Landing (`app/page.tsx`)** has `generateMetadata()` — **localized** via `getTranslations('landing')`, so EN/RO/RU each get translated title/description/keywords. Uses `title.absolute` (bypasses the template), `description` (≤155 chars), `keywords`, self-canonical, OG `type: website`, Twitter `summary_large_image`.
- **Public profile (`app/[username]/page.tsx`)** `generateMetadata()` → `"[Name]'s BookShelf — [X] books shared"`, self-canonical `https://www.bookshelf.name/[username]`, OG `type: profile`. Returns `robots: noindex` for private/missing profiles.
- **Book page (`app/catalog/[id]/page.tsx`)** `generateMetadata()` → `"[Title] by [Author] — BookShelf"` (localized), self-canonical at the **slug URL**, OG `type: book` with the cover image. Meta description uses the book's own description (trimmed to ~160 chars) when present, else a localized template.
- All indexable pages emit a **self-referencing canonical**.

### Localization / hreflang
The app serves **all locales from one URL** (locale is the `NEXT_LOCALE` cookie — there are no `/ro` or `/ru` routes). So the landing page emits only a self-canonical + `hreflang="x-default"` → `https://www.bookshelf.name`. We deliberately do **not** emit `/ro` `/ru` hreflang alternates because those URLs don't exist (they'd fall through to the `[username]` catch-all and 404). Locale-specific metadata is still served per request (the cookie drives `getTranslations`), so a RU visitor's crawl sees RU title/description. To add true per-locale URLs later, introduce a `[locale]` routing layer and then emit full `en`/`ro`/`ru` alternates.

### OpenGraph images (Next.js `ImageResponse`)
- **`app/opengraph-image.tsx`** — static 1200×630 brand image (stone `#f5f0eb` background, "BookShelf" wordmark, tagline, `bookshelf.name`). Auto-wired as `og:image` + `twitter:image` site-wide via metadataBase.
- **`app/[username]/opengraph-image.tsx`** — dynamic per-profile 1200×630 showing `[Name]'s BookShelf` + book count. Fetches via `supabaseAdmin`; falls back to brand text for private/missing profiles.

### JSON-LD structured data
Injected as `<script type="application/ld+json">` in the server components:
- **Landing**: `WebApplication` (name, url, `applicationCategory: LifestyleApplication`, `operatingSystem: "Web, iOS, Android"`, three `Offer`s for free/$1/$10, `inLanguage: [en,ro,ru]`) + `FAQPage` (6 Q&A, **localized** from the `landing` namespace). No `aggregateRating` — we have no real ratings and fabricating them violates Google's guidelines.
- **Public profile**: `Person` (name, url, avatar image) + `ItemList` of the user's books (each a `Book` with `author`), capped at 100 items, only for `public_full`.

### sitemap & robots
- **`app/sitemap.ts`** (`revalidate = 3600`): landing (`priority 1.0, daily`) + `/catalog` (`priority 0.9, daily`) + every profile where `profile_visibility != 'private'` AND `username IS NOT NULL` (`priority 0.7, weekly`, `lastModified` = `created_at`) + every book at its **slug URL** (`priority 0.7, weekly`, `lastModified` = `created_at`, via `getAllBooksForSitemap()` + `bookPath()`). All URLs use `SITE_URL` (www). Fetched with `supabaseAdmin`. Served at `/sitemap.xml`. (If the library ever exceeds ~50k books, split into a sitemap index.)
- **`app/robots.ts`**: `allow: '/'`; `disallow` all private/auth areas (`/admin /api /books /friends /loans /messages /feed /support /wishlist /profile /subscribe /login /signup /forgot-password /reset-password`); declares the sitemap + host (both `www` via `SITE_URL`). Served at `/robots.txt`.
- **Note**: auth pages are `noindex` AND robots-disallowed, so they are intentionally **excluded from the sitemap** (a sitemap should not list non-indexable URLs) — this overrides the original spec's suggestion to list `/login` `/signup` there.

### GEO — Generative Engine Optimization
- **`public/llms.txt`** — plain-language summary AI crawlers read to understand and cite the app (what it does, who it's for, pricing, technical, contact). Served at `/llms.txt`.
- **Entity clarity** — a visible **About BookShelf** section (`#about`) states explicitly what it is ("a book library app"), that it's independently built, launched 2025, hosted on Vercel, and lives at bookshelf.name. A visible **FAQ** section (`#faq`, the same 6 Q&A as the FAQPage schema) gives AI engines extractable Q&A text. The footer prints `bookshelf.name` as text.
- **Consistent naming** — always exactly **"BookShelf"** (capital B, capital S) across meta tags, OG, JSON-LD, llms.txt, and copy, so AI engines build a clean entity graph.

### Adding new SEO copy
The landing `metaTitle/metaDescription/metaKeywords/ogTitle/ogDescription/aboutHeading/aboutText/faqHeading/faq*Q/faq*A` and the profile `metaProfileDescription` keys live in the **`landing` namespace** of `messages/en.json`, `ro.json`, `ru.json` — keep all three in sync (see the Translations convention). The WebApplication/FAQPage/Person/ItemList JSON-LD is built from these same translated strings, so it's localized automatically.

### Core Web Vitals (audited)
- Fonts: Inter + Playfair Display (+ Geist Mono) via `next/font/google` → `font-display: swap` automatically (no layout shift from fonts).
- Landing hero is text-only — no LCP image, no CLS.
- `recently-added-client.tsx` book covers already use `loading="lazy"` inside a fixed `aspectRatio: 2/3` container (no CLS). Remaining `<img>` thumbnails live on `noindex` dashboard pages, so they have negligible SEO impact.
- **`next/image` is enabled for remote covers** via `images.remotePatterns: [{ protocol: 'https', hostname: '**' }]` in `next.config.ts` (covers come from Supabase Storage, OpenLibrary, and arbitrary AI-suggested URLs — the wildcard means `next/image` never 500s a public page on an unconfigured host). The `/catalog` pages use `next/image` but with the **`unoptimized`** prop on covers (served straight from the source URL, no `/_next/image` transformation) to keep Vercel image-transformation usage down — there are thousands of covers from arbitrary hosts. `images.minimumCacheTTL = 2592000` (30 days) applies to any image that *is* still optimized. The landing/marketplace still use `<img>` (unchanged).

### Public book catalogue (`/catalog`)
A public, no-auth, crawler-oriented catalogue of **all** books across all users — the SEO/GEO surface for individual books. Separate from the private dashboard `/books` (which is per-user and auth-gated) and from the landing page's "recently added" section. Fully localized EN/RO/RU via the **`catalog` message namespace** (page copy, metadata titles/descriptions, status/pagination labels — including ICU plurals on the index heading); category labels reuse `translateCategory`/the `categories` namespace. Nav/footer are the locale-aware `LandingNav` + `SiteFooter`.

**Why `/catalog` and not `/books`:** `/books` is already the authenticated dashboard route (`app/(dashboard)/books/`), so a public page there is an impossible App-Router collision. `/catalog` is public by default (not in `proxy.ts` `protectedPrefixes`, same as `/marketplace`) — no proxy change needed.

**Book URLs are SEO/GEO slugs** (`lib/slug.ts`): `/catalog/<title-author-slug>-<uuid>`, e.g. `/catalog/de-veghe-in-lanul-de-secara-j-d-salinger-eb52d499-…`. `slugify()` handles Romanian diacritics + Cyrillic transliteration + general Latin accents. The full UUID is appended so the book is always resolvable with no DB `slug` column: `extractBookId()` pulls the UUID out of the param, and the page **308-redirects** (`permanentRedirect`) any non-canonical form (bare `/catalog/<uuid>` old links, or a stale slug after a title edit) to the current slug, so link equity consolidates on one canonical URL. `bookSlug()` / `bookPath()` build the canonical path; use them everywhere a book is linked (cards, sitemap, landing ItemList, related).

**Data access:** all catalogue reads use the **service-role client** (`supabaseAdmin`) server-side with whitelisted columns (never name/avatar/email/user_id — only owner city/country on the detail page). Anon can't be used: `books` RLS only exposes *for-sale* books to anon (see `add-marketplace.sql`), and a blanket anon policy would leak `user_id`/all columns via the public key. Same pattern as the public profile page and landing.

**Pages:**
- **`app/catalog/page.tsx`** (`revalidate = 300`) — paginated index, 48/page. All filters are crawlable `<a>` links (no client-side JS filtering): `?category=` (exact, validated against `CATEGORIES`), `?status=available|all`, `?author=` (exact), `?page=N`. **Indexing:** only the plain index, category pages and their pagination are indexable (self-canonical). Any URL with `?author=` or `?status=available` returns `robots: noindex, follow` and no canonical — these near-duplicate views (most authors have one book; almost every book is available) made up ~660 "Duplicate, Google chose different canonical than user" entries in Search Console. Don't make them indexable again without giving them distinct content. `h1` = "Biblioteca BookShelf — {total} cărți disponibile", category pills wrap (`flex flex-wrap`), numbered prev/next pagination, filter-aware self-canonical, `CollectionPage` JSON-LD (`hasPart` = books on the page).
- **`app/catalog/[id]/page.tsx`** (`revalidate = 3600`, `generateStaticParams` = top 500 by `created_at`, each at its slug URL) — localized breadcrumb, `next/image` cover (`priority`, 300×450, `unoptimized`), author link → `/catalog?author=`, category + status badges, owner location (omitted if none), publisher · year · language line, full **description** block, borrow CTA (`borrow-cta.tsx`, see below), related-books strip (`getBooksByCategory`). JSON-LD array: **`Book`** (`offers` InStock/OutOfStock price 0 RON; `url`, `description`, `inLanguage`, `datePublished`, `publisher`, `isbn`, `image` added when present) + **`BreadcrumbList`** (Home → Catalog → book). `notFound()` for unknown/missing ids.
- **`app/catalog/catalog-book-card.tsx`** — shared presentational card (landing card style, `next/image` with `unoptimized`).
- **`app/site-footer.tsx`** — shared public footer (mirrors landing footer, localized), used by `/catalog` pages. Header is the existing `LandingNav` (locale + `isLoggedIn`).

**DB helpers** (`lib/db/books.ts`, all `supabaseAdmin`, server-only — never import into client components): `getPublicBooks({page,category,status,author})` → `{books,total}`; `getPublicBook(id)` (+ description/publisher/year/language and owner city/country); `getBooksByCategory(category,excludeId,limit)`; `getAllBooksForSitemap()` (id+title+author+created_at, for slug URLs). Exported types `PublicBookCard`, `PublicBookDetail`.

**Landing integration** (`app/page.tsx` + `recently-added-client.tsx`): added an `ItemList` JSON-LD (numberOfItems = total book count, first 10 as `ListItem`s → `/catalog/[id]`) and a "view all N books" link (`landing.recentlyViewAll`, EN/RO/RU) below the existing grid. **No visual/ISR change** to the recently-added section itself.

**Borrow from the catalogue** (`app/catalog/[id]/borrow-cta.tsx`): the amber box on a book page adapts to the viewer. State comes from `getCatalogBorrowState(bookId, userId)` in `lib/db/books.ts` (server-only; the owner's id is never sent to the browser):
- logged out → "Create an account" / "Log in" links to `/signup?next=…` / `/login?next=…` (both forms honour a safe relative `next` and keep it when switching between them)
- `own` → link to `/books/[id]`; `lent_out` / `sell_only` (→ Marketplace link) → message only; `pending` (or just sent) → "Open Messages"
- `can_request` → the shared `BorrowButton` (`friends/[id]/borrow-button.tsx`, `source="catalog"`, no `ownerId`); if `isFriend` is false a note says the owner also gets a friend request
Any logged-in user can request any lendable book (product decision Dec 2026) — the request opens a chat with the owner, so the owner's identity is revealed to requesters.

**Home page cards** (`recently-added-client.tsx`) link to each book's catalogue page (`bookPath`).

**Freshness:** `addBook()` / `addBookForce()` call `revalidatePath('/catalog')` (alongside `/` and `/books`).

**Caveat — static vs dynamic:** because locale is cookie-based (`i18n/request.ts` reads `cookies()`), every page calling `getTranslations` renders dynamically. So the `revalidate`/`generateStaticParams` on the catalogue pages are effectively no-ops (same as the landing/marketplace pages). Crawlers still get fully-rendered HTML with correct metadata/JSON-LD per request; this only means the pages aren't served from a static ISR cache. True static ISR would require decoupling these pages from the locale cookie (e.g. a `[locale]` routing layer).

## Key decisions and why

- **App Router over Pages Router** — App Router is the current Next.js standard; better for server components and server actions
- **Server Actions for mutations** — simpler than API routes for this app's needs; reduces boilerplate
- **`profiles` table separate from `auth.users`** — Supabase's `auth.users` is not directly accessible from the client for security reasons; `profiles` is the public-facing user table
- **`status` field on books** — simple text enum instead of a join; fast to query, easy to understand
- **`proxy.ts` for session refresh** — Supabase requires the session to be refreshed on every request; the proxy intercepts all non-static requests to do this
- **User search via API route** — `/api/users/search` rather than a server action, because search is a GET with a query param called from a client component
