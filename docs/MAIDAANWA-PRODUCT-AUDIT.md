# MAIDAANWA: product and technical audit

Date: 25 December 2026. Code version: commit `a8a734b`. No application code, database schema or setting was changed for this audit.

**How to read the evidence**

- **Verified** means it was run: the project's tests, attack scripts against the real `supabase/schema.sql` in a local Postgres (PGlite), or a check in Chrome.
- **From code** means it was read, not run.
- **Not verified** means it needs the real Supabase, Google or real phones. The website is not online yet, so nothing here was tested on the internet.
- `schema:110` means line 110 of `supabase/schema.sql`. Other short names are files in `src/scripts/`, `src/lib/` and `src/pages/`.

---

**Update, after the audit:** BUG-1 is fixed. The rest of this report describes commit `a8a734b`, so line numbers may now differ by a few lines. Since then, tournaments, groups, fixtures, results, points tables and a public tournament page were also built. The current state is in the feature table in `docs/PLAN.md`; the matrix below is not updated.

---

## 1. Executive summary

**MAIDAANWA today is a player auction app. It is not yet a tournament management platform.** The auction part is strong. Tournaments, fixtures, matches, scoring, points tables and announcements do not exist at all: there are no screens and no database tables for them.

| Question | Answer |
|---|---|
| Ready for the KYS auction on 10 January? | **Not yet, but close.** Put it online, and hold a practice on real phones. |
| Ready to sell as an auction app? | **No.** It first needs usage limits, delete functions, a privacy policy and terms, paid hosting and backups. |
| Ready to sell as a tournament platform? | **No.** Most of that product is not built. |

**What is good (verified)**

- One organiser cannot read or change another organiser's setup. All 14 owner functions refused both another signed-in organiser and a visitor.
- Money limits, timer, team size and random order are decided in the database, not on phones.
- Hidden script code in tournament, team, captain and player names, and in a cancel reason, did not run on any page tested.
- No secret key was found in the code or in the git history.

**The five most important problems**

1. Nothing has been tested on the real internet, with Google sign-in or on real phones.
2. A captain can accept rules that changed after they opened the page (BUG-1). **Fixed.**
3. Anyone with an account can create unlimited auctions. A test user created 300 without being stopped (SEC-1).
4. An organiser can use a captain's private link and bid as that captain (SEC-2).
5. An auction is the top level of the database. Teams and players belong to one auction only, so a tournament cannot reuse them. This must change before fixtures and scoring are built (ARCH-1).

No Critical security problem was found. This does not prove that the app is secure: the live setup still needs its own check.

---

## 2. Current architecture

```mermaid
flowchart LR
  O[Organiser: Google account] --> W
  C[Captain: private link] --> W
  G[Guest: live link] --> W
  W[Static Astro website, planned on Vercel] -->|24 allowed functions| F[Postgres functions with all rules]
  F --> T[(auctions, teams, players, lots, log)]
  T -->|'something changed' signal, no data| R[Supabase Realtime]
  R --> W
  W -->|checks again every 2 to 5 seconds| F
```

| Part | How it works | Where |
|---|---|---|
| Website | 5 static Astro pages and plain TypeScript. No own server. | `src/pages`, `src/scripts` |
| API | Browsers call 24 database functions: 8 for everyone, 16 for signed-in organisers only. | `schema:432-439` |
| Tables | 5 tables. Row Level Security is on with **no policies**, and direct access is taken away. | `schema:87-91`, `433` |
| Organiser | Google sign-in through Supabase Auth. Each function checks the owner. | `own()`, `schema:107` |
| Captain | Private link, then a secret key saved on the first phone that accepts. | `accept_rules()`, `schema:234` |
| Guest | Reads by a 10-character code in the live link. | `auction_state()`, `schema:187` |
| Live updates | A signal, then the page loads the state again. Checks every few seconds are the fallback. | `room.ts:132-133` |
| Pictures | Small JPEGs stored inside the database, at most 40,000 characters each. | `schema:6`, `pictures.ts` |

**How a bid works**

```mermaid
sequenceDiagram
  participant P as Captain's phone
  participant D as Database
  participant A as All open pages
  P->>D: place_bid(key, lot, amount)
  D->>D: lock this auction, check time, amount, money, team size
  D->>D: save bid and record together
  D-->>A: "changed"
  A->>D: auction_state()
```

