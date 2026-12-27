# Setup

Use new accounts or new projects for everything here. Never share a password, the Supabase **secret / service_role** key or the Google **client secret** in chat.

## 1. Supabase (database)

1. supabase.com → **New project**. Region: Mumbai. Keep **Data API** on. Save the database password yourself.
2. **SQL Editor** → paste all of `supabase/schema.sql` → **Run**. Then do the same with all of `supabase/tournaments.sql`, then all of `supabase/payments.sql`, and then all of `supabase/plan-year.sql`. Run each file once only, in this order, in an empty project.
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

### Or Cloudflare (its free plan has no rule against a site that sells)

Both can run at the same time with the same database.

1. dash.cloudflare.com → sign up → **Workers & Pages → Create → Import a repository** → connect GitHub and choose the repository.
2. Project name: `maidaanwa` (it must be the same as in `wrangler.jsonc`). Build command: `npm run build`. Deploy command: `npx wrangler deploy`.
3. **Build variables**: the same two as above, `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY`. Then deploy.
4. Open `/connection.json` on the new address. It must show the Project URL, not empty quotes. If it is empty, check step 3 and deploy again.
5. Supabase → **Authentication → URL Configuration → Redirect URLs**: add `https://YOUR-NEW-ADDRESS/**`.
6. The next day: the Worker → **Logs**. The timed job runs every 3 hours, so a free database is used every day. It must show no errors.

## 5. Connect them

Supabase → **Authentication → URL Configuration**:
- Site URL: `https://YOUR-SITE.vercel.app`
- Redirect URLs: `https://YOUR-SITE.vercel.app/**`

## 6. Check

1. Open `/organiser/`, sign in and create a test auction with 2 teams and 12 players.
2. Open each captain's link on a different phone and accept the rules.
3. Start a practice. A bid on one phone should appear on the others within about a second.

## 7. Payments

1. Sign in once on the website, so your account exists.
2. Supabase → **SQL Editor** → run this with your own Google email. It must answer with one row. Do not save your email in this repository.
   ```sql
   insert into admins select id from auth.users where lower(email) = lower('YOUR-GOOGLE-EMAIL') returning 'You are the site owner now' as result;
   ```
3. On the website: **Account and history → Payments admin** → save your UPI ID. Until then everything is free. An empty UPI ID switches payments off again.
4. For each payment, check your bank app for the amount and the reference number, then press **Approve**. The site owner's own account never pays. For a refund, send the money in your UPI app first, then press **Money returned** and write its UTR.
   Before you sell: fill `SELLER` in `src/data/brand.ts`. The legal pages show it.
5. Prices are in `src/lib/plans.ts` and in `price_of` in `supabase/payments.sql`. Change both.

## 8. Free plans: what to do every week

1. **Payments admin → Backup → Download backup.** The free database plan makes no backups. Keep the file private. The PDF guides and `private/` are not in it.
2. Supabase → **Usage**: the free plan has 5 GB of data (egress) each month. Take the paid plan at about 3 GB, at about 5 sales in a month, or before a big paid event.
3. Read every email from Supabase. It writes before it pauses a project.

To restore: the file brings back every row that was deleted after the backup and changes no other row. Try it on a practice database first.

## On your own computer, without any account

Run `npm run demo` in one window and `npm run dev` in a second one, both without a `.env` file. Open the address that `npm run dev` shows and add `/organiser/`. The sign-in button works with one click, without a Google account.

## Help and PDF guides (paid)

The answers and the guides are not in this public repository. They are in the folder `private/` on the owner's computer only, so keep a copy of it.

1. `node private/build.mjs` makes `private/run-this.sql`: plan-year.sql, corrections.sql, scoring.sql, free-demo.sql, refunds.sql, partners.sql, demos.sql, listing.sql, records.sql, short-matches.sql, playoffs.sql, backup.sql, draw.sql and all answers. Paste it in the Supabase SQL Editor and run it. Running it again is safe.
2. In Supabase open **Storage → guides** and upload `private/auction-guide.pdf` and `private/tournament-guide.pdf`. Keep the names and keep the bucket private.
3. To change an answer: edit `private/topics.txt`, then do step 1 again. For new PDFs run `node private/guide.mjs logo.webp` and upload them again.
