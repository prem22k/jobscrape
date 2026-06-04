import axios from 'axios';
import { BaseScraper, RawJob, ScrapeResult } from './BaseScraper.js';

type LeverPosting = {
  id?: string;
  text?: string;           // job title
  hostedUrl?: string;
  applyUrl?: string;
  categories?: {
    commitment?: string;   // "Full-time", "Part-time", "Internship"
    department?: string;
    location?: string;
    team?: string;
  };
  description?: string;
  descriptionPlain?: string;
  lists?: Array<{ text?: string; content?: string }>;
  additional?: string;
  additionalPlain?: string;
  createdAt?: number;      // unix ms
  updatedAt?: number;
};

export default class LeverScraper extends BaseScraper {
  readonly sourceName = 'Lever';
  readonly targetUrl = 'https://api.lever.co/v0/postings';

  constructor(private readonly companySlugs: string[]) {
    super();
  }

  async scrape(): Promise<ScrapeResult> {
    if (this.companySlugs.length === 0) {
      console.log('[LeverScraper] No company slugs configured (JOBBER_LEVER_SLUGS). Skipping.');
      return {
        jobs: [],
        stats: { liveJobs: 0, fallbackJobs: 0, blockedJobs: 1, parseFailures: 0 },
      };
    }

    const dedupedJobs = new Map<string, RawJob>();

    for (const slug of this.companySlugs) {
      const url = `${this.targetUrl}/${slug}?mode=json&limit=250`;
      try {
        console.log(`[LeverScraper] Fetching postings for "${slug}"...`);
        const response = await axios.get<LeverPosting[]>(url, {
          headers: this.getStandardHeaders(),
          timeout: 12000,
        });

        const postings = Array.isArray(response.data) ? response.data : [];
        console.log(`[LeverScraper] "${slug}" returned ${postings.length} postings.`);

        for (const posting of postings) {
          const jobUrl = posting.hostedUrl?.trim();
          if (!jobUrl) continue;

          const commitment = posting.categories?.commitment?.toLowerCase() ?? '';
          const isTechRole = this.isTechRole(posting.text ?? '', posting.categories?.department ?? '', posting.categories?.team ?? '');
          if (!isTechRole) continue;

          const description = posting.descriptionPlain?.replace(/\s+/g, ' ').trim().slice(0, 1000)
            ?? posting.description?.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 1000)
            ?? '';

          dedupedJobs.set(jobUrl, {
            title: posting.text?.trim() ?? 'Untitled Role',
            company: this.formatSlug(slug),
            location: posting.categories?.location?.trim() ?? 'Unknown',
            description,
            jobType: commitment.includes('intern') ? 'Internship'
              : commitment.includes('full') ? 'Full-time'
              : commitment.includes('part') ? 'Part-time'
              : posting.categories?.commitment ?? 'Not specified',
            url: jobUrl,
            source: this.sourceName,
            sourceKind: 'ats_feed',
            recordKind: 'live',
            postedAt: posting.createdAt ? new Date(posting.createdAt) : new Date(),
            metadata: {
              leverPostingId: posting.id,
              companySlug: slug,
              department: posting.categories?.department,
              team: posting.categories?.team,
            },
          });
        }

        await this.delay(300); // gentle rate-limiting between companies
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[LeverScraper] Failed for "${slug}": ${message}`);
      }
    }

    const jobs = [...dedupedJobs.values()];
    console.log(`[LeverScraper] Total: ${jobs.length} tech jobs across ${this.companySlugs.length} companies.`);
    return {
      jobs,
      stats: { liveJobs: jobs.length, fallbackJobs: 0, blockedJobs: 0, parseFailures: 0 },
    };
  }

  private isTechRole(title: string, department: string, team: string): boolean {
    const text = `${title} ${department} ${team}`.toLowerCase();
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
      text.includes('fullstack') ||
      text.includes('devops') ||
      text.includes('infrastructure') ||
      text.includes('platform') ||
      text.includes('security') ||
      text.includes('sre') ||
      text.includes('research') ||
      text.includes('scientist') ||
      text.includes('intern') ||
      text.includes('product') ||
      text.includes('design') ||
      text.includes('analytics') ||
      text.includes('cloud') ||
      text.includes('mobile') ||
      text.includes('ios') ||
      text.includes('android')
    );
  }

  private formatSlug(value: string): string {
    return value
      .split(/[-_]/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }
}
