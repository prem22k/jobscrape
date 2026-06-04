import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

type GreenhouseJob = {
  absolute_url?: string;
  application_deadline?: string | null;
  company_name?: string;
  content?: string;
  departments?: Array<{ name?: string }>;
  first_published?: string;
  id?: number;
  location?: { name?: string };
  offices?: Array<{ name?: string; location?: string | null }>;
  title?: string;
  updated_at?: string;
};

type GreenhouseJobsResponse = {
  jobs?: GreenhouseJob[];
};

export default class GreenhouseScraper extends BaseScraper {
  readonly sourceName = 'Greenhouse';
  readonly targetUrl = 'https://boards-api.greenhouse.io/v1/boards';

  constructor(private readonly boardTokens: string[]) {
    super();
  }

  async scrape(): Promise<ScrapeResult> {
    if (this.boardTokens.length === 0) {
      console.log(
        '[GreenhouseScraper] No GREENHOUSE_BOARD_TOKENS configured. Skipping source.'
      );
      return {
        jobs: [],
        stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 },
      };
    }

    const dedupedJobs = new Map<string, RawJob>();

    for (const boardToken of this.boardTokens) {
      const boardUrl = `${this.targetUrl}/${boardToken}/jobs?content=true`;
      try {
        console.log(`[GreenhouseScraper] Fetching board "${boardToken}"...`);
        const response = await axios.get<GreenhouseJobsResponse>(boardUrl, {
          headers: this.getStandardHeaders(),
          timeout: 10000,
        });

        const jobs = response.data.jobs || [];
        console.log(
          `[GreenhouseScraper] Board "${boardToken}" returned ${jobs.length} jobs.`
        );

        for (const job of jobs) {
          const url = job.absolute_url?.trim();
          if (!url) {
            continue;
          }

          dedupedJobs.set(url, {
            title: job.title?.trim() || 'Untitled role',
            company: job.company_name?.trim() || this.formatSlug(boardToken),
            location: this.extractLocation(job),
            description: this.extractDescription(job.content),
            jobType: this.extractJobType(job),
            url,
            source: this.sourceName,
            sourceKind: 'ats_feed',
            recordKind: 'live',
            postedAt: job.updated_at
              ? new Date(job.updated_at)
              : job.first_published
                ? new Date(job.first_published)
                : new Date(),
            metadata: {
              boardToken,
              greenhouseJobId: job.id,
              applicationDeadline: job.application_deadline || null,
              departments: (job.departments || [])
                .map((department) => department.name?.trim())
                .filter(Boolean),
              offices: (job.offices || [])
                .map((office) => office.name?.trim())
                .filter(Boolean),
            },
          });
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(
          `[GreenhouseScraper] Failed to fetch board "${boardToken}": ${message}`
        );
      }
    }

    return {
      jobs: [...dedupedJobs.values()],
      stats: { liveJobs: dedupedJobs.size, fallbackJobs: 0, blockedJobs: 0, parseFailures: 0 },
    };
  }

  private extractDescription(content: string | undefined): string {
    if (!content) {
      return '';
    }

    const decoded = content
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&nbsp;/g, ' ');
    const $ = cheerio.load(decoded);
    return $.text().replace(/\s+/g, ' ').trim();
  }

  private extractLocation(job: GreenhouseJob): string {
    if (job.location?.name?.trim()) {
      return job.location.name.trim();
    }

    const officeNames = (job.offices || [])
      .map((office) => office.location?.trim() || office.name?.trim())
      .filter(Boolean);

    return officeNames[0] || 'Unknown';
  }

  private extractJobType(job: GreenhouseJob): string {
    const departments = (job.departments || [])
      .map((department) => department.name?.trim())
      .filter(Boolean);

    return departments[0] || 'Not specified';
  }

  private formatSlug(value: string): string {
    return value
      .split(/[-_]/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
}
