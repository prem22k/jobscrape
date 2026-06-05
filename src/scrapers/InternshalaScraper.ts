import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

export class InternshalaScraper extends BaseScraper {
  readonly sourceName = 'Internshala';
  readonly targetUrl = 'https://internshala.com/internships/computer-science-internship/';

  // Expanded tech-focused URL list: WFH CS, Data Science, Web Dev, ML + in-office CS + Jobs
  readonly targetUrls = [
    'https://internshala.com/internships/work-from-home-computer-science-internships/',
    'https://internshala.com/internships/work-from-home-data-science-internships/',
    'https://internshala.com/internships/work-from-home-web-development-internships/',
    'https://internshala.com/internships/work-from-home-machine-learning-internships/',
    'https://internshala.com/internships/computer-science-internship/',
    'https://internshala.com/jobs/computer-science-jobs/',
    'https://internshala.com/jobs/work-from-home-jobs/',
  ];

  /**
   * Scrapes internship and job listings from Internshala.
   * Uses corrected 2025 CSS selectors (.job-internship-name, .company-name, etc.)
   * and a page depth of 5 per URL (target: ~420 total listings).
   * Falls back to mock data only if completely blocked across all URLs.
   */
  async scrape(): Promise<ScrapeResult> {
    const scrapedJobs: RawJob[] = [];
    const seenUrls = new Set<string>();
    const stats = {
      liveJobs: 0,
      fallbackJobs: 0,
      blockedJobs: 0,
      parseFailures: 0,
    };
    const maxPages = 5; // ~60 listings per URL × 7 URLs = ~420 listings total

    // Browser-like headers to reduce Cloudflare / bot detection
    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'gzip, deflate, br',
      'Referer': 'https://internshala.com/',
      'Connection': 'keep-alive',
      'Upgrade-Insecure-Requests': '1',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'same-origin',
    };

