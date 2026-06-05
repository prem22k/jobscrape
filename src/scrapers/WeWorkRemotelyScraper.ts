import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

/**
 * We Work Remotely scraper.
 * WWR provides an RSS feed for each job category — no authentication required.
 * The tech-relevant categories are: programming, devops-sysadmin, design.
 */
const WWR_FEEDS = [
  { url: 'https://weworkremotely.com/categories/remote-programming-jobs.rss', jobType: 'Full-time' },
  { url: 'https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss', jobType: 'Full-time' },
];

export default class WeWorkRemotelyScraper extends BaseScraper {
  readonly sourceName = 'WeWorkRemotely';
  readonly targetUrl = 'https://weworkremotely.com';

  async scrape(): Promise<ScrapeResult> {
    const dedupedJobs = new Map<string, RawJob>();

    for (const feed of WWR_FEEDS) {
      try {
        console.log(`[WeWorkRemotelyScraper] Fetching RSS feed: ${feed.url}`);
        const response = await axios.get<string>(feed.url, {
          headers: {
            ...this.getStandardHeaders(),
            'Accept': 'application/rss+xml, application/xml, text/xml',
          },
          timeout: 12000,
          responseType: 'text',
        });

        const $ = cheerio.load(response.data, { xmlMode: true });
        const items = $('item');

        console.log(`[WeWorkRemotelyScraper] Found ${items.length} items in feed.`);

        items.each((_, el) => {
          const item = $(el);

          const title = item.find('title').text().trim();
          if (!title || title.toLowerCase() === 'we work remotely: all remote jobs') return;

          // WWR title format: "Company Name: Job Title"
          const colonIndex = title.indexOf(':');
          let company = 'Unknown Company';
          let jobTitle = title;
          if (colonIndex !== -1) {
            company = title.slice(0, colonIndex).trim();
            jobTitle = title.slice(colonIndex + 1).trim();
          }

          const link = item.find('link').text().trim() || item.find('guid').text().trim();
          if (!link || !link.startsWith('http')) return;

          // CDATA description → strip HTML
          const descriptionRaw = item.find('description').text() || '';
          const description = descriptionRaw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 1000);

          const pubDate = item.find('pubDate').text().trim();
          const postedAt = pubDate ? new Date(pubDate) : new Date();

          // Region from <region> tag or description
          const region = item.find('region').text().trim() || 'Remote';

          const isIntern = jobTitle.toLowerCase().includes('intern');

          dedupedJobs.set(link, {
            title: jobTitle || 'Software Engineer',
            company,
            location: region || 'Remote',
            description,
            jobType: isIntern ? 'Internship' : feed.jobType,
            url: link,
            source: this.sourceName,
            sourceKind: 'official_api',
            recordKind: 'live',
            postedAt,
            metadata: {
              feedCategory: feed.url.split('/').pop()?.replace('.rss', '') ?? 'programming',
              wwrRegion: region,
            },
          });
        });

        await this.delay(500);
      } catch (error: any) {
        console.warn(`[WeWorkRemotelyScraper] Failed fetching feed ${feed.url}: ${error.message}`);
      }
    }

    const jobs = [...dedupedJobs.values()];
    console.log(`[WeWorkRemotelyScraper] Total: ${jobs.length} jobs from RSS feeds.`);
    return {
      jobs,
      stats: { liveJobs: jobs.length, fallbackJobs: 0, blockedJobs: 0, parseFailures: 0 },
    };
  }
}