**Proposed, not built:** `organisations → members → tournaments → teams, players, auctions, matches`. See ARCH-1.

---

## 3. Feature implementation matrix

"Implemented" means verified on the local system. For finished features, the priority column says "Done".

### A. Tournament management

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Tournament | Creation and editing | Partial | Only an auction with a tournament name: `create_auction`, `save_rules` | P1 |
| Tournament | Name, logo, description, banner | Partial | Name only: `schema:12` | P1 |
| Tournament | Sport and format selection | Missing | No column or screen | P1 |
| Tournament | Start and end dates | Partial | One auction date: `event_at`, `schema:13` | P1 |
| Tournament | Registration settings | Missing | None | P2 |
| Tournament | Status | Partial | Auction status only: setup, practice, live, finished: `schema:14` | P1 |
| Tournament | Many under one organiser | Partial | Many auctions work: `my_auctions`. No tournaments. | P1 |
| Tournament | Archive and history | Partial | Finished auctions stay listed. No archive or delete. | P1 |
| Tournament | Public page | Partial | Auction page only: `live.astro` | P1 |
| Tournament | Rules and settings | Partial | Auction rules only: `rules.ts`, `save_rules` | P1 |

### B. Organisation and access

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Access | Organiser registration and login | Needs Verification | Google code at `organiser.ts:188`; only the demo login was run | P0 |
| Access | Organiser dashboard | Implemented | List, open, results: `organiser.ts:195` | Done |
| Access | Several organisers or admins | Missing | One `owner_id`: `schema:11` | P1 |
| Access | Role-based access | Partial | Owner, captain and guest are separate. No scorer, umpire or co-organiser. | P1 |
| Access | Captain access | Implemented | `accept_rules`, `place_bid` | Done |
| Access | Player access | Missing | Players have no login or page | P3 |
| Access | Public access | Implemented | `live.astro` | Done |
| Access | Permissions per operation | Partial | Enforced for auctions only | P1 |
| Access | Secure invitation links | Partial | Random and locked to one phone. No expiry, and the organiser can use them (SEC-2). | P1 |
| Access | Account management | Missing | Sign out only. No account or auction deletion. | P1 |

### C. Team management

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Teams | Team registration | Partial | Organiser adds teams. Teams cannot register, and names cannot be edited. | P1 |
| Teams | Logos and branding | Implemented | Logo: `set_picture`. No team colours. | Done |
| Teams | Captain assignment | Partial | A name typed when the team is created. Not editable. | P1 |
| Teams | Player registration | Missing | Organiser enters every player | P2 |
| Teams | Squad management | Partial | Squads come from the auction. No changes afterwards. | P1 |
| Teams | Playing XI | Missing | None | P1 |
| Teams | Team budgets | Implemented | `team_max`, `schema:143` | Done |
| Teams | Team profiles | Partial | A card on the live page only | P2 |
| Teams | Transfer or replacement | Missing | Locked after the start | P1 |
| Teams | Team-wise player statistics | Missing | None | P2 |

### D. Player auction

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Auction | Create and configure | Implemented | `create_auction`, `save_rules` | Done |
| Auction | CSV import | Implemented | Also Excel and paste: `players.ts`, `excel.ts` | Done |
| Auction | Categories and base prices | Implemented | 1 to 10 groups: `schema:20` | Done |
| Auction | Live bidding | Implemented | Rules in the database: `do_bid`, `schema:167` | Done |
| Auction | Real-time bid updates | Needs Verification | Checking every 2 to 5 seconds works. Real Supabase Realtime was never run. | P0 |
| Auction | Timer | Implemented | Database clock: `schema:155`, `181` | Done |
| Auction | Automatic bid steps | Implemented | `next_amount`, `schema:126` | Done |
| Auction | Budget validation | Implemented | `schema:180` | Done |
| Auction | Maximum squad size | Implemented | `has_room`, `schema:133` | Done |
| Auction | Player allocation | Implemented | `close_lot`, `schema:151` | Done |
| Auction | Unsold players | Implemented | Second round, then a random draw: `next_player` | Done |
| Auction | Re-auction | Implemented | Unsold and cancelled players come again. The screen cancels only the latest sale. | Done |
| Auction | Auction history | Implemented | `my_auctions`, `auction_log` | Done |
| Auction | Bid log and transparency | Implemented | `auction_log`. See SEC-2 for one gap. | Done |
| Auction | Pause and resume | Implemented | `pause_auction` | Done |
| Auction | Practice auction | Implemented | `end_practice` | Done |
| Auction | Final team export | Implemented | CSV: `organiser.ts:172` | Done |
| Auction | Large display | Implemented | Full screen in `live.astro`. Not tried on a projector. | Done |
| Auction | Simultaneous auctions | Implemented | Separate data and a separate lock for each auction. Load not tested. | Done |