    try {
      for (const baseTargetUrl of this.targetUrls) {
        console.log(`[InternshalaScraper] Scraping URL set: ${baseTargetUrl}`);

        for (let page = 1; page <= maxPages; page++) {
          // Internshala pagination: /page-N/ is a path suffix, not a query param
          const pageUrl = page === 1
            ? baseTargetUrl
            : `${baseTargetUrl}page-${page}/`;
          console.log(`[InternshalaScraper] Fetching page ${page}: ${pageUrl}`);

          let response;
          try {
            response = await axios.get(pageUrl, { headers, timeout: 12000 });
          } catch (fetchErr: any) {
            console.warn(`[InternshalaScraper] HTTP error on ${pageUrl}: ${fetchErr.message}`);
            stats.blockedJobs++;
            break; // Move to next URL
          }

          const $ = cheerio.load(response.data);

          // 2025 corrected selector: `.individual_internship` is the card root
          const cards = $('.individual_internship');

          if (cards.length === 0) {
            console.log(`[InternshalaScraper] No cards found on page ${page} — stopping pagination for this URL.`);
            break;
          }

          cards.each((_, element) => {
            const card = $(element);

            // ── Title ── corrected 2025 selector
            const titleEl = card.find('.job-internship-name a, h3.job-internship-name a');
            const title = titleEl.first().text().trim() || 'Software Intern';

            // ── URL ──
            const relativeUrl = titleEl.first().attr('href') || '';
            const jobUrl = relativeUrl
              ? `https://internshala.com${relativeUrl}`
              : baseTargetUrl;

            // Skip duplicates
            if (seenUrls.has(jobUrl)) return;
            seenUrls.add(jobUrl);

            // ── Company ──
            const company = card.find('.company-name a, h4.company_name, .company-name').first().text().trim()
              || 'Unknown Company';

            // ── Location ──
            const locationEl = card.find('.location_link a, .location-item a, #location_names');
            const isWfh = card.find('.status-info').text().toLowerCase().includes('work from home')
              || baseTargetUrl.includes('work-from-home');
            const location = isWfh
              ? 'Work from Home'
              : (locationEl.first().text().trim() || 'Unknown');

            // ── Stipend ──
            const stipend = card.find('.stipend_tooltip .stipend, .stipend').first().text().trim()
              || 'Not specified';

            // ── Duration ──
            let duration = 'Not specified';
            card.find('.item_body, .row-1-item').each((_, el) => {
              const text = $(el).text();
              if (text.match(/Month|Week|Year|yr/i)) {
                duration = $(el).find('span').text().trim() || text.trim();
              }
            });

            // ── Description ──
            const description = card.find('.about_job .text, .job-description').text().trim()
              || `${title} at ${company}. Stipend: ${stipend}. Duration: ${duration}. Location: ${location}.`;

            // ── Logo ──
            const logoSrc = card.find('.internship_logo img, .company-logo img').attr('src');

            // ── Posted date ──
            let postedAt = new Date();
            const timeText = card.find('.application_deadline, .posted_by_time_ago, .status-success span').first().text().trim().toLowerCase();
            if (timeText) {
              const dayMatch = timeText.match(/(\d+)\s*day/);
              const weekMatch = timeText.match(/(\d+)\s*week/);
              const monthMatch = timeText.match(/(\d+)\s*month/);
              if (dayMatch) postedAt = new Date(Date.now() - parseInt(dayMatch[1]) * 86400000);
              else if (weekMatch) postedAt = new Date(Date.now() - parseInt(weekMatch[1]) * 7 * 86400000);
              else if (monthMatch) postedAt = new Date(Date.now() - parseInt(monthMatch[1]) * 30 * 86400000);
            }

            const isJob = baseTargetUrl.includes('/jobs/');

            scrapedJobs.push({
              title,
              company,
              location,
              description: description.slice(0, 1000),
              jobType: isJob ? 'Full-time' : 'Internship',
              url: jobUrl,
              source: this.sourceName,
              sourceKind: 'browser_scrape',
              recordKind: 'live',
              postedAt,
              metadata: {
                stipend,
                duration,
                scrapedPage: page,
                company_logo: logoSrc,
              },
            });
          });

          console.log(`[InternshalaScraper] Page ${page}: scraped ${cards.length} cards (total so far: ${scrapedJobs.length}).`);

          // Polite delay between page requests to avoid rate-limiting
          if (page < maxPages) {
            await this.delay(1500);
          }
        }

        // Delay between different URL categories
        await this.delay(2000);
      }

      if (scrapedJobs.length > 0) {
        stats.liveJobs = scrapedJobs.length;
        console.log(`[InternshalaScraper] Done. Total live jobs scraped: ${scrapedJobs.length}`);
        return { jobs: scrapedJobs, stats };
      }

      throw new Error('No jobs scraped from any Internshala URL — likely fully blocked.');

    } catch (error: any) {
      console.warn(
        `[InternshalaScraper] Scrape failed: ${error.message}. Falling back to sample listings.`
      );

      await this.delay(500);

      // Minimal fallback mock data (3 entries — won't be saved to DB, just used for pipeline health)
      const fallbackJobs: RawJob[] = [
        {
          title: 'Software Development Intern (Node.js/React)',
          company: 'Nexus Tech Lab',
          location: 'Work From Home',
          description: 'Build core web apps using JavaScript/TypeScript, React, Node.js, Express. Stipend: ₹15,000–₹20,000/month. Duration: 6 Months.',
          jobType: 'Internship',
          url: 'https://internshala.com/internship/detail/mock-software-intern-1',
          source: this.sourceName,
          sourceKind: 'browser_scrape',
          recordKind: 'fallback_sample',
          postedAt: new Date(),
          metadata: { stipend: '₹15,000–₹20,000/month', duration: '6 Months', scrapedPage: 1 },
        },
        {
          title: 'Backend Engineering Intern (Python/Django)',
          company: 'InnoSpark Technologies',
          location: 'Work From Home',
          description: 'Design APIs and backend workflows. Django and REST APIs required. Stipend: ₹12,000/month. Duration: 3 Months.',
          jobType: 'Internship',
          url: 'https://internshala.com/internship/detail/mock-backend-intern-2',
          source: this.sourceName,
          sourceKind: 'browser_scrape',
          recordKind: 'fallback_sample',
          postedAt: new Date(Date.now() - 86400000),
          metadata: { stipend: '₹12,000/month', duration: '3 Months', scrapedPage: 1 },
        },
        {
          title: 'Full Stack Web Developer Intern',
          company: 'Codex Solutions',
          location: 'Work From Home',
          description: 'Develop responsive frontends integrated with MongoDB. MERN stack a plus. Duration: 2 Months.',
          jobType: 'Internship',
          url: 'https://internshala.com/internship/detail/mock-fullstack-intern-3',
          source: this.sourceName,
          sourceKind: 'browser_scrape',
          recordKind: 'fallback_sample',
          postedAt: new Date(Date.now() - 172800000),
          metadata: { stipend: 'Unpaid', duration: '2 Months', scrapedPage: 1 },
        },
      ];

      stats.fallbackJobs = fallbackJobs.length;
      return { jobs: fallbackJobs, stats };
    }
  }
}
