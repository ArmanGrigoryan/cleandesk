# CleanDesk – custom cake and bakery ordering demo

A demo bakery website where customers design a custom cake, see a server-calculated quote and a lead-time-checked collection date, and the bakers run requests through a production board. **Fictional business, demo data only.**
Languages: English (default), Dutch, French (`/en`, `/nl`, `/fr`).

## What it does
- **Customer:** design a cake (size, flavour, filling, optional decorations, inscription, dietary note, free-text wishes). The **quote** is calculated on the server (`size + flavour + filling + decorations`) and shown live together with the declared allergens, the **minimum notice** and the **earliest collection date**. Choose a collection date: it is validated against lead time, closed weekdays, blackout dates, the maximum booking horizon and the bakery's daily capacity. Payment is simulated. The private tracking link updates itself and allows cancelling until production starts.
- **Lead time rule:** size lead time + the extra time of the most complex chosen decoration (not the sum).
- **Server-side rules:** price and lead time are recomputed when the request is saved; inscription text is validated (letters, numbers, simple punctuation, max 40); the daily capacity is enforced under an advisory lock per collection day so simultaneous requests cannot exceed it; cancelling frees the spot.
- **Staff admin (`/en/admin`):** dashboard (upcoming cakes, open requests, estimated revenue from demo data, workload for the next 14 days), a **production board** with a column per stage grouped by collection date (inquiry -> quote sent -> confirmed -> in production -> ready -> collected; cancel only before production), request details with staff notes, and for owners: quote adjustment (only while still an inquiry), prices/lead times/active flags for sizes, flavours, fillings and decorations, daily capacity, closed weekdays and blackout dates, and the activity log.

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

Demo logins (fake accounts, password `demo1234`): `owner@cleandesk.demo` (owner), `baker@cleandesk.demo` (baker).
**Reset the demo:** `npm run db:seed` wipes everything and recreates the demo data.

## Tests
```bash
npm test                    # unit + integration tests (integration tests use the database in .env; settings are restored afterwards)
npm run build && npx playwright test   # end-to-end workflow (BASE_URL=... to test a deployment)
node scripts/check-i18n.mjs # EN/NL/FR dictionaries have identical keys
```

## Deployment (free tier)
Vercel (Hobby) + Neon (free Postgres). Set `DATABASE_URL` (pooled), `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `NEXT_PUBLIC_SITE_URL` in the Vercel project settings, then deploy.

## SEO and privacy notes
Unique titles/descriptions, canonical + hreflang, Open Graph, `sitemap.xml`, `robots.txt`, Schema.org JSON-LD (`Bakery`, `FAQPage`); no invented address, rating or phone. Tracking, lookup, login and admin pages are `noindex`, disallowed in robots and not in the sitemap. Technical SEO does not guarantee rankings.
Collected data: name, email, optional phone, optional dietary note and design wishes. No card data. The privacy page is a placeholder to replace before real use. **Allergen data in the seed is sample content** that a real bakery must verify.

## Simulated / simplified
- No emails, no payments. Cake images are drawn illustrations. Tracking and the board use polling.
- Dates are plain calendar dates (no timezone/DST handling). Collection time of day is not modelled.