**Are the rules enforced by the trusted database? Yes, verified.** Phones only show the numbers. A changed web page cannot bid too much, too late or for another team without that team's key.

### E. Groups and fixtures

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Fixtures | Group creation | Missing | "Groups" in the app are player groups, not team groups | P1 |
| Fixtures | Team assignment to groups | Missing | None | P1 |
| Fixtures | Round-robin fixtures | Missing | None | P1 |
| Fixtures | Knockout fixtures | Missing | None | P1 |
| Fixtures | League and playoffs | Missing | None | P1 |
| Fixtures | Semi-finals and finals | Missing | None | P1 |
| Fixtures | Automatic generation | Missing | None | P1 |
| Fixtures | Manual editing | Missing | None | P1 |
| Fixtures | Dates, times, venues | Missing | None | P1 |
| Fixtures | Match status | Missing | None | P1 |
| Fixtures | Rescheduling | Missing | None | P1 |
| Fixtures | Points table | Missing | None | P1 |
| Fixtures | Net Run Rate | Missing | None | P1 |
| Fixtures | Tie-breaking rules | Missing | None | P1 |
| Fixtures | Tournament progression | Missing | None | P2 |

### F. Match management

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Match | Creation | Missing | No match table | P1 |
| Match | Team and playing XI selection | Missing | None | P1 |
| Match | Toss | Missing | None | P2 |
| Match | Umpire and scorer assignment | Missing | None | P2 |
| Match | Status management | Missing | None | P1 |
| Match | Innings management | Missing | None | P2 |
| Match | Start and end controls | Missing | None | P2 |
| Match | Results | Missing | None | P1 |
| Match | Result verification | Missing | None | P2 |
| Match | History | Missing | None | P1 |

### G. Live scoring and scorecards

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Scoring | Ball-by-ball | Missing | None | P2 |
| Scoring | Runs, boundaries, extras | Missing | None | P2 |
| Scoring | Wickets and dismissal types | Missing | None | P2 |
| Scoring | Overs and innings | Missing | None | P2 |
| Scoring | Batter statistics | Missing | None | P2 |
| Scoring | Bowler statistics | Missing | None | P2 |
| Scoring | Partnerships | Missing | None | P3 |
| Scoring | Fall of wickets | Missing | None | P3 |
| Scoring | Complete scorecard | Missing | None | P2 |
| Scoring | Live match updates | Missing | None | P2 |
| Scoring | Match summary | Missing | None | P2 |
| Scoring | Undo and correction | Missing | None | P2 |
| Scoring | Scoring history and audit trail | Missing | None | P2 |

### H. Points and analytics

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Points | Points table | Missing | None | P1 |
| Points | Wins, losses, draws | Missing | None | P1 |
| Points | Points calculation | Missing | None | P1 |
| Points | Net Run Rate | Missing | None | P1 |
| Points | Top run scorers | Missing | None | P2 |
| Points | Top wicket takers | Missing | None | P2 |
| Points | Highest individual scores | Missing | None | P2 |
| Points | Best bowling figures | Missing | None | P2 |
| Points | Player of the match | Missing | None | P2 |
| Points | Tournament leaderboards | Missing | None | P2 |
| Points | Team performance statistics | Missing | None | P3 |

