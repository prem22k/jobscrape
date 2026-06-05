import { config } from '../config/env.js';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';
import { browserService } from './BrowserService.js';

export default class WellfoundScraper extends BaseScraper {
  readonly sourceName = 'Wellfound';
  readonly targetUrl = 'https://wellfound.com/jobs';

  async scrape(): Promise<ScrapeResult> {
    try {
      if (!config.wellfoundCookie) {
        console.warn('[WellfoundScraper] WELLFOUND_COOKIE is missing — will likely be blocked by DataDome.');
      }

      console.log(`[WellfoundScraper] Launching stealth Playwright session...`);
      const page = await browserService.getPage();

      // ── Inject session cookies ──────────────────────────────────────────────
      if (config.wellfoundCookie) {
        const cookies = config.wellfoundCookie.split(';').map(c => {
          const [name, ...rest] = c.trim().split('=');
          return {
            name: name.trim(),
            value: rest.join('=').trim(),
            domain: '.wellfound.com',
            path: '/',
          };
        }).filter(c => c.name && c.value);
        await page.context().addCookies(cookies);
      }

      // ── Collect GraphQL job data via network interception ──────────────────
      const collectedCompanies: any[] = [];

      await page.route('**/graphql', async (route) => {
        const response = await route.fetch();
        try {
          const json = await response.json();
          // Look for any jobListings response and capture the companies
          const jobListings = json?.data?.talent?.jobListings
            ?? json?.data?.jobListings
            ?? null;
          if (jobListings?.startups?.length) {
            collectedCompanies.push(...jobListings.startups);
          }
        } catch {
          // Not JSON or wrong shape — ignore
        }
        await route.fulfill({ response });
      });

      await this.delay(Math.floor(Math.random() * 1500) + 500);
      await page.goto(this.targetUrl, { waitUntil: 'domcontentloaded', timeout: 35000 });

      // Check for DataDome block
      const isBlocked = await page.evaluate(() =>
        document.body.textContent?.includes('DataDome') ||
        document.body.textContent?.includes('Access Denied') ||
        false
      );
      if (isBlocked) {
        console.warn('[WellfoundScraper] Blocked by DataDome. Cookie may be expired.');
        await page.close();
        return { jobs: [], stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 } };
      }

      // Wait for job cards or network to settle
      await page.waitForTimeout(6000);

      // ── Strategy 1: Extract from __NEXT_DATA__ Apollo cache ───────────────
      let parsedJobs: RawJob[] = [];

      try {
        const nextData = await page.$eval('#__NEXT_DATA__', el => JSON.parse(el.textContent || '{}'));
        const apolloState: Record<string, any> = nextData?.props?.apolloState ?? {};
        parsedJobs = this.extractJobsFromApolloState(apolloState);
        if (parsedJobs.length > 0) {
          console.log(`[WellfoundScraper] Extracted ${parsedJobs.length} jobs from __NEXT_DATA__ Apollo cache.`);
        }
      } catch {
        console.log('[WellfoundScraper] __NEXT_DATA__ not found or unparseable — trying GraphQL intercepts.');
      }

      // ── Strategy 2: Use GraphQL intercepted data ───────────────────────────
      if (parsedJobs.length === 0 && collectedCompanies.length > 0) {
        parsedJobs = this.extractJobsFromCompanies(collectedCompanies);
        console.log(`[WellfoundScraper] Extracted ${parsedJobs.length} jobs from intercepted GraphQL responses.`);
      }

      // ── Strategy 3: Scroll + paginate to trigger more GraphQL requests ─────
      if (parsedJobs.length === 0 || parsedJobs.length < 100) {
        console.log('[WellfoundScraper] Scrolling to trigger more GraphQL requests...');
        let previousHeight = 0;
        let scrollAttempts = 0;
        const maxScrolls = 15;

        while (scrollAttempts < maxScrolls) {
          await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
          await page.waitForTimeout(2500);
          const currentHeight = await page.evaluate(() => document.body.scrollHeight);
          if (currentHeight === previousHeight) break;
          previousHeight = currentHeight;
          scrollAttempts++;
        }
        console.log(`[WellfoundScraper] Scrolled ${scrollAttempts} times.`);

        // Extract again after scrolling
        if (collectedCompanies.length > 0) {
          parsedJobs = this.extractJobsFromCompanies(collectedCompanies);
          console.log(`[WellfoundScraper] After scrolling: ${parsedJobs.length} jobs from intercepted data.`);
        }
      }

      // ── Strategy 4: Fallback DOM parsing (last resort) ────────────────────
      if (parsedJobs.length === 0) {
        console.log('[WellfoundScraper] Falling back to DOM parsing...');
        parsedJobs = await page.evaluate((sourceName) => {
          const jobs: any[] = [];
          // Try multiple selector patterns for job cards
          const selectors = [
            'a[data-test="JobListing"]',
            'div[data-test="JobCard"]',
            'div[class*="styles_jobListing"]',
            'div[class*="JobCard"]',
            'li[class*="job"]',
          ];

          for (const selector of selectors) {
            const cards = document.querySelectorAll(selector);
            if (cards.length === 0) continue;

            cards.forEach((card) => {
              const titleEl = card.querySelector('a[data-test="JobTitle"], h2, h3, [class*="title"], [class*="role"]');
              const title = titleEl?.textContent?.trim();
              const hrefEl = card.querySelector('a') as HTMLAnchorElement;
              const href = hrefEl?.getAttribute('href') || '';
              const companyEl = card.querySelector('[class*="company"], [class*="startup"], h2');
              const company = companyEl?.textContent?.trim() || 'Wellfound Startup';
              const locationText = card.textContent?.includes('Remote') ? 'Remote' : 'Unknown';
              const description = card.textContent?.replace(/\s+/g, ' ').trim().slice(0, 500) || '';

              if (title && href) {
                jobs.push({
                  title,
                  company,
                  location: locationText,
                  description,
                  jobType: /intern/i.test(title) ? 'Internship' : 'Full-time',
                  url: href.startsWith('http') ? href : `https://wellfound.com${href}`,
                  source: sourceName,
                  sourceKind: 'browser_scrape',
                  recordKind: 'live',
                  metadata: {},
                });
              }
            });

            if (jobs.length > 0) break; // Stop at first working selector
          }
          return jobs;
        }, this.sourceName);

        console.log(`[WellfoundScraper] DOM fallback: ${parsedJobs.length} jobs.`);
      }

      await page.close();

      console.log(`[WellfoundScraper] Done. Total jobs: ${parsedJobs.length}`);
      return {
        jobs: parsedJobs,
        stats: {
          liveJobs: parsedJobs.length,
          fallbackJobs: 0,
          blockedJobs: 0,
          parseFailures: parsedJobs.length === 0 ? 1 : 0,
        },
      };

    } catch (error: any) {
      console.warn(`[WellfoundScraper] Fatal error: ${error.message}`);
      return {
        jobs: [],
        stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 },
      };
    }
  }

  /**
   * Extracts jobs from Wellfound's Apollo state embedded in __NEXT_DATA__.
   * The Apollo cache stores all GraphQL query results keyed by field paths.
   */
  private extractJobsFromApolloState(apolloState: Record<string, any>): RawJob[] {
    const jobs: RawJob[] = [];
    const seenUrls = new Set<string>();

    // Walk the Apollo cache looking for JobListing records
    for (const [key, value] of Object.entries(apolloState)) {
      // Job listings in Apollo cache typically look like: JobListing:12345
      if (!key.startsWith('JobListing:') && !key.startsWith('jobListing:')) continue;
      if (!value || typeof value !== 'object') continue;

      const title = value.title?.trim();
      if (!title) continue;

      // Resolve company: navigate the StartupHighlight or similar ref
      let company = 'Wellfound Startup';
      if (value.startup?.__ref) {
        const companyRef = apolloState[value.startup.__ref];
        if (companyRef?.name) company = companyRef.name.trim();
      }

      // Build URL
      const jobSlug = value.slug?.trim() ?? '';
      const startupRef = value.startup?.__ref ?? '';
      const companyRef = apolloState[startupRef];
      const startupSlug = companyRef?.slug?.trim() ?? '';

      const jobUrl = jobSlug && startupSlug
        ? `https://wellfound.com/jobs/${startupSlug}/${jobSlug}`
        : value.absoluteUrl?.trim() ?? '';

      if (!jobUrl || seenUrls.has(jobUrl)) continue;
      seenUrls.add(jobUrl);

      const locationNames: string[] = value.locationNames ?? (value.location ? [value.location] : []);
      const isRemote = value.remote || locationNames.some(l => /remote/i.test(l));

      jobs.push({
        title,
        company,
        location: isRemote ? 'Remote' : (locationNames[0] ?? 'Unknown'),
        description: (value.description ?? '').replace(/<[^>]*>/g, '').slice(0, 1000),
        jobType: value.jobType?.includes('intern') ? 'Internship'
          : value.jobType?.includes('part') ? 'Part-time'
          : 'Full-time',
        url: jobUrl,
        source: this.sourceName,
        sourceKind: 'official_api',
        recordKind: 'live',
        postedAt: new Date(),
        metadata: {
          wellfoundJobId: value.id,
          startupSlug,
          jobSlug,
          remote: isRemote,
          skills: value.skills?.map((s: any) => s?.name ?? s) ?? [],
        },
      });
    }

    return jobs;
  }

  /**
   * Extracts jobs from intercepted GraphQL responses (array of company objects).
   */
  private extractJobsFromCompanies(companies: any[]): RawJob[] {
    const jobs: RawJob[] = [];
    const seenUrls = new Set<string>();

    for (const company of companies) {
      const companyName = company.name?.trim() ?? 'Wellfound Startup';
      const companySlug = company.slug?.trim() ?? '';

      for (const job of company.jobListings ?? []) {
        const jobSlug = job.slug?.trim() ?? '';
        const jobUrl = job.url?.trim()
          ?? (companySlug && jobSlug ? `https://wellfound.com/jobs/${companySlug}/${jobSlug}` : '');

        if (!jobUrl || seenUrls.has(jobUrl)) continue;
        seenUrls.add(jobUrl);

        const locationNames: string[] = job.locationNames ?? [];
        const isRemote = job.remote || locationNames.some((l: string) => /remote/i.test(l));

        jobs.push({
          title: job.title?.trim() ?? 'Software Engineer',
          company: companyName,
          location: isRemote ? 'Remote' : (locationNames[0] ?? 'Unknown'),
          description: (job.description ?? '').replace(/<[^>]*>/g, '').slice(0, 1000),
          jobType: job.jobType?.includes('intern') ? 'Internship'
            : job.jobType?.includes('part') ? 'Part-time'
            : 'Full-time',
          url: jobUrl,
          source: this.sourceName,
          sourceKind: 'official_api',
          recordKind: 'live',
          postedAt: new Date(),
          metadata: {
            wellfoundJobId: job.id,
            companySlug,
            jobSlug,
            remote: isRemote,
            skills: (job.skills ?? []).map((s: any) => s?.name ?? s),
            compensationRange: job.compensationRange,
          },
        });
      }
    }

    return jobs;
  }
}
