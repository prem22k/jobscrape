import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

type ArbeitnowJob = {
  company_name?: string;
  created_at?: number;
  description?: string;
  job_types?: string[];
  location?: string;
  remote?: boolean;
  slug?: string;
  tags?: string[];
  title?: string;
  url?: string;
};

type ArbeitnowResponse = {
  data?: ArbeitnowJob[];
};

export default class ArbeitnowScraper extends BaseScraper {
  readonly sourceName = 'Arbeitnow';
  readonly targetUrl = 'https://www.arbeitnow.com/api/job-board-api';

  constructor(private readonly maxPages: number) {
    super();
  }

  async scrape(): Promise<ScrapeResult> {
    const dedupedJobs = new Map<string, RawJob>();
    const stats = {
      liveJobs: 0,
      fallbackJobs: 0,
      blockedJobs: 0,
      parseFailures: 0,
    };
    let page = 1;

    while (page <= this.maxPages) {
      const pageUrl = `${this.targetUrl}?limit=100&page=${page}`;

      try {
        console.log(`[ArbeitnowScraper] Fetching page ${page}: ${pageUrl}`);
        const response = await axios.get(pageUrl, {
          headers: this.getStandardHeaders(),
          timeout: 10000,
        });
        const responseData = response.data as ArbeitnowResponse;

        const jobs = responseData.data || [];
        if (jobs.length === 0) {
          break;
        }

        for (const job of jobs) {
          const url = job.url?.trim();
          if (!url) {
            continue;
          }

          dedupedJobs.set(url, {
            title: job.title?.trim() || 'Untitled role',
            company: job.company_name?.trim() || 'Unknown company',
            location: job.remote ? 'Remote' : job.location?.trim() || 'Unknown',
            description: this.extractDescription(job.description),
            jobType:
              Array.isArray(job.job_types) && job.job_types.length > 0
                ? job.job_types.join(', ')
                : 'Not specified',
            url,
            source: this.sourceName,
            sourceKind: 'official_api',
            recordKind: 'live',
            postedAt: job.created_at
              ? new Date(job.created_at * 1000)
              : new Date(),
            metadata: {
              slug: job.slug,
              remote: job.remote === true,
              tags: job.tags || [],
            },
          });
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[ArbeitnowScraper] Failed on page ${page}: ${message}`);
        break;
      }

      page += 1;
    }

    console.log(
      `[ArbeitnowScraper] Aggregated ${dedupedJobs.size} jobs across ${page} page(s).`
    );
    stats.liveJobs = dedupedJobs.size;
    return { jobs: [...dedupedJobs.values()], stats };
  }

  private extractDescription(description: string | undefined): string {
    if (!description) {
      return '';
    }

    const $ = cheerio.load(description);
    return $.text().replace(/\s+/g, ' ').trim();
  }
}
