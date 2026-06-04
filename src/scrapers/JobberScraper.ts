import axios from 'axios';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

type JobberBoard = 'ashby' | 'lever' | 'bamboohr' | 'workable';

type JobberResponseItem = {
  link?: string;
  location?: string;
  title?: string;
};

export default class JobberScraper extends BaseScraper {
  readonly targetUrl = 'https://jobber.mihir.ch';

  constructor(
    readonly sourceName: string,
    private readonly jobBoard: JobberBoard,
    private readonly companySlugs: string[]
  ) {
    super();
  }

  async scrape(): Promise<ScrapeResult> {
    if (this.companySlugs.length === 0) {
      console.log(
        `[JobberScraper:${this.sourceName}] No company slugs configured. Skipping source.`
      );
      return {
        jobs: [],
        stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 },
      };
    }

    const dedupedJobs = new Map<string, RawJob>();

    for (const companySlug of this.companySlugs) {
      const url = `${this.targetUrl}/${this.jobBoard}/${companySlug}`;
      try {
        console.log(
          `[JobberScraper:${this.sourceName}] Fetching jobs for "${companySlug}"...`
        );
        const response = await axios.get<JobberResponseItem[]>(url, {
          headers: this.getStandardHeaders(),
          timeout: 10000,
        });

        for (const job of response.data || []) {
          const link = job.link?.trim();
          if (!link) {
            continue;
          }

          dedupedJobs.set(link, {
            title: job.title?.trim() || 'Untitled role',
            company: this.formatSlug(companySlug),
            location: job.location?.trim() || 'Unknown',
            description: '',
            jobType: 'Not specified',
            url: link,
            source: this.sourceName,
            sourceKind: 'ats_feed',
            recordKind: 'live',
            postedAt: new Date(),
            metadata: {
              ats: this.jobBoard,
              companySlug,
            },
          });
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(
          `[JobberScraper:${this.sourceName}] Failed for "${companySlug}": ${message}`
        );
      }
    }

    return {
      jobs: [...dedupedJobs.values()],
      stats: { liveJobs: dedupedJobs.size, fallbackJobs: 0, blockedJobs: 0, parseFailures: 0 },
    };
  }

  private formatSlug(value: string): string {
    return value
      .split(/[-_]/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
}
