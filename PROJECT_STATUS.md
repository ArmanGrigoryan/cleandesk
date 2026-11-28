# PROJECT_STATUS – 09 CleanDesk

**Status:** complete except the limitations below.

## Links
- Repo: https://github.com/ArmanGrigoryan/cleandesk (branch `main`)
- Live demo: https://cleandesk-five.vercel.app (Vercel Hobby + Neon free Postgres, eu-central-1)
- Demo logins (fake): `owner@cleandesk.demo` (owner), `dispatch@cleandesk.demo` (dispatcher), password `demo1234`

## Architecture
Same foundation as 01-08, new domain: ServiceType/PropertyType/Frequency/AddOn (pricing rules), ServiceArea, Team, Quote (+QuoteAddOn), Job (visit series). Pure rules in `src/lib/rules.ts` (estimate, minutes, recurrence dates, service area, access notes, visit slot/overlap, workflow); `src/lib/cleaning.ts` re-estimates on the server, converts quotes into job series in one transaction with an advisory lock per team, and enforces the workflow. A DB CHECK keeps visit times inside a day.

## Verified (actually run)
- `npx vitest run`: 35 passed (estimate 9800 / 9996 / +add-ons, minutes rounded to 15, recurrence 7/14/28 days incl. month, year and leap-day crossings, service area prefixes, door-code rejection, slot grid/working day/overlap incl. back-to-back, workflow, client price ignored, outside-area, past/too-far dates, one-off = 1 visit, weekly = 8 visits exactly 7 days apart, biweekly/monthly intervals, team overlap rejected all-or-nothing, later collision in a series rejects the whole series, assign-time overlap check, cancelling frees the team, no cancel once in progress).
- Playwright e2e locally: 4 passed (live estimate EUR 99.96 -> 124.96 with oven and 3 h 30 min, postcode check, door code rejected, request saved, dispatcher sends quote and the customer page follows, weekly series of 8 visits 7 days apart on the customer page, team overlap refused with a clear message and nothing created, dispatch board moves a visit through in progress and completed with no skipping and no cancel once started, cancel series; customer cancel; dispatcher blocked from owner pages; EN/NL/FR homepages).
- Playwright e2e against the production URL: 4 passed.
- `npm run build`, `npx tsc --noEmit`, `npx eslint src prisma` clean; `node scripts/check-i18n.mjs` ok.
- A real bug was found and fixed during e2e: the admin price field used `step="0.5"`, so the browser silently blocked saving a price like 124.96. Cent-level steps are now allowed in this project.

## Known limitations
- No emails/payments/accounts. No customer self-service rescheduling. Dispatch board is per day (no week grid or map).
- Team availability ignores holidays/sick days; every visit of a series has the same start time.
- Accessibility audit / Lighthouse not run; layouts not screenshot-reviewed.
- Demo and production share one Neon database; `npx prisma db seed` resets it. E2E runs leave `e2e-*@example.com` requests behind.

## Next action
Project 10 (FitManager). A polish pass is pending for earlier projects (see PORTFOLIO_TRACKER.md).
