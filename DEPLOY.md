# Deployment & Daily Local Scraper Setup

This guide walks you through deploying the Next.js frontend to **Vercel** while running the job scraping pipeline **locally on your laptop once per day** using the same hosted MongoDB Atlas database.

---

## 1. Prerequisites

Both the local scraper and Vercel need to talk to the same database. Since Vercel is hosted in the cloud, **you must use a hosted MongoDB instance (like MongoDB Atlas)** instead of a local `mongodb://localhost:27017` connection.

1. Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
2. Obtain your Connection String (e.g. `mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/jobscrape?retryWrites=true&w=majority`).
3. Ensure your network settings on MongoDB Atlas allow connections from anywhere (`0.0.0.0/0`) since Vercel's serverless functions use dynamic IP addresses.

---

## 2. Local Scraper Configuration (Laptop)

We added support for **single-run scraping** that automatically exits after execution (so it doesn't run a background daemon forever).

### Option A: Run manually
Simply run:
```bash
# Run in development mode (TypeScript)
npm run scrape:once

# Or build and run in production mode
npm run start:once
```

### Option B: Automate Daily on macOS/Linux (Cron)
1. Open your cron editor:
   ```bash
   crontab -e
   ```
2. Add a line to run the scraper once per day (for example, at 9:00 AM). Make sure to specify your absolute paths:
   ```text
   0 9 * * * cd /absolute/path/to/jobscrape && /usr/bin/npm run scrape:once >> /absolute/path/to/jobscrape/cron.log 2>&1
   ```

### Option C: Automate Daily on Windows (Task Scheduler)
1. Create a simple batch file named `run_scraper.bat` in your repository root:
   ```batch
   @echo off
   cd /d "C:\path\to\your\jobscrape"
   call npm run scrape:once >> cron.log 2>&1
   ```
2. Open **Task Scheduler**, select **Create Basic Task**, set the trigger to **Daily**, and set the action to start the program pointing to your `run_scraper.bat` file.

---

## 3. Frontend Deployment (Vercel)

You will deploy **only the Next.js frontend** located in the `dashboard/` directory.

### Step-by-Step Deployment
1. Push your local Git repository to your GitHub account:
   ```bash
   git push -u origin main
   ```
2. Log in to [Vercel](https://vercel.com) and click **Add New > Project**.
3. Select your `jobscrape` repository and click **Import**.
4. In the **Configure Project** step, adjust these settings:
   - **Framework Preset**: `Next.js`
   - **Root Directory**: Click *Edit* and select **`dashboard`** (this tells Vercel to only build the frontend).
5. Expand the **Environment Variables** section and add:
   *   `DASHBOARD_USE_DATABASE`: `true`
   *   `MONGODB_URI`: `<your MongoDB Atlas Connection String>`
   *   `LLM_API_KEY`: `<your Gemini LLM API Key>` (used for the resume keyword extraction feature)
6. Click **Deploy**.

Vercel will build and host your Next.js dashboard. Whenever you run the scraper locally on your laptop, the new jobs will be saved to your MongoDB Atlas database and will instantly show up on your Vercel-deployed dashboard!
