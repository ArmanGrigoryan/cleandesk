# CleanDesk – cleaning quotes and scheduling demo

A demo cleaning company website with an instant, non-binding estimate, recurring visits and a dispatch board. **Fictional business, demo data only.**
Languages: English (default), Dutch, French (`/en`, `/nl`, `/fr`).

## What it does
- **Customer:** choose the type of cleaning (home, deep, office, move-out), property type, rooms, size, frequency (one-off, weekly, every 2 weeks, every 4 weeks with discounts) and add-ons. The **estimate is calculated on the server**: `(base + price per room x rooms + price per m2 x size) x property multiplier x frequency factor + add-ons`, with the estimated time per visit. The postcode is checked against the service areas, access notes are limited and **door/alarm codes are rejected**, and the customer picks a preferred first date and time of day. The estimate is labelled non-binding until confirmed. A private link shows the request status and planned visits and allows cancelling until the visits are scheduled.
- **Staff admin (`/en/admin`):** dashboard (upcoming visits, requests to review, estimated revenue, today's visits), **requests and quotes** (send the quote with an optional price adjustment, then **convert it to visits**: a one-off visit or a series on a fixed 7/14/28-day interval, optionally assigning a team), a **dispatch board** per day with a column per team plus unassigned visits, and for owners: pricing for service types, property multipliers, frequency factors and add-ons, service areas, the working day and the activity log.
- **Rules enforced on the server:** estimate recalculated when saved (client prices ignored); no overlapping visits for the same team (all-or-nothing for a whole series, with an advisory lock per team); visits must be on the 15-minute grid and inside the working day; a visit can only be assigned with a team; visit workflow **scheduled -> assigned -> in progress -> completed** (no skipping, cancel only before work starts); quotes follow requested -> quoted -> scheduled.

## Stack
Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Prisma 7 · Auth.js (credentials) · Zod · Vitest · Playwright

## Setup
```bash
npm install
cp .env.example .env        # fill DATABASE_URL, DIRECT_URL, AUTH_SECRET
npx prisma migrate deploy   # create tables
npx prisma db seed          # demo data (this also RESETS the database)
npm run dev
```
Local PostgreSQL option: `docker run -e POSTGRES_PASSWORD=pw -p 5432:5432 postgres:16`, then use `postgresql://postgres:pw@localhost:5432/postgres` for both URLs.

Demo logins (fake accounts, password `demo1234`): `owner@cleandesk.demo` (owner), `dispatch@cleandesk.demo` (dispatcher).
**Reset the demo:** `npm run db:seed` wipes everything and recreates the demo data.

## Tests
```bash
npm test                    # unit + integration tests (integration tests use the database in .env)
npm run build && npx playwright test   # end-to-end workflow (BASE_URL=... to test a deployment)
node scripts/check-i18n.mjs # EN/NL/FR dictionaries have identical keys
```

## Deployment (free tier)
Vercel (Hobby) + Neon (free Postgres). Set `DATABASE_URL` (pooled), `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `NEXT_PUBLIC_SITE_URL` in the Vercel project settings, then deploy.

## SEO and privacy notes
Unique titles/descriptions, canonical + hreflang, Open Graph, `sitemap.xml`, `robots.txt`, Schema.org JSON-LD (`HomeAndConstructionBusiness`/`CleaningService`, `ItemList` of `Service`); no invented address, rating or phone. Quote, tracking, lookup, login and admin pages are `noindex`, disallowed in robots and not in the sitemap. Technical SEO does not guarantee rankings.
Collected data: name, email, optional phone, the service address and short access notes (no codes). No payment data. The privacy page is a placeholder to replace before real use.

## Simulated / simplified
- No emails, no payments, no customer accounts. The estimate is not an invoice.
- Monthly means every 28 days (the weekday never drifts). Dates are plain calendar dates (no timezone/DST handling).
- Team availability considers only booked visits (no holidays or sick days per team).
