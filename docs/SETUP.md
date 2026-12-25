# Setup

Use new accounts or new projects for everything here. Never share a password, the Supabase **secret / service_role** key or the Google **client secret** in chat.

## 1. Supabase (database)

1. supabase.com → **New project**. Region: Mumbai. Keep **Data API** on. Save the database password yourself.
2. **SQL Editor** → paste all of `supabase/schema.sql` → **Run**. Then do the same with all of `supabase/tournaments.sql`. Run each file once only, in this order, in an empty project.
3. **Project Settings → API**: copy the **Project URL** and the **publishable (anon)** key. These two are safe to share.

## 2. Google sign-in (for organisers only)

1. console.cloud.google.com → new project → **OAuth consent screen**: External, app name, your email. Then **Publish app**.
2. **Credentials → Create OAuth client ID → Web application**.
3. Authorised redirect URI: `https://YOUR-PROJECT.supabase.co/auth/v1/callback`
4. Supabase → **Authentication → Providers → Google**: turn on and paste the client ID and client secret there. Nowhere else.
5. In the same list open **Email** and turn it off. Only Google sign-in is used.

## 3. GitHub (code)

1. github.com → **New repository**, empty (no README). **Private** is better, because this is a product you want to sell.
2. Share the repository address, so the code can be pushed.

## 4. Vercel (website)

1. vercel.com → **Add New → Project** → choose the repository. It finds Astro by itself.
2. **Environment Variables**, before the first deploy:
   - `PUBLIC_SUPABASE_URL` = Project URL
   - `PUBLIC_SUPABASE_ANON_KEY` = publishable key
3. Deploy and copy the website address. If you change a variable later, deploy again.

## 5. Connect them

Supabase → **Authentication → URL Configuration**:
- Site URL: `https://YOUR-SITE.vercel.app`
- Redirect URLs: `https://YOUR-SITE.vercel.app/**`

## 6. Check

1. Open `/organiser/`, sign in and create a test auction with 2 teams and 12 players.
2. Open each captain's link on a different phone and accept the rules.
3. Start a practice. A bid on one phone should appear on the others within about a second.

## On your own computer, without any account

Run `npm run demo` in one window and `npm run dev` in a second one, both without a `.env` file. Open the address that `npm run dev` shows and add `/organiser/`. The sign-in button works with one click, without a Google account.
