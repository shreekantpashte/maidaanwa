# Plan

## Goal

An auction website that any society tournament can use. KYS Club Season 2 (10 Jan 2027, 7 PM) is the first real auction.

## Step 1: the auction (this version)

- Organiser: Google sign-in, create an auction, set the rules, add teams, paste or upload players.
- Captain: private link, accept the rules, one big bid button showing the next amount.
- Everyone: live page for phones and the big screen, with every team's money left, sounds and a public record of every bid.
- Practice mode that can be cleared and repeated. A real auction can run only once.
- Player photos and team logos, if the organiser wants them.
- Rules in English, Hindi and Marathi. The other screens are in English for now.

## Decisions

| Decision | Why |
|---|---|
| Amounts look like rupees, but are pretend money | It stays a game, not betting. At most ₹1 Cr per team. Never let teams buy more with real money. |
| One separate database | KYS members' phone numbers and payments stay in the KYS database. Only names, groups and roles come here. |
| Captains use a link, not an account | Works for captains without Gmail. The link locks to one phone, so the organiser cannot secretly bid as a captain. |
| 6 to 15 players per team, 1 to 10 groups, prices set automatically | Bigger teams get lower prices, so the money lasts. Every group is shared equally and team sizes differ by at most one. |
| One bid button with a fixed next amount | No typing mistakes and no jump bids. |
| Rules checked in the database | A changed web page or a slow phone cannot break them. |

## Step 2: selling it (after KYS)

- Name: maidaanwa.in. Buy the web address and check that nobody else uses the name. The marketing pages and the app share this one website.
- Home page for organisers, prices, terms and privacy policy.
- Payment per auction, first by UPI and approved by hand.
- Limit who can run large auctions for free. **Until then anyone with a Google account who finds the site can create an auction.**

Suggested prices: 2 teams free, 4 teams ₹999, 8 teams ₹1,999. Other sites charged ₹1,500 to ₹1,999 for 4 teams in December 2026. Ask two or three organisers before fixing these.

## Tournament features, one by one

| # | Feature | State |
|---|---|---|
| 1 | Tournaments, teams and squads (also from an auction), groups, fixtures, results, points table with Net Run Rate, knockout rounds, public page | Built, tested on this computer |
| 2 | Co-organisers and scorers, invited with a link that works once | Built, tested on this computer |
| 3 | Toss, playing XI, umpires, public record of every result change | Built, tested on this computer |
| 4 | Announcements and schedule text ready for WhatsApp | Built, tested on this computer |
| 5 | Players and teams register themselves | Next |
| 6 | Ball-by-ball scoring, scorecards, undo | |
| 7 | Player statistics and leaderboards | |

Limits of feature 1: cricket only; at most 20 tournaments per account, 32 teams, 25 players in a team; no banner; rain-shortened matches use the full overs for Net Run Rate; the organiser enters live totals by hand.

## Later, only if customers ask

WhatsApp messages, sold posters, YouTube overlay, other sports, Hindi and Marathi screens.