### I. Communication

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Communication | Team announcements | Missing | None | P2 |
| Communication | Match reminders | Missing | None | P2 |
| Communication | Tournament notifications | Missing | None | P2 |
| Communication | Schedule updates | Missing | None | P2 |
| Communication | Venue updates | Missing | None | P2 |
| Communication | Organiser to captain | Partial | A button opens WhatsApp with the bidding link: `organiser.ts:160` | P2 |
| Communication | Team-wise announcements | Missing | None | P3 |
| Communication | Notification history | Missing | None | P3 |

### J. Public portal

| Module | Feature | Status | Evidence | Priority |
|---|---|---|---|---|
| Portal | Public landing page | Partial | Product home page and one live page per auction | P1 |
| Portal | Tournament overview | Missing | None | P1 |
| Portal | Registered teams | Partial | Auction teams on the live page | P1 |
| Portal | Player squads | Implemented | Live page after the auction | Done |
| Portal | Auction results | Implemented | Live page keeps teams and the full record | Done |
| Portal | Groups and fixtures | Missing | None | P1 |
| Portal | Live scores | Missing | None | P2 |
| Portal | Match scorecards | Missing | None | P2 |
| Portal | Points table | Missing | None | P1 |
| Portal | Player rankings | Missing | None | P2 |
| Portal | Tournament results | Missing | None | P1 |
| Portal | Shareable tournament URLs | Partial | Auction link only: `/live/?a=code` | P1 |

### Totals

| Module | Implemented | Partial | Missing | Needs verification |
|---|---|---|---|---|
| A. Tournament management | 0 | 8 | 2 | 0 |
| B. Organisation and access | 3 | 3 | 3 | 1 |
| C. Team management | 2 | 4 | 4 | 0 |
| D. Player auction | 18 | 0 | 0 | 1 |
| E. Groups and fixtures | 0 | 0 | 15 | 0 |
| F. Match management | 0 | 0 | 10 | 0 |
| G. Live scoring and scorecards | 0 | 0 | 13 | 0 |
| H. Points and analytics | 0 | 0 | 11 | 0 |
| I. Communication | 0 | 1 | 7 | 0 |
| J. Public portal | 2 | 3 | 7 | 0 |
| **All 118 features** | **25** | **19** | **72** | **2** |

### SaaS readiness: the 14 questions

| # | Question | Answer |
|---|---|---|
| 1 | Can many organisers work independently? | **Yes, for auctions.** Verified with two organisers. |
| 2 | Can one organiser have many tournaments? | Many auctions, yes. Tournaments do not exist. |
| 3 | Is customer data isolated? | **Yes**, by the owner check in each function. |
| 4 | Can an organiser reach another's data? | Private actions: **no**, all 14 refused. Public auction data can be read by anyone who has its code, by design. |
| 5 | Is Row Level Security correct? | On for all tables, with no policies, so direct access is closed. The function checks are the real protection. |
| 6 | Are permissions checked on the server? | **Yes**, in the database. |
| 7 | Are invitation links protected? | Partly. Random and one phone only, but no expiry and visible to the organiser (SEC-2). |
| 8 | Are sensitive actions protected? | Against strangers, yes. Against abuse by account holders, no (SEC-1). |
| 9 | Are changes made as one transaction? | **Yes**, each function succeeds or fails as a whole. |
| 10 | Can simultaneous actions conflict? | Designed against it: each auction is locked during a change. True parallel connections are **not verified**. Scoring does not exist. |
| 11 | Rate limits and abuse prevention? | **No.** At most 30 teams and 500 players per auction, nothing else. |
| 12 | Audit logs? | A good public auction record. No log of settings, sign-ins or administration. |
| 13 | Backup and recovery? | **No plan.** |
| 14 | Can it scale? | Fine for one club. Many guests at once is a risk on free plans (PERF-1). |

**Single-customer assumptions that would cause trouble**

- One owner per auction. If that person is ill or loses the Google account, nobody else can run it.
- Only cricket roles, only India time (`organiser.ts:97`), and only pretend money up to ₹1 Cr.
- No plans, payments, limits per customer, support access or admin page.
- `docs/AUCTION-DAY.md` is written for KYS Club only.

---

## 4. Security findings

### Medium and High

**SEC-1. No limits on use. Severity: High before public selling; Low for one private KYS auction.**

