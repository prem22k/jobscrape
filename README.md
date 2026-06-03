# Job Scraping Pipeline

A modular Node.js and TypeScript job ingestion pipeline that collects listings from multiple public sources and saves every deduped job directly to MongoDB.

## What Changed

- Gemini-based per-job scanning has been removed.
- The pipeline no longer drops jobs for failing internship or location rules.
- New public/API-backed sources were added:
  - Greenhouse Job Board API
  - Arbeitnow Job Board API
  - Ashby via Jobber
  - Lever via Jobber
  - BambooHR via Jobber
  - Workable via Jobber

## Project Structure

```text
/src
  ├── config/
  │     ├── env.ts
  │     └── db.ts
  ├── models/
  │     ├── Job.ts
  │     └── JobListing.ts
  ├── scrapers/
  │     ├── BaseScraper.ts
  │     ├── ArbeitnowScraper.ts
  │     ├── GreenhouseScraper.ts
  │     ├── HNScraper.ts
  │     ├── InternshalaScraper.ts
  │     ├── JobberScraper.ts
  │     ├── UnstopScraper.ts
  │     ├── WellfoundScraper.ts
  │     └── YCScraper.ts
  ├── services/
  │     └── DbService.ts
  └── index.ts
```

## Features

- Modular scraper design with a shared base scraper.
- Direct persistence of every non-duplicate listing.
- Source classification for live API, ATS feed, browser scrape, and disabled/mock-only sources.
- Lightweight local metadata enrichment for dashboard compatibility:
   - internship flag
   - remote/Hyderabad/other location type
   - currency tier
   - stack match score
- Configurable ATS sources through environment variables.
- MongoDB fallback support for local development.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
3. Build:
   ```bash
   npm run build
   ```
4. Run:
   ```bash
   npm start
   ```

For development:

```bash
npm run dev
```

## Environment Variables

```bash
PORT=3000
MONGODB_URI=mongodb://localhost:27017/jobscrape
YC_ENABLED=true

# Public Greenhouse board tokens, comma-separated
GREENHOUSE_BOARD_TOKENS=stripe,vercel

# Number of Arbeitnow pages to fetch
ARBEITNOW_MAX_PAGES=3

# ATS slugs routed through https://jobber.mihir.ch
JOBBER_ASHBY_SLUGS=linear
JOBBER_LEVER_SLUGS=
JOBBER_BAMBOOHR_SLUGS=
JOBBER_WORKABLE_SLUGS=

# Populate these for real production inventory.
# Greenhouse uses published board tokens.
# Jobber routes Ashby/Lever/BambooHR/Workable company slugs.
```

## Dashboard

The Next.js dashboard is in `/dashboard`.

```bash
npm --prefix dashboard install
npm --prefix dashboard run dev
```
