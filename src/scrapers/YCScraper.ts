import { config } from '../config/env.js';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';
import { browserService } from './BrowserService.js';

export class YCScraper extends BaseScraper {
  readonly sourceName = 'YC';
  readonly targetUrl = 'https://www.workatastartup.com/companies';

  async scrape(): Promise<ScrapeResult> {
    if (!config.yc.enabled) {
      return { jobs: [], stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 } };
    }

    let sessionKey = this.extractSessionKey(config.yc.cookie);
    if (!sessionKey) {
      console.warn('[YCScraper] YC_COOKIE missing. Cannot authenticate with workatastartup.com.');
      return { jobs: [], stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 } };
    }

    const page = await browserService.getPage();
    const dedupedJobs = new Map<string, RawJob>();

    try {
      await page.context().addCookies([{
        name: '_bf_session_key',
        value: sessionKey,
        domain: '.workatastartup.com',
        path: '/',
      }]);

      const interceptedCompanies: any[] = [];
      
      await page.route('**/*', async (route) => {
        const url = route.request().url();
        // Catch any XHR/Fetch API requests that might contain company/job data
        if (url.includes('/api') || url.includes('/search') || url.includes('algolia') || url.includes('graphql')) {
          try {
            const response = await route.fetch();
            if (response.status() === 200 && response.headers()['content-type']?.includes('application/json')) {
              const json = await response.json();
              const companies = json.companies || json.results || json.hits || [];
              if (Array.isArray(companies) && companies.length > 0 && (companies[0].jobs || companies[0].roles || companies[0].name)) {
                interceptedCompanies.push(...companies);
              }
            }
          } catch {}
        }
        route.fallback();
      });

      // Filter by role=software-engineer to get tech jobs
      await page.goto(`${this.targetUrl}?role=software-engineer`, { waitUntil: 'domcontentloaded', timeout: 35000 });
      await page.waitForTimeout(5000); // Let the SPA load
      
      const html = await page.content();
      if (html.includes('Log in to Y Combinator') || html.includes('Hacker News login')) {
         console.warn('[YCScraper] Session cookie seems expired. Redirected to login.');
         await page.close();
         return { jobs: [], stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 } };
      }

      // Scroll a few times to trigger infinite scroll pagination
      let prevHeight = 0;
      for (let i = 0; i < 15; i++) {
        await page.evaluate('window.scrollTo(0, document.body.scrollHeight)');
        await page.waitForTimeout(2000);
        const currHeight = (await page.evaluate('document.body.scrollHeight')) as number;
        if (currHeight === prevHeight) break;
        prevHeight = currHeight;
      }

      // 1. Try to parse from intercepted JSON data (most reliable)
      if (interceptedCompanies.length > 0) {
        for (const company of interceptedCompanies) {
          const companyName = company.name || 'YC Startup';
          const jobs = company.jobs || company.roles || [];
          for (const job of jobs) {
            const jobUrl = job.url || (job.id ? `https://www.workatastartup.com/jobs/${job.id}` : null);
            if (!jobUrl) continue;
            
            dedupedJobs.set(jobUrl, {
              title: job.title || job.name || 'Software Engineer',
              company: companyName,
              location: job.location || (job.remote ? 'Remote' : 'Unknown'),
              description: [company.one_liner, job.description].filter(Boolean).join(' | ').slice(0, 500),
              jobType: 'Full-time',
              url: jobUrl,
              source: this.sourceName,
              sourceKind: 'official_api',
              recordKind: 'live',
              postedAt: new Date(),
              metadata: { companySlug: company.slug, role: job.role }
            });
          }
        }
      }

      // 2. DOM fallback parsing (if network interception missed it)
      if (dedupedJobs.size === 0) {
        const domJobs = await page.evaluate((source) => {
          const results: any[] = [];
          
          // Workatastartup DOM structure usually has company containers
          const companyNodes = document.querySelectorAll('div.company, div[data-company]');
          
          if (companyNodes.length > 0) {
            companyNodes.forEach(companyCard => {
              const companyName = companyCard.querySelector('.company-name, h2, .name')?.textContent?.trim() || 'YC Startup';
              
              companyCard.querySelectorAll('.job-name, a[href^="/jobs/"]').forEach(jobEl => {
                const title = jobEl.textContent?.trim() || 'Software Engineer';
                // Find closest anchor
                const href = (jobEl.closest('a') || jobEl).getAttribute('href');
                if (href && href.includes('/jobs/')) {
                  results.push({
                    title: title.split('\n')[0].trim(),
                    company: companyName,
                    location: 'Unknown',
                    description: '',
                    jobType: 'Full-time',
                    url: href.startsWith('http') ? href : `https://www.workatastartup.com${href}`,
                    source: source,
                    sourceKind: 'browser_scrape',
                    recordKind: 'live',
                    postedAt: new Date()
                  });
                }
              });
            });
          } else {
             // Fallback: just grab every job link on the page
             document.querySelectorAll('a[href^="/jobs/"]').forEach(link => {
                results.push({
                  title: link.textContent?.trim() || 'Software Engineer',
                  company: 'YC Startup',
                  location: 'Unknown',
                  description: '',
                  jobType: 'Full-time',
                  url: `https://www.workatastartup.com${link.getAttribute('href')}`,
                  source: source,
                  sourceKind: 'browser_scrape',
                  recordKind: 'live',
                  postedAt: new Date()
                });
             });
          }
          return results;
        }, this.sourceName);

        for (const job of domJobs) {
          if (!dedupedJobs.has(job.url)) dedupedJobs.set(job.url, job);
        }
      }

      await page.close();

      const jobs = Array.from(dedupedJobs.values());
      return {
        jobs,
        stats: { liveJobs: jobs.length, fallbackJobs: 0, blockedJobs: 0, parseFailures: jobs.length === 0 ? 1 : 0 }
      };

    } catch (error) {
       await page.close();
       console.warn(`[YCScraper] Fatal error: ${error instanceof Error ? error.message : String(error)}`);
       return { jobs: [], stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 } };
    }
  }

  private extractSessionKey(cookieString: string): string {
    if (!cookieString) return '';
    if (cookieString.includes('_bf_session_key=')) {
      const match = cookieString.match(/_bf_session_key=([^;]+)/);
      if (match) return decodeURIComponent(match[1].trim());
    }
    if (cookieString.includes('=')) {
      const parts = cookieString.split('=');
      if (parts[0].trim() === '_bf_session_key') {
        return decodeURIComponent(parts.slice(1).join('=').trim());
      }
    }
    return decodeURIComponent(cookieString.trim());
  }
}