- *Where:* `create_auction` (`schema:263`), `set_picture` (`schema:317`), all functions open to visitors.
- *What:* any signed-in user can create unlimited auctions. One test user created 300 in a row. Each auction can hold up to 530 pictures, about 20 MB, and `auction_pics` sends them all in one answer to anyone with the code.
- *Impact:* one person can fill the database or use up the monthly data allowance, and stop the app for every customer.
- *Fix:* a limit of auctions per account in `create_auction`, a total picture limit per auction, and approval or payment for larger auctions. Later, move pictures to Supabase Storage.

**SEC-2. The organiser can bid as a captain. Severity: Medium.**

- *Where:* `team_links` (`schema:326`), `accept_rules` (`schema:234`).
- *What:* verified. The organiser can see each unused link, open it first, and bid. The record then shows a normal captain's bid (`by_organiser: false`). The organiser can also make a new link later; that is shown in the record, but the bids after it look normal.
- *Impact:* unfair auctions and disputes. `docs/PLAN.md` says "the organiser cannot secretly bid as a captain", which is too strong.
- *What limits it today:* the real captain finds the link already used, and acceptance is in the public record.
- *Fix now:* correct the document, and ask each captain to confirm "ready" on their own phone before the start. *Later:* a captain sign-in or a code sent to the captain's own phone.

**SEC-3. Anyone can send false "changed" signals. Severity: Medium. From code and Supabase documents, not verified live.**

- *Where:* `ping()` (`schema:97`, last value `false` means public channel), `room.ts:132`.
- *What:* with Supabase's default setting, anyone holding the public key can send messages on a public channel. The key is in every web page.
- *Impact:* no data is exposed and no bid can be faked. But an attacker can make every open page load again and again during an auction.
- *Fix:* private channels where only the database may send. Also make pages ignore signals that come too quickly.

**SEC-4. Email sign-up may be left open. Severity: Medium. Not verified.**

- *Where:* `docs/SETUP.md`, section 2, which only explains how to turn Google on.
- *What:* new Supabase projects normally have the Email provider on. The app has no email form, but anyone could then create accounts directly with the public key.
- *Impact:* makes SEC-1 easier, because no Google account is needed.
- *Fix:* add one setup step: turn the Email provider off, and check it.

**SEC-5. No security headers. Severity: Medium.**

- *Where:* there is no `vercel.json` in the project.
- *What:* no Content Security Policy and no rule against showing the site inside another website. The organiser's session and captain's key are in browser storage, so any future script bug could steal them.
- *Fix:* add headers in `vercel.json`. Test pictures afterwards, because the pages use `data:` and `blob:` addresses.

**SEC-6. Personal data has no delete function. Severity: Medium.**

- *Where:* no delete function exists for auctions or accounts. In the page, a photo can only be replaced.
- *What:* names and photos stay public for anyone with the link, without an end date. Players may include children.
- *Fix:* "Delete auction", "Remove photo", a retention period and a privacy policy. Get legal advice on Indian data protection rules.

### Low

| ID | Finding | Where | Fix |
|---|---|---|---|
| SEC-7 | `npm audit` shows 5 warnings (2 high, 3 moderate), all through Astro's SVG tool. It is used when building our own files, not by visitors. **Do not run `npm audit fix --force`:** it would move Astro from version 7 back to 5. | `package-lock.json` | Update Astro when a fix is released |
| SEC-8 | 31 functions use `search_path = public` without `pg_temp` last. No way to abuse it was found, because browsers cannot create temporary tables. | `schema.sql` | Add `pg_temp` |
| SEC-9 | Unknown database errors are shown to the user as they are. | `supabase.ts:25` | Show a general message and log the detail |
| SEC-10 | A finished auction still accepts new links and acceptances. A test added 2 record rows after the finish. The result cannot change. | `schema:234`, `330` | Refuse when finished |
| SEC-11 | A build without settings succeeds, but the website then looks for a database on the visitor's own computer. | `supabase.ts:4` | Make the build fail |
| SEC-12 | Live codes have no protection against guessing. With about one million million possible codes, the risk is small. | `schema:10` | Rate limit later |

### Checked, no problem found

