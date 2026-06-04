import axios from 'axios';
import * as cheerio from 'cheerio';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

type BambooJob = {
  id?: string | number;
  jobOpeningName?: string;    // job title
  jobOpeningStatus?: string;
  departmentLabel?: string;
  locationLabel?: string;
  employmentStatusLabel?: string;  // "Full-Time", "Part-Time", "Intern"
  minimumExperience?: string;
  url?: string;
};

type BambooApiResponse = {
  result?: BambooJob[];
};

export default class BambooHRScraper extends BaseScraper {
  readonly sourceName = 'BambooHR';
  readonly targetUrl = 'https://{slug}.bamboohr.com/careers/list';

  constructor(private readonly companySlugs: string[]) {
    super();
  }

  async scrape(): Promise<ScrapeResult> {
    if (this.companySlugs.length === 0) {
      console.log('[BambooHRScraper] No company slugs configured (JOBBER_BAMBOOHR_SLUGS). Skipping.');
      return {
        jobs: [],
        stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 },
      };
    }

    const dedupedJobs = new Map<string, RawJob>();

    for (const slug of this.companySlugs) {
      try {
        console.log(`[BambooHRScraper] Fetching jobs for "${slug}"...`);

        // BambooHR exposes a JSON API at /careers/list for each subdomain
        const apiUrl = `https://${slug}.bamboohr.com/careers/list`;
        const response = await axios.get<BambooApiResponse>(apiUrl, {
          headers: {
            ...this.getStandardHeaders(),
            'Accept': 'application/json',
          },
          timeout: 12000,
        });

        const jobs = response.data?.result ?? [];
        console.log(`[BambooHRScraper] "${slug}" returned ${jobs.length} listings.`);

        for (const job of jobs) {
          if (job.jobOpeningStatus && job.jobOpeningStatus !== 'Open') continue;

          const isTech = this.isTechRole(job.jobOpeningName ?? '', job.departmentLabel ?? '');
          if (!isTech) continue;

          const jobUrl = `https://${slug}.bamboohr.com/careers/${job.id}`;
          const title = job.jobOpeningName?.trim() ?? 'Untitled Role';
          const employment = job.employmentStatusLabel?.toLowerCase() ?? '';

          dedupedJobs.set(jobUrl, {
            title,
            company: this.formatSlug(slug),
            location: job.locationLabel?.trim() ?? 'Unknown',
            description: '',
            jobType: employment.includes('intern') ? 'Internship'
              : employment.includes('full') ? 'Full-time'
              : employment.includes('part') ? 'Part-time'
              : job.employmentStatusLabel ?? 'Not specified',
            url: jobUrl,
            source: this.sourceName,
            sourceKind: 'ats_feed',
            recordKind: 'live',
            postedAt: new Date(),
            metadata: {
              bambooJobId: job.id,
              companySlug: slug,
              department: job.departmentLabel,
              experience: job.minimumExperience,
            },
          });
        }

        await this.delay(300);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[BambooHRScraper] Failed for "${slug}": ${message}`);
      }
    }

    const jobs = [...dedupedJobs.values()];
    console.log(`[BambooHRScraper] Total: ${jobs.length} tech jobs across ${this.companySlugs.length} companies.`);
    return {
      jobs,
      stats: { liveJobs: jobs.length, fallbackJobs: 0, blockedJobs: 0, parseFailures: 0 },
    };
  }

  private isTechRole(title: string, department: string): boolean {
    const text = `${title} ${department}`.toLowerCase();
    return (
      text.includes('engineer') ||
      text.includes('developer') ||
      text.includes('software') ||
      text.includes('data') ||
      text.includes('machine learning') ||
      text.includes('ml') ||
      text.includes('ai') ||
      text.includes('backend') ||
      text.includes('frontend') ||
      text.includes('devops') ||
      text.includes('infrastructure') ||
      text.includes('platform') ||
      text.includes('security') ||
      text.includes('research') ||
      text.includes('scientist') ||
      text.includes('intern') ||
      text.includes('product') ||
      text.includes('analytics') ||
      text.includes('cloud') ||
      text.includes('mobile') ||
      text.includes('ios') ||
      text.includes('android') ||
      text.includes('sre') ||
      text.includes('it') ||
      text.includes('technology') ||
      text.includes('tech')
    );
  }

  private formatSlug(value: string): string {
    return value
      .split(/[-_]/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
}
