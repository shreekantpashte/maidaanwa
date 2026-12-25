# maidaanwa.in

Live player auctions in pretend rupees, and tournaments with fixtures, results and points tables, for society cricket. Organisers sign in with Google; captains bid from a private link; everyone watches live.

| Document | For |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | What we are building, prices, what comes next |
| [docs/Auction-Guide-3.pdf](docs/Auction-Guide-3.pdf) | Guide with pictures for organiser, captains and viewers (made from `docs/guide/guide.html`) |
| [docs/RULES.md](docs/RULES.md) | Auction rules in English, Hindi and Marathi, to share with captains |
| [docs/MAIDAANWA-PRODUCT-AUDIT.md](docs/MAIDAANWA-PRODUCT-AUDIT.md) | Audit of 25 Dec 2026: what works, what is missing, security, roadmap |
| [docs/SETUP.md](docs/SETUP.md) | New Supabase, Google sign-in, GitHub and Vercel, step by step |
| [docs/AUCTION-DAY.md](docs/AUCTION-DAY.md) | Checklist for the practice and the auction day |

## Run it on your computer

`npm install`, then `npm run mock` (practice database, no Supabase needed) and `npm run dev` in a second terminal.
`npm run demo` instead of `mock` opens a ready IPL-style auction: you run it and are captain of Mumbai Indians, the computer bids for the other teams. Open `/organiser/` (the sign-in button works with one click) `/live/?a=ipldemo` (guest view) and `/tournament/?t=iplcup` (tournament page). Photo credits: [tests/demo/CREDITS.md](tests/demo/CREDITS.md).
`npm test` checks the auction rules. `npm run rules` rewrites docs/RULES.md after changing `src/lib/rules.ts`.

## How it is built

- Astro static pages with a Supabase database, the same as the KYS Club site.
- `supabase/schema.sql` holds every rule. Browsers cannot read or write any table; they only call checked functions.
- `supabase/tournaments.sql` does the same for tournaments. `src/lib/fixtures.ts` decides who plays whom; the database checks every result and makes the points table.
- `supabase/scoring.sql` keeps every ball; the score of a match is the sum of its balls. `src/lib/scoring.ts` makes the batting and bowling cards.
- `src/scripts/room.ts` keeps a page in step: a live "changed" message, plus a check every few seconds as a fallback.
- The name is in `src/data/brand.ts`, the colours at the top of `src/styles/global.css`.