| Area | Result |
|---|---|
| SQL injection | No SQL is built from text in the schema |
| Script injection (XSS) | Names, captains, roles and cancel reason tested in Chrome on 4 pages; nothing ran |
| Another customer's IDs (IDOR) | Refused or no effect. Forged owner, code and status in `save_rules` were ignored. |
| CSRF | No sign-in cookies; the key is sent in a header |
| File upload | Only small JPEG, PNG or WebP data is accepted; SVG and extra code are refused |
| Storage buckets | Not used |
| Secrets | None in code or history. `.env` is ignored by git. |
| Passwords | None stored; Google handles them. Brute force on random links is not practical. |
| Logs | The app writes no personal data to a log. It has no error logging at all (ARCH-4). |
| Demo login | Not part of the real build |

---

## 5. Architecture issues

| ID | Issue | Why it matters | Recommendation |
|---|---|---|---|
| ARCH-1 | An auction is the top level. Teams and players belong to one auction (`schema:35`, `47`). | A tournament needs the same teams in auction, fixtures and scoring. | Before building fixtures, add `organisations`, `members` and `tournaments`. Keep the auction functions as they are and connect them. |
| ARCH-2 | No database migrations. `schema.sql` can be run only once, in an empty project. | After going live, every change needs a safe update without losing data. | Start numbered Supabase migrations with the first live version. |
| ARCH-3 | No separate test project. | Changes would be tried on real customers' data. | One Supabase project for testing, one for real use. |
| ARCH-4 | No error reporting or uptime check. | You would hear about a failure from a customer during an auction. | Add an uptime check and simple error reporting. |
| ARCH-5 | No automatic checks when code is pushed. | A broken version could go live. | Run `npm test` and the build on GitHub before each release. |
| ARCH-6 | The highest-bid formula exists in SQL and twice in TypeScript (`explain.ts:5`, `bid.ts:80`). | They could become different later. | Acceptable: the database decides, and a test compares it with `explain.ts`. The one in `bid.ts` has no such test. |

**Technology:** keep Astro, Supabase and database functions. There is no technical reason to change them. Rules in the database are also a good base for scoring.

**Unused code:** no unused exported function was found. The two old guide PDFs in `docs` are outdated and not in git.

### Performance and reliability

| ID | Finding | Evidence |
|---|---|---|
| PERF-1 | **Many guests.** Each open guest page made 4 requests in 10 seconds while idle, even when live signals work. 200 guests make about 80 requests per second, plus about 400 extra after every bid. | Measured on the fallback check. The code runs it all the time (`room.ts:133`). The 200-guest numbers are calculated. |
| PERF-2 | Free Supabase allows 200 live connections and 100 live messages per second. A signal to more than 100 pages may pass that limit. Pages then fall back to checking every 5 seconds. | Supabase documents |
| PERF-3 | The database answer is small and quick: 3.8 KB and 9 ms for 28 players; 53 KB and 37 ms for 450 players. | Measured on this computer; Supabase will differ |
| PERF-4 | Shared page code is 240 KB, or 64 KB compressed, mostly the Supabase library. Fine for 4G. | Measured |
| PERF-5 | After network loss, a clear message appears, and the page recovers without a reload. A reload keeps the captain signed in. | Verified in Chrome |
| PERF-6 | The full record is drawn again after each bid. No problem for club size; may be slow with hundreds of players. | From code |
| PERF-7 | Missing pages show Astro's or the host's plain 404 page, not one in our design. | No `404.astro` |

*Recommendation:* check less often while live signals work, and test with 50 to 100 open pages before a larger event.

---

## 6. Missing documentation

| Document | Status | What to do | When |
|---|---|---|---|
| README.md | Exists, good | Say clearly that only auctions are built | P1 |
| ARCHITECTURE.md | Missing | Start from section 2 of this report | P1 |
| SECURITY.md | Missing | Start from section 4; add how to report a problem | P1 |
| DATABASE.md | Missing; the schema has good comments | Tables, functions, who may call what | P1 |
| API.md | Missing | The 24 functions, inputs, answers and errors | P2 |
| FEATURES.md | Missing | Use the matrix in section 3 | P2 |
| DEPLOYMENT.md | Partly in `docs/SETUP.md` | Add: Email provider off, own domain, releases, going back to an old version | **P0** |
| ENVIRONMENT.md | Covered by `.env.example` and SETUP | Only 2 settings; a section in DEPLOYMENT is enough | P2 |
| TESTING.md | Missing | Include the real-phone checklist | P1 |
| BACKUP-AND-RECOVERY.md | Missing | Before and after each auction; practise one restore | **P0** |
| CHANGELOG.md | Missing; git history only | Start with the first live version | P2 |
| ROADMAP.md | Partly in `docs/PLAN.md` | Replace with section 9 after you approve it | P1 |
| CONTRIBUTING.md | Missing | Needed when a second developer joins | P3 |
| PRIVACY.md | Missing | Must match SEC-6; legal review | P1, before selling |
| TERMS.md | Missing | Structure only; a lawyer must write the final text | P1, before selling |

**Existing documents with mistakes**

- `docs/PLAN.md`: the claim about secret bidding is too strong (SEC-2).
- `tests/mock-server.mjs`, line 2: says the test organiser is signed in automatically. It now needs one click.
- `docs/SETUP.md`: does not mention email sign-up, backups or moving to your own domain.

---

## 7. Critical bugs

No bug was found that gives a player to the wrong team or lets a team spend too much. These could still disturb a real tournament:

**BUG-1. A captain can accept rules they have not seen. Priority P0. Verified. FIXED after the audit:** the database now refuses an old version, and the page shows the new rules.
The captain opens the link and reads the rules. The organiser then changes them. The captain presses "I accept", and the database records acceptance of the **new** rules. In the test, the limit became ₹90 Lakh and the clock 5 seconds, and the team was still marked ready.
*Where:* `schema:234`, `bid.ts:16-25`. *Fix made:* the rules have a version number, sent with the acceptance.

**BUG-2. Changing the web address disconnects every captain. Priority P0. From code.**
The captain's key is saved for one web address only. If captains accept on the free Vercel address and you then move to `maidaanwa.in`, their phones lose the key and the link says "already used". *Avoid it:* decide the address before sending links, or send new links after moving.

**BUG-3. Opening the link in WhatsApp's own browser. Priority P0 to check. Not verified.**
WhatsApp may open links in a small browser with separate storage. If the captain later uses Chrome or Safari, the link looks used. Safari can also delete saved data after 7 days without a visit. *Fix now:* test on Android and iPhone, and tell captains to use the same browser each time. "New link" repairs it.

**BUG-4. Deleting an organiser's account deletes the "permanent" record. Priority P1. Verified.**
Deleting the user in Supabase removes their auctions, teams, players and the full bid record. *Where:* `schema:11`. *Fix:* decide what must be kept, then block or archive.

**BUG-5. The team size can change after acceptance. Priority P1. Verified.**
Changing only "players per team" or the player list does not ask captains to accept again (`schema:281`). *Fix:* include it, or show captains the final numbers before the start.

**BUG-6. Spelling mistakes cannot be corrected. Priority P1. From code.**
Team, captain and player names can only be removed and added again, and not at all after the start.

---

## 8. Missing features

In the order that makes sense, because each step uses the one before:

1. **Tournament base:** organisation, co-organisers, tournament, teams and players that can be used again.
2. **Fixtures and results:** team groups, fixtures, venues, final scores, points table and Net Run Rate.
3. **Public tournament page:** teams, fixtures, results and table under one link.
4. **Business functions:** plans, payment, usage limits, admin page, delete and export, help.
5. **Registration and messages:** player registration and WhatsApp-ready announcements.
6. **Live scoring:** ball by ball, scorecards, statistics and correction of mistakes.

**Our advice:** build live scoring last. It is the largest and hardest part, and free scoring apps already exist. Entering only the final score of each match gives you points tables and Net Run Rate for much less work. First ask 3 to 5 organisers what they would pay for.

---

## 9. Development roadmap

### P0: before the KYS auction on 10 January

| # | Task | Who |
|---|---|---|
| 1 | GitHub, Supabase, Google sign-in and Vercel online | You sign in, I guide |
| 2 | Decide the final web address before sending links (BUG-2) | You |
| 3 | ~~Fix acceptance of old rules (BUG-1)~~ Done | Me |
| 4 | Turn off email sign-up and check it (SEC-4) | You, I guide |
| 5 | Practice on real Android and iPhones with live updates and bids at the same moment (BUG-3) | You and captains, by 5 January |
| 6 | Save a copy of the data before and after the auction. Keep the KYS lucky draw as backup. | You, I guide |
| 7 | Free Supabase projects can be paused after a week of low use. Open the project often before 10 January. | You |

### P1: before the first paying customer

| # | Task |
|---|---|
| 1 | Usage limits (SEC-1), protected live signals (SEC-3), security headers (SEC-5) |
| 2 | Delete auction, photo and account; privacy policy and terms (SEC-6, BUG-4) |
| 3 | Paid hosting: Vercel's terms allow the free plan only for personal or non-commercial use. Paid Supabase gives daily backups and no pausing. |
| 4 | Migrations, test project, automatic checks, error reporting (ARCH-2 to ARCH-5) |
| 5 | Marketing page, prices, contact and payment approved by hand |
| 6 | Tournament base with co-organisers (ARCH-1), then fixtures, final scores and points table |
| 7 | Public tournament page, editing of names, essential documents |

### P2: after the first customers

Live scoring, scorecards and leaderboards; player registration; announcements; online payment; pictures in Storage; fewer requests (PERF-1); Hindi and Marathi screens.

### P3: future

Player logins, other sports, sold posters, video overlay, advanced statistics.

---

## 10. Production readiness scorecard

The scores are a judgement, not a measurement. 10 means ready for many paying customers.

| Area | Auction only | Full tournament SaaS | Reason |
|---|---|---|---|
| Product completeness | 9 | 2 | The auction is nearly complete. Fixtures, matches, scoring and points do not exist. |
| Security | 7 | 5 | Strong separation and rules in the database. No usage limits, headers or live check. |
| Architecture | 8 | 4 | Simple and clear. The database needs a tournament level. |
| Database | 8 | 4 | Good constraints, locks and transactions. No migrations. |
| Performance | 6 | 4 | Fast here. Never tested with many real connections. |
| Testing | 6 | 3 | Strong rule tests. No browser tests in the project, no real-phone or parallel test. |
| Documentation | 6 | 3 | Good user guide and setup. Backup, privacy, security and terms are missing. |
| Deployment readiness | 3 | 2 | Not online. No backup, monitoring or automatic checks. |

### Critical user journeys

| # | Journey | Result |
|---|---|---|
| 1 | Organiser creates an account | Not verified: only the demo login was run |
| 2 | Creates a tournament | Auction only |
| 3 | Adds teams and players | Works, tested |
| 4 | Creates an auction | Works, tested |
| 5 | Captains join by link | Works in Chrome; BUG-2 and 3 remain |
| 6 | Many bidders at once | 8 teams, 20 rounds, same amount: always one winner. The test database runs requests one by one, so a real parallel test is still needed. |
| 7 | Players allocated correctly | Works, tested in many complete random auctions |
| 8 | Groups and fixtures | Missing |
| 9 | Scorer runs a match | Missing |
| 10 | Results update the points table | Missing |
| 11 | Public sees live scores and results | Auction results only |
| 12 | Unauthorised access | Refused, tested |

### Tests still to add

1. Browser tests inside the project. Today's Chrome checks were temporary scripts and are not saved in it.
2. Real parallel bids on a Supabase test project.
3. 50 to 100 open guest pages during a practice.
4. Sign-in ending in the middle of an auction, and two organiser windows at once.
5. Restoring a backup.

### Not checked in this audit

Live Supabase, Google and Vercel settings; real phones; screen readers; TypeScript type check (the tool is not installed in the project); legal compliance; whether the name or domain is free.

**Sources for hosting facts, read 25 December 2026:** [Supabase pricing](https://supabase.com/pricing), [Supabase pausing](https://supabase.com/kb/faqs/platform/free-project-pausing), [Supabase Realtime limits](https://supabase.com/docs/guides/realtime/limits), [Supabase Realtime settings](https://supabase.com/docs/guides/realtime/settings), [Vercel terms](https://vercel.com/legal/terms), [Safari storage rules](https://webkit.org/tracking-prevention/). Check prices and limits again before you buy.
